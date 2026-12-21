-- Roots 198 · 2026 아드벤트 완주 선물 (191번 적용 후, 웹 배포 전 실행)
-- 12/25~26 현지 기준 24/24 완주 + 24번 미수령 계정. 미접속자도 서버에서 자동 지급.
-- 설치 자체는 보상을 지급하지 않습니다. 기존 달력·수령 함수는 그대로 둡니다.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

do $check$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null
    or to_regprocedure('cron.unschedule(bigint)') is null then
    raise exception '198: Supabase Cron is required';
  end if;
  if exists (select 1 from cron.job where jobname = 'roots-advent-finish-2026'
    and (command <> 'select roots_advent_private.run_advent_finish_2026();' or username <> current_user)) then
    raise exception '198: conflicting job, installation stopped';
  end if;
  if not exists (
    select 1 from pg_proc where oid = to_regprocedure('roots_advent_private.claim_advent_gift(integer,integer,uuid)')
      and prosrc like '%v_hearts := 30%' and prosrc like '%when 24 then 15%'
  ) or not exists (
    select 1 from pg_proc where oid = to_regprocedure('roots_advent_private.claim_json(roots_advent_private.claims)')
      and prosrc like '%awarded_hearts%'
  ) then
    raise exception '198: apply Advent 191 before this file';
  end if;
end;
$check$;

-- Only automatic awards have this marker. Manual gifts never enqueue a popup.
create table if not exists roots_advent_private.finish_notices_2026 (
  claim_id uuid primary key references roots_advent_private.claims(id) on delete cascade,
  presented_at timestamptz
);
alter table roots_advent_private.finish_notices_2026 enable row level security;
revoke all on roots_advent_private.finish_notices_2026 from public, anon, authenticated, service_role;

-- Trusted call sites only: authenticated owner sync below, or the private cron job.
-- Neither client roles nor the public schema get an arbitrary-account entry point.
create or replace function roots_advent_private.grant_advent_finish_2026(owner_id uuid)
returns boolean language plpgsql volatile security invoker set search_path = '' as $$
declare
  new_claim uuid;
begin
  if exists (select 1 from roots_advent_private.claims c where c.user_id = owner_id and c.day = 24) then
    return false;
  end if;
  -- One proof per (account, day), days 1..24 only. No draft or catch-up credits.
  if (select count(*) from roots_advent_private.completions c where c.user_id = owner_id
      and c.day between 1 and 24) <> 24 then
    return false;
  end if;

  -- The same unique key used by 191 locks out both kinds of manual reward.
  -- All four writes commit together. Do not recover a failed ledger insert
  -- by leaving a badge or marking a notice as shown.
  insert into roots_advent_private.claims (user_id, day, reward_type)
    values (owner_id, 24, 'badge')
    on conflict (user_id, day) do nothing returning id into new_claim;
  if new_claim is null then return false; end if;
  insert into public.love_heart_events (user_id, source_type, source_id, target_owner_id, amount)
    values (owner_id, 'advent_calendar', new_claim, null, 30);
  insert into public.love_heart_wallets as w (user_id, balance, lifetime_earned, created_at, updated_at)
    values (owner_id, 30, 30, now(), now())
    on conflict (user_id) do update set balance = w.balance + 30,
      lifetime_earned = w.lifetime_earned + 30, updated_at = now();
  insert into roots_advent_private.finish_notices_2026 (claim_id) values (new_claim);
  return true;
end;
$$;
revoke all on function roots_advent_private.grant_advent_finish_2026(uuid)
  from public, anon, authenticated, service_role;

-- false: award if eligible, return whether the congratulations are pending.
-- true: reserve a pending presentation once, even across concurrent devices.
create or replace function roots_advent_private.sync_advent_finish_2026(
  p_utc_offset_minutes integer, p_expected_user_id uuid, p_present boolean
) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  owner_id uuid := roots_advent_private.current_owner(p_expected_user_id);
  local_day date := roots_advent_private.device_date(p_utc_offset_minutes, statement_timestamp());
begin
  if p_present is null or local_day not in (date '2026-12-25', date '2026-12-26') then
    return false;
  end if;

  perform roots_advent_private.grant_advent_finish_2026(owner_id);

  if not p_present then
    return exists (
      select 1 from roots_advent_private.finish_notices_2026 n
      join roots_advent_private.claims c on c.id = n.claim_id
      where c.user_id = owner_id and c.day = 24 and c.reward_type = 'badge' and n.presented_at is null
    );
  end if;
  update roots_advent_private.finish_notices_2026 n set presented_at = statement_timestamp()
    from roots_advent_private.claims c
    where c.id = n.claim_id and c.user_id = owner_id and c.day = 24 and c.reward_type = 'badge'
      and n.presented_at is null;
  return found;
end;
$$;

create or replace function public.sync_advent_finish_2026(
  p_utc_offset_minutes integer, p_expected_user_id uuid, p_present boolean
) returns boolean language sql volatile security invoker set search_path = '' as $$
  select roots_advent_private.sync_advent_finish_2026(p_utc_offset_minutes, p_expected_user_id, p_present);
$$;

revoke all on function roots_advent_private.sync_advent_finish_2026(integer,uuid,boolean),
  public.sync_advent_finish_2026(integer,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function roots_advent_private.sync_advent_finish_2026(integer,uuid,boolean),
  public.sync_advent_finish_2026(integer,uuid,boolean) to authenticated;

-- Server fallback for users who never visit Home. Use the UTC offset captured
-- with the final day's proof. The calendar itself stays closed after the 24th.
create or replace function roots_advent_private.run_advent_finish_2026()
returns integer language plpgsql volatile security invoker set search_path = '' as $$
declare
  at_time timestamptz := statement_timestamp();
  recipient uuid;
  job_id bigint;
  paid integer := 0;
begin
  -- JS offsets in this event are bounded to +/- 14 hours.
  if at_time < timestamptz '2026-12-24 10:00:00+00' then return 0; end if;
  if at_time >= timestamptz '2026-12-27 14:00:00+00' then
    for job_id in select j.jobid from cron.job j
      where j.jobname = 'roots-advent-finish-2026' and j.username = current_user
        and j.command = 'select roots_advent_private.run_advent_finish_2026();'
    loop
      perform cron.unschedule(job_id);
    end loop;
    return 0;
  end if;

  for recipient in
    select c.user_id from roots_advent_private.completions c
    where c.day = 24 and roots_advent_private.device_date(c.utc_offset_minutes, at_time)
      in (date '2026-12-25', date '2026-12-26')
      and not exists (select 1 from roots_advent_private.claims g where g.user_id = c.user_id and g.day = 24)
    order by c.user_id
  loop
    begin
      if roots_advent_private.grant_advent_finish_2026(recipient) then paid := paid + 1; end if;
    exception when others then
      -- Roll back this account only. The next run can retry the missing grant.
      raise warning 'Advent 2026 automatic reward deferred (SQLSTATE %)', sqlstate;
    end;
  end loop;
  return paid;
end;
$$;
revoke all on function roots_advent_private.run_advent_finish_2026()
  from public, anon, authenticated, service_role;

-- A named schedule is safe to reinstall. No other jobs are modified.
do $install$
begin
  if statement_timestamp() < timestamptz '2026-12-27 14:00:00+00' then
    perform cron.schedule('roots-advent-finish-2026', '*/10 * 24-28 12 *',
      'select roots_advent_private.run_advent_finish_2026();');
  end if;
end;
$install$;
notify pgrst, 'reload schema';
commit;

-- 12월 24일 전에 설치 후 확인: 네 열 모두 true. 아래 확인은 보상을 지급하지 않습니다.
select to_regclass('roots_advent_private.finish_notices_2026') is not null as notice_ready,
  has_function_privilege('authenticated','public.sync_advent_finish_2026(integer,uuid,boolean)','EXECUTE') as login_allowed,
  not has_function_privilege('anon','public.sync_advent_finish_2026(integer,uuid,boolean)','EXECUTE') as anon_blocked,
  exists (select 1 from cron.job where jobname='roots-advent-finish-2026' and active
    and username=current_user and command='select roots_advent_private.run_advent_finish_2026();') as cron_ready;
