-- Roots 202 · 개인별 운영 안내
-- 웹 배포 전 SQL Editor에서 전체 실행합니다. 설치 자체로는 어떤 안내도 등록하지 않습니다.
-- 운영자용 등록·조회·취소 예시는 맨 아래에 있습니다. 공개 API에는 본인용 RPC 두 개만 둡니다.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

create schema if not exists roots_notice_private;
revoke all on schema roots_notice_private from public, anon, authenticated, service_role;
grant usage on schema roots_notice_private to authenticated;

-- 언어별 제목과 본문만 저장합니다. 하나 이상의 번역이 필요합니다.
create or replace function roots_notice_private.valid_copy(p_copy jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  lang text;
  entry jsonb;
begin
  if jsonb_typeof(p_copy) is distinct from 'object' or p_copy = '{}'::jsonb then return false; end if;
  for lang, entry in select * from jsonb_each(p_copy) loop
    if lang not in ('ko','en','de','fr','es') or jsonb_typeof(entry) <> 'object' then return false; end if;
    if jsonb_typeof(entry->'title') is distinct from 'string'
       or jsonb_typeof(entry->'body') is distinct from 'string'
       or entry - 'title' - 'body' <> '{}'::jsonb
       or char_length(entry->>'title') not between 1 and 120
       or char_length(entry->>'body') not between 1 and 2000
       or (entry->>'title') !~ '[^[:space:]]'
       or (entry->>'body') !~ '[^[:space:]]' then return false; end if;
  end loop;
  return true;
end;
$$;
revoke all on function roots_notice_private.valid_copy(jsonb) from public, anon, authenticated, service_role;

create table if not exists roots_notice_private.notices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null unique,
  kind text not null,
  warning_level integer,
  translations jsonb not null check (roots_notice_private.valid_copy(translations)),
  created_at timestamptz not null default clock_timestamp(),
  shown_at timestamptz,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  check ((kind = 'notice' and warning_level is null) or
         (kind = 'warning' and warning_level is not null and warning_level between 1 and 3)),
  check (shown_at is null or shown_at >= created_at),
  check (confirmed_at is null or (shown_at is not null and confirmed_at >= shown_at and cancelled_at is null))
);
alter table roots_notice_private.notices enable row level security;
revoke all on table roots_notice_private.notices from public, anon, authenticated, service_role;
create index if not exists notices_user_history_idx on roots_notice_private.notices (user_id, created_at, id);
create index if not exists notices_pending_idx on roots_notice_private.notices (user_id, created_at, id)
  where confirmed_at is null and cancelled_at is null;

-- SQL Editor 운영자 전용. 같은 요청 ID를 재실행해도 기존 기록은 변경되지 않습니다.
-- 잘못된 UUID는 외래 키로 거부합니다. 이름만으로 수신자를 자동 선택하지 않습니다.
create or replace function roots_notice_private.enqueue(
  p_user_id uuid, p_request_id uuid, p_kind text, p_warning_level integer, p_translations jsonb
) returns uuid language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into roots_notice_private.notices (user_id, request_id, kind, warning_level, translations)
    values (p_user_id, p_request_id, p_kind, p_warning_level, p_translations)
    on conflict (request_id) do nothing returning id into v_id;
  if found then return v_id; end if;

  select n.id into v_id from roots_notice_private.notices n
    where n.request_id = p_request_id and n.user_id = p_user_id and n.kind = p_kind
      and n.warning_level is not distinct from p_warning_level and n.translations = p_translations;
  if not found then raise exception 'notice_request_conflict' using errcode = '22023'; end if;
  return v_id;
end;
$$;

create or replace function roots_notice_private.cancel(p_user_id uuid, p_notice_id uuid)
returns boolean language plpgsql volatile security invoker set search_path = '' as $$
begin
  update roots_notice_private.notices set cancelled_at = clock_timestamp()
    where id = p_notice_id and user_id = p_user_id and confirmed_at is null and cancelled_at is null;
  return found;
end;
$$;
revoke all on function roots_notice_private.enqueue(uuid,uuid,text,integer,jsonb),
  roots_notice_private.cancel(uuid,uuid) from public, anon, authenticated, service_role;

-- 앱에 전달할 다음 안내 한 건을 조회합니다. 조회만으로는 표시 기록이 생기지 않습니다.
create or replace function roots_notice_private.get_my_personal_notice(p_expected_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'user_id', n.user_id, 'kind', n.kind,
    'warning_level', n.warning_level, 'translations', n.translations, 'shown_at', n.shown_at)
  from roots_notice_private.notices n
  where n.user_id = (select auth.uid()) and n.user_id = p_expected_user_id
    and n.confirmed_at is null and n.cancelled_at is null
  order by n.created_at, n.id limit 1;
$$;

-- 서버가 앱의 최초 표시 보고와 최초 버튼 확인 보고를 수신한 시간을 각각 기록합니다.
-- 두 기기에서 동시에 확인하거나 재시도해도 기존 시간이 덮어써지지 않습니다.
create or replace function roots_notice_private.record_my_personal_notice(
  p_expected_user_id uuid, p_notice_id uuid, p_event text
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_notice record;
begin
  if v_owner is null or v_owner is distinct from p_expected_user_id
     or p_event is null or p_event not in ('shown','confirmed') then
    return jsonb_build_object('status','unavailable');
  end if;
  select n.shown_at, n.confirmed_at, n.created_at into v_notice
    from roots_notice_private.notices n
    where n.id = p_notice_id and n.user_id = v_owner and n.cancelled_at is null
    for update;
  if not found then return jsonb_build_object('status','unavailable'); end if;
  if v_notice.confirmed_at is not null then return jsonb_build_object('status','confirmed'); end if;
  if p_event = 'shown' then
    if v_notice.shown_at is null then
      update roots_notice_private.notices set shown_at = greatest(clock_timestamp(), v_notice.created_at)
        where id = p_notice_id and user_id = v_owner;
    end if;
    return jsonb_build_object('status','shown');
  end if;
  if v_notice.shown_at is null then return jsonb_build_object('status','not_shown'); end if;
  update roots_notice_private.notices set confirmed_at = greatest(clock_timestamp(), v_notice.shown_at)
    where id = p_notice_id and user_id = v_owner;
  return jsonb_build_object('status','confirmed');
end;
$$;

create or replace function public.get_my_personal_notice(p_expected_user_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select roots_notice_private.get_my_personal_notice(p_expected_user_id);
$$;
create or replace function public.record_my_personal_notice(p_expected_user_id uuid, p_notice_id uuid, p_event text)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select roots_notice_private.record_my_personal_notice(p_expected_user_id, p_notice_id, p_event);
$$;
revoke all on function public.get_my_personal_notice(uuid), public.record_my_personal_notice(uuid,uuid,text),
  roots_notice_private.get_my_personal_notice(uuid), roots_notice_private.record_my_personal_notice(uuid,uuid,text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_personal_notice(uuid), public.record_my_personal_notice(uuid,uuid,text),
  roots_notice_private.get_my_personal_notice(uuid), roots_notice_private.record_my_personal_notice(uuid,uuid,text)
  to authenticated;

notify pgrst, 'reload schema';
commit;

-- 설치 확인 전용. 다섯 열이 모두 true여야 합니다.
select
  (select relrowsecurity from pg_class where oid = 'roots_notice_private.notices'::regclass)
    and not has_table_privilege('authenticated','roots_notice_private.notices','select,insert,update,delete')
    and not has_table_privilege('anon','roots_notice_private.notices','select,insert,update,delete') as notices_private,
  has_schema_privilege('authenticated','roots_notice_private','usage')
    and has_function_privilege('authenticated','public.get_my_personal_notice(uuid)','execute')
    and has_function_privilege('authenticated','roots_notice_private.get_my_personal_notice(uuid)','execute') as lookup_ready,
  has_function_privilege('authenticated','public.record_my_personal_notice(uuid,uuid,text)','execute')
    and has_function_privilege('authenticated','roots_notice_private.record_my_personal_notice(uuid,uuid,text)','execute') as receipts_ready,
  not has_function_privilege('anon','public.get_my_personal_notice(uuid)','execute')
    and not has_function_privilege('anon','public.record_my_personal_notice(uuid,uuid,text)','execute') as anonymous_blocked,
  not has_function_privilege('authenticated','roots_notice_private.enqueue(uuid,uuid,text,integer,jsonb)','execute')
    and not has_function_privilege('authenticated','roots_notice_private.cancel(uuid,uuid)','execute')
    and not has_function_privilege('anon','roots_notice_private.enqueue(uuid,uuid,text,integer,jsonb)','execute')
    and not has_function_privilege('anon','roots_notice_private.cancel(uuid,uuid)','execute') as operator_only;

/*
운영자 전용 예시입니다. 필요한 쿼리만 별도로 복사하고 값을 먼저 확인하세요.
1. 닉네임으로 후보를 조회합니다. 대상이 불분명하면 등록하지 마세요.
select id, name, preferred_language from public.profiles where name = '확인할 닉네임';

2. 요청마다 아래 UUID를 한 번만 생성해 보관합니다. 재시도에는 동일한 요청 UUID를 사용합니다.
select gen_random_uuid() as request_id;

3. 안내를 등록합니다. 일반 안내는 'notice', null, 경고는 'warning', 1 또는 2 또는 3(최종)입니다.
   ko, en, de, fr, es 중 한 언어 이상으로 입력합니다. 제목 1~120자, 본문 1~2000자입니다.
select roots_notice_private.enqueue(
  '<확인한 사용자 UUID>', '<보관한 요청 UUID>', 'notice', null,
  '{"ko":{"title":"제목","body":"안내 본문"}}'::jsonb
) as notice_id;

4. 수신자별 등록·최초 표시·최초 확인·취소 기록을 조회합니다. 표시 기록은 실제 독해를 증명하지 않습니다.
select id, kind, warning_level, created_at, shown_at, confirmed_at, cancelled_at, translations
from roots_notice_private.notices where user_id = '<확인한 사용자 UUID>' order by created_at desc, id desc;

5. 아직 확인 버튼을 누르지 않은 안내를 취소합니다. 표시된 기록은 보존됩니다.
select roots_notice_private.cancel('<확인한 사용자 UUID>', '<안내 UUID>');
*/
