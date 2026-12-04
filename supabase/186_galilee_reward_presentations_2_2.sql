-- Run this whole numbered file in the Supabase SQL editor before the app release.
-- Presentation receipts only: no progress, streak, badge, heart or reward calculation changes.
-- SQL 165 must already be installed. Existing users are not backfilled.
begin;

do $$
begin
  if to_regclass('public.reflection_reward_presentations') is null
    or to_regprocedure('public.import_reflection_reward_presentations(uuid,jsonb)') is null
    or to_regprocedure('public.record_bible_reflection_progress_with_receipts(uuid,date)') is null
    or to_regprocedure('public.record_bible_reflection_progress(uuid,date)') is null then
    raise exception 'Install SQL 165 reflection presentation receipts before SQL 186';
  end if;
end;
$$;

create or replace function public.record_bible_reflection_progress_with_receipts(
  p_user_id uuid,
  p_date date
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
  v_days integer;
  v_day integer;
  v_keys text[] := '{}'::text[];
  v_badge jsonb;
  v_receipts jsonb;
begin
  -- This call retains its existing auth, completed-record check, row lock,
  -- date window, idempotency, progress math and badge eligibility.
  v_result := public.record_bible_reflection_progress(p_user_id, p_date);
  if coalesce((v_result ->> 'updated')::boolean, false) then
    v_days := (v_result #>> '{profile,streak_days}')::integer;
    v_day := ((v_days - 1) % 100) + 1;
    for v_badge in select value from jsonb_array_elements(coalesce(v_result -> 'awarded_badges', '[]'::jsonb)) loop
      v_keys := array_append(v_keys, v_badge #>> '{}');
    end loop;
    if v_days between 1 and 300 then
      if v_days % 100 = 0 then
        v_keys := array_append(v_keys, 'map_complete');
      else
        v_keys := array_append(v_keys, 'action');
        if v_days in (101, 201) then
          v_keys := array_append(v_keys, 'map_start');
        end if;
      end if;
      if (v_days <= 200 and v_day > 1 and v_day % 10 = 1)
        or (v_days > 200 and v_day in (8, 11, 16, 19, 31, 41, 51, 61, 70, 71, 81, 91)) then
        v_keys := array_append(v_keys, 'stage');
      end if;
    elsif v_days between 301 and 500 then
      -- One continuous 200-day journey: day 400 still awards its existing
      -- fruit badge, but it does not finish or restart this visual journey.
      if v_days = 500 then
        v_keys := array_append(v_keys, 'map_complete');
      else
        v_keys := array_append(v_keys, 'action');
        if v_days = 301 then
          v_keys := array_append(v_keys, 'map_start');
        end if;
        if v_days in (308, 315, 322, 325, 329, 334, 339, 344, 349,
          356, 363, 371, 378, 385, 393, 401, 409, 417, 425, 433,
          441, 449, 457, 463, 470, 478, 485, 493) then
          v_keys := array_append(v_keys, 'stage');
        end if;
      end if;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('date', p_date, 'days', v_days, 'itemKey', key)), '[]'::jsonb)
      into v_receipts from unnest(v_keys) as key;
    perform public.import_reflection_reward_presentations(p_user_id, v_receipts);
  end if;
  return v_result;
end;
$$;

-- Keep the existing invoker/authenticated-only boundary from SQL 165.
revoke execute on function public.record_bible_reflection_progress_with_receipts(uuid, date)
  from public, anon, authenticated, service_role;
grant execute on function public.record_bible_reflection_progress_with_receipts(uuid, date)
  to authenticated;

commit;

-- All booleans should be true. Only the presentation wrapper above is replaced.
select
  (select not prosecdef from pg_proc
    where oid = 'public.record_bible_reflection_progress_with_receipts(uuid,date)'::regprocedure)
    as wrapper_is_security_invoker,
  has_function_privilege('authenticated',
    'public.record_bible_reflection_progress_with_receipts(uuid,date)', 'execute')
    as authenticated_wrapper_allowed,
  not has_function_privilege('anon',
    'public.record_bible_reflection_progress_with_receipts(uuid,date)', 'execute')
    as anonymous_wrapper_blocked,
  (select relrowsecurity from pg_class
    where oid = 'public.reflection_reward_presentations'::regclass)
    as receipts_rls_enabled,
  to_regprocedure('public.record_bible_reflection_progress(uuid,date)') is not null
    as existing_progress_rpc_present;
