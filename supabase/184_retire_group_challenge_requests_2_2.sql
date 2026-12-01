-- 그룹장 챌린지 신청을 종료합니다. 전체를 한 번 실행하세요.
begin;

-- Older clients can submit requests directly to the table.
revoke insert on table public.group_challenge_requests
  from public, anon, authenticated;
drop policy if exists roots_group_challenge_requests_insert_group_member
  on public.group_challenge_requests;
drop policy if exists roots_group_challenge_requests_insert_group_leader
  on public.group_challenge_requests;

-- Previous versions of the group management API submitted through service_role.
revoke execute on function public.request_group_challenge_as_leader(
  uuid, uuid, text, text, date, integer, text, text, text
) from public, anon, authenticated, service_role;

commit;

-- 정상 결과는 한 행이며 세 항목 모두 true입니다.
select
  not has_any_column_privilege('authenticated', 'public.group_challenge_requests', 'INSERT')
    and not has_any_column_privilege('anon', 'public.group_challenge_requests', 'INSERT')
    as client_submission_closed,
  not exists (
    select 1
    from (values ('anon'), ('authenticated'), ('service_role')) as app_roles(role_name)
    where has_function_privilege(
      app_roles.role_name::name,
      'public.request_group_challenge_as_leader(uuid,uuid,text,text,date,integer,text,text,text)',
      'EXECUTE'
    )
  ) as request_rpc_closed,
  has_table_privilege('authenticated', 'public.group_challenge_requests', 'SELECT')
    as request_history_read_preserved;
