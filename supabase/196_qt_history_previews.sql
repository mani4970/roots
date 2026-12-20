-- Roots 196 | 개인 묵상 목록 미리보기
-- 웹 배포 전 Supabase SQL Editor에서 파일 전체를 한 번 실행하세요.
-- 완료된 본인 기록만 읽습니다. 기존 기록, 테이블 권한, RLS 정책은 변경하지 않습니다.
-- 같은 이름과 인자의 함수가 이미 있으면 덮어쓰지 않고 중단합니다.

begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

create function public.get_own_qt_history_previews(p_expected_user_id uuid)
returns json
language sql
stable
security invoker
set search_path = ''
as $history$
  -- A changed session must not look like a valid empty archive.
  select case when p_expected_user_id = (select auth.uid()) then (
    -- One JSON value keeps the archive totals and catch-up dates together.
    select coalesce(json_agg(preview order by preview.date desc), '[]'::json)
    from (
      select q.id, q.date, q.bible_ref,
             -- The UI shows 45 characters and uses the next one for "...".
             left(q.key_verse, 46) as key_verse,
             q.bible_version, q.qt_mode,
             case when q.qt_mode = 'free' then left(q.meditation, 46) end as meditation
      from public.qt_records as q
      where q.user_id = p_expected_user_id
        and q.is_draft is false
    ) as preview
  ) end;
$history$;

revoke all on function public.get_own_qt_history_previews(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_own_qt_history_previews(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;

-- 아래 네 항목이 모두 true인지 확인하세요. 실제 묵상 데이터는 조회하지 않습니다.
select
  has_function_privilege('authenticated', p.oid, 'execute') as login_allowed,
  not has_function_privilege('anon', p.oid, 'execute') as anon_blocked,
  not p.prosecdef as invoker_rights,
  p.provolatile = 's' as stable_read
from pg_catalog.pg_proc as p
where p.oid = 'public.get_own_qt_history_previews(uuid)'::regprocedure;
