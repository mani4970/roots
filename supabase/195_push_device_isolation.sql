-- Roots | 앱 푸시 수신 기기 분리. 먼저 실행 후 아래 네 항목이 모두 true인지 확인하세요.
-- 기존 토큰, 수신 설정, 발송 이력은 설치 시 수정하지 않습니다.
-- 새 웹 버전에서 실제 기기가 등록 또는 해제될 때만 해당 기기를 바꿉니다.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

do $$
begin
  if to_regclass('public.notification_push_tokens') is null
    or to_regclass('public.notification_preferences') is null
    or not exists (select 1 from information_schema.columns
      where table_schema='public' and table_name='notification_push_tokens' and column_name='device_id')
  then raise exception 'Missing Roots push schema'; end if;
end $$;

-- The random installation key never goes into payloads or user-readable rows.
-- A changing tag on the token row prevents a stale installation from releasing
-- a token which has since been claimed by another installation.
create schema if not exists roots_push_private;
revoke all on schema roots_push_private from public, anon, authenticated;
grant usage on schema roots_push_private to authenticated, service_role;

create table if not exists roots_push_private.bindings (
  installation uuid not null,
  provider text not null check (provider in ('fcm','apns')),
  revision bigint not null check (revision > 0),
  token_id uuid,
  tag uuid,
  primary key (installation,provider)
);
alter table roots_push_private.bindings enable row level security;
revoke all on roots_push_private.bindings from public, anon, authenticated, service_role;
create index if not exists roots_push_binding_target_idx on roots_push_private.bindings(token_id)
  where token_id is not null;
-- Exact equality is checked as well as the hash. No unique index build or mass cleanup.
create index if not exists roots_push_active_address_idx
  on public.notification_push_tokens (token_provider, (pg_catalog.md5(token))) where enabled;

create or replace function roots_push_private.sync_device(
  p_user uuid, p_installation uuid, p_revision bigint, p_platform text, p_token text, p_release boolean
) returns text language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  provider_name text;
  previous roots_push_private.bindings%rowtype;
  target uuid;
  new_tag uuid;
  allowed boolean;
  released boolean := false;
begin
  if actor is null or actor is distinct from p_user or p_installation is null
    or p_revision is null or p_revision not between 1 and 9007199254740991
    or p_release is null or (not p_release and p_token is null)
    or p_platform is null or p_platform not in ('ios','android')
    or (p_token is not null and (char_length(p_token) not between 1 and 4096 or p_token ~ '[[:space:]]'))
  then raise exception 'Invalid push request' using errcode='22023'; end if;
  provider_name := case when p_platform='ios' then 'apns' else 'fcm' end;

  -- Only a later device operation can replace the binding. This covers two
  -- out-of-order HTTP requests even when each has a different valid session.
  insert into roots_push_private.bindings as b(installation,provider,revision)
    values (p_installation,provider_name,p_revision)
  on conflict (installation,provider) do update set revision=excluded.revision
    where b.revision < excluded.revision
  returning * into previous;
  if not found then return 'stale'; end if;

  if p_token is not null then
    perform pg_advisory_xact_lock(hashtextextended('roots-push:' || provider_name || ':' || p_token, 0));
    if not p_release then
      select push_enabled into allowed from public.notification_preferences where user_id=actor for share;
    end if;
    allowed := coalesce(allowed,false);
  end if;

  -- Release only this installation, never an account-wide opt-out. Also retire
  -- the old address on rotation, even when the new account has opted out.
  if previous.token_id is not null then
    update public.notification_push_tokens
      set enabled=false,updated_at=clock_timestamp()
      where id=previous.token_id and token_provider=provider_name
        and device_id='roots-push:' || previous.tag::text and enabled
        and (p_token is null or not allowed or user_id<>actor or token<>p_token);
    released := found;
  end if;

  if p_token is not null then
    if allowed then
      -- Only registration may take over another user's copy of this exact
      -- provider address. Keep each original row and its delivery history.
      update public.notification_push_tokens
        set enabled=false,updated_at=clock_timestamp()
        where enabled and token_provider=provider_name and md5(token)=md5(p_token)
          and token=p_token and user_id<>actor;
      new_tag := gen_random_uuid();
      insert into public.notification_push_tokens
        (user_id,platform,token_provider,token,device_id,enabled,last_seen_at,updated_at)
      values(actor,p_platform,provider_name,p_token,'roots-push:' || new_tag::text,true,clock_timestamp(),clock_timestamp())
      on conflict (user_id,token_provider,token) do update
        set platform=excluded.platform,device_id=excluded.device_id,enabled=true,
            last_seen_at=excluded.last_seen_at,updated_at=excluded.updated_at
      returning id into target;
    elsif p_release then
      -- Legacy fallback: no installation proof. Only release the caller's own
      -- untagged address. Keep ambiguous rows quarantined as a group.
      update public.notification_push_tokens t
        set enabled=false,updated_at=clock_timestamp()
        where t.enabled and t.user_id=actor and t.token_provider=provider_name
          and t.token=p_token and coalesce(t.device_id,'') not like 'roots-push:%'
          and not exists (
            select 1 from public.notification_push_tokens other
            where other.enabled and other.token_provider=provider_name
              and md5(other.token)=md5(p_token) and other.token=p_token and other.id<>t.id
          );
      released := released or found;
    end if;
  end if;

  update roots_push_private.bindings set token_id=target,tag=new_tag
    where installation=p_installation and provider=provider_name;
  if p_release then return case when released then 'released' else 'unbound' end; end if;
  return case when allowed then 'registered' else 'disabled' end;
end $$;
revoke all on function roots_push_private.sync_device(uuid,uuid,bigint,text,text,boolean) from public, anon, authenticated;
grant execute on function roots_push_private.sync_device(uuid,uuid,bigint,text,text,boolean) to authenticated;

create or replace function public.roots_sync_push_device(
  p_user uuid, p_installation uuid, p_revision bigint, p_platform text, p_token text, p_release boolean
) returns text language sql security invoker set search_path = '' as $$
  select roots_push_private.sync_device(p_user,p_installation,p_revision,p_platform,p_token,p_release);
$$;
revoke all on function public.roots_sync_push_device(uuid,uuid,bigint,text,text,boolean) from public, anon, authenticated;
grant execute on function public.roots_sync_push_device(uuid,uuid,bigint,text,text,boolean) to authenticated;

-- Only the sender (service_role) may check an address. Ambiguous legacy rows
-- are left intact but receive no push until a device confirms its account.
create or replace function roots_push_private.target_current(
  p_id uuid, p_recipient uuid, p_provider text, p_token text
) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.notification_push_tokens t
    where t.id=p_id and t.enabled and t.user_id=p_recipient
      and t.token_provider=p_provider and t.token=p_token
      and ((t.platform='ios' and p_provider='apns') or (t.platform='android' and p_provider='fcm'))
      and (coalesce(t.device_id,'') not like 'roots-push:%' or exists (
        select 1 from roots_push_private.bindings b where b.token_id=t.id and b.provider=p_provider
          and t.device_id='roots-push:' || b.tag::text))
      and not exists (select 1 from public.notification_preferences s
        where s.user_id=p_recipient and s.push_enabled is not true)
      and not exists (select 1 from public.notification_push_tokens other
        where other.enabled and other.token_provider=p_provider and md5(other.token)=md5(p_token)
          and other.token=p_token and other.id<>p_id)
  );
$$;
revoke all on function roots_push_private.target_current(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function roots_push_private.target_current(uuid,uuid,text,text) to service_role;
create or replace function public.roots_push_target_current(
  p_id uuid, p_recipient uuid, p_provider text, p_token text
) returns boolean language sql stable security invoker set search_path = '' as $$
  select roots_push_private.target_current(p_id,p_recipient,p_provider,p_token);
$$;
revoke all on function public.roots_push_target_current(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.roots_push_target_current(uuid,uuid,text,text) to service_role;
notify pgrst, 'reload schema';
commit;

select
  has_function_privilege('authenticated','public.roots_sync_push_device(uuid,uuid,bigint,text,text,boolean)','execute')
    and not has_function_privilege('anon','public.roots_sync_push_device(uuid,uuid,bigint,text,text,boolean)','execute') as login_only,
  has_function_privilege('service_role','public.roots_push_target_current(uuid,uuid,text,text)','execute') as sender_ready,
  not has_function_privilege('authenticated','public.roots_push_target_current(uuid,uuid,text,text)','execute')
    and not has_function_privilege('anon','public.roots_push_target_current(uuid,uuid,text,text)','execute') as sender_private,
  not has_table_privilege('authenticated','roots_push_private.bindings','select')
    and not has_table_privilege('anon','roots_push_private.bindings','select') as binding_private;
