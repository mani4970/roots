-- 당일 첫 묵상 하트 +1. 전체를 한 번 실행하세요.
begin;

-- Keep the original installation instant when the migration is run again.
create table if not exists public.daily_reflection_heart_rollout (
  singleton boolean primary key default true check (singleton),
  started_at timestamptz not null default clock_timestamp()
);
alter table public.daily_reflection_heart_rollout enable row level security;
revoke all on table public.daily_reflection_heart_rollout from public, anon, authenticated, service_role;
insert into public.daily_reflection_heart_rollout (singleton) values (true)
on conflict (singleton) do nothing;

-- Preserve the installed source check, including challenge and Advent awards.
do $migration$
declare
  v_source_guard text;
begin
  select pg_get_expr(c.conbin, c.conrelid) into strict v_source_guard
  from pg_constraint c
  where c.conrelid = 'public.love_heart_events'::regclass
    and c.contype = 'c' and c.conname = 'love_heart_events_source_type_check';
  if position('source_type' in v_source_guard) = 0 then
    raise exception 'Unexpected Love Heart source constraint';
  end if;
  if position(quote_literal('daily_reflection') in v_source_guard) = 0 then
    alter table public.love_heart_events drop constraint love_heart_events_source_type_check;
    execute format(
      'alter table public.love_heart_events add constraint love_heart_events_source_type_check check ((%s) or source_type = %L)',
      v_source_guard, 'daily_reflection'
    );
  end if;
end;
$migration$;

-- The ledger is the receipt. The source UUID and local day survive QT deletion.
alter table public.love_heart_events add column if not exists daily_completion_date date;
do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.love_heart_events'::regclass
      and conname = 'love_heart_events_daily_reflection_day_check'
  ) then
    alter table public.love_heart_events add constraint love_heart_events_daily_reflection_day_check
      check (
        (source_type = 'daily_reflection') = (daily_completion_date is not null)
        and (source_type <> 'daily_reflection' or amount = 1)
      );
  end if;
end;
$migration$;
create unique index if not exists love_heart_events_daily_reflection_user_day
  on public.love_heart_events (user_id, daily_completion_date)
  where source_type = 'daily_reflection';

create or replace function public.award_daily_reflection_heart(
  p_qt_record_id uuid, p_completion_date date, p_utc_offset_minutes integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_record_id uuid;
  v_completed_at timestamptz;
  v_paid_record_id uuid;
  v_awarded boolean := false;
  v_same_receipt boolean;
  v_first_daily_heart boolean := false;
  v_balance integer;
begin
  if v_user_id is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;

  if p_qt_record_id is not null and isfinite(p_completion_date)
     and p_utc_offset_minutes between -840 and 840 then
    -- Serialize concurrent devices, including retries for different dates,
    -- so the first-ever receipt for this account is unambiguous.
    perform pg_advisory_xact_lock(hashtextextended('daily_reflection_heart:' || v_user_id::text, 0));
    select e.source_id into v_paid_record_id
    from public.love_heart_events e
    where e.user_id = v_user_id and e.source_type = 'daily_reflection'
      and e.daily_completion_date = p_completion_date;

    if not found then
      -- getTimezoneOffset() is UTC minus local. Use the completion's captured
      -- offset and server timestamp, so a retry after midnight keeps its day.
      select q.id, q.completed_at into v_record_id, v_completed_at
      from public.qt_records q
      where q.user_id = v_user_id and q.date = p_completion_date
        and q.is_draft is false and q.completed_at <= clock_timestamp()
        and ((q.completed_at at time zone 'UTC') - make_interval(mins => p_utc_offset_minutes))::date = p_completion_date
      order by q.completed_at, q.id
      limit 1;

      if v_record_id = p_qt_record_id and v_completed_at >= (
        select r.started_at from public.daily_reflection_heart_rollout r where r.singleton
      ) then
        insert into public.love_heart_events (
          user_id, source_type, source_id, daily_completion_date, amount, created_at
        ) values (v_user_id, 'daily_reflection', p_qt_record_id, p_completion_date, 1, clock_timestamp())
        on conflict do nothing returning source_id into v_paid_record_id;
        v_awarded := found;
        if v_awarded then
          insert into public.love_heart_wallets as w (user_id, balance, lifetime_earned)
          values (v_user_id, 1, 1)
          on conflict (user_id) do update set
            balance = w.balance + 1, lifetime_earned = w.lifetime_earned + 1, updated_at = clock_timestamp();
        end if;
      end if;
    end if;
  end if;

  v_same_receipt := coalesce(v_paid_record_id = p_qt_record_id, false);
  if v_same_receipt then
    select e.source_id = v_paid_record_id into v_first_daily_heart
    from public.love_heart_events e
    where e.user_id = v_user_id and e.source_type = 'daily_reflection'
    order by e.created_at, e.id limit 1;
  end if;
  select w.balance into v_balance from public.love_heart_wallets w where w.user_id = v_user_id;
  return jsonb_build_object(
    'awarded', v_awarded, 'eligible', v_same_receipt, 'already_awarded', v_same_receipt and not v_awarded,
    'first_daily_heart', v_first_daily_heart, 'balance', coalesce(v_balance, 0),
    'amount', case when v_awarded then 1 else 0 end,
    'completion_date', p_completion_date, 'qt_record_id', p_qt_record_id
  );
end;
$$;

revoke all on function public.award_daily_reflection_heart(uuid,date,integer) from public, anon, authenticated, service_role;
grant execute on function public.award_daily_reflection_heart(uuid,date,integer) to authenticated;
commit;

-- 정상 결과는 한 행이며 모든 항목이 true입니다.
select
  (select count(*) = 1 from public.daily_reflection_heart_rollout) as rollout_ready,
  exists (
    select 1 from pg_index where indexrelid = 'public.love_heart_events_daily_reflection_user_day'::regclass
      and indisunique and indisvalid
  ) as daily_uniqueness_ready,
  exists (
    select 1 from pg_constraint where conrelid = 'public.love_heart_events'::regclass
      and conname = 'love_heart_events_source_type_check' and convalidated
      and position(quote_literal('daily_reflection') in pg_get_constraintdef(oid)) > 0
  ) as daily_source_ready,
  has_function_privilege('authenticated', 'public.award_daily_reflection_heart(uuid,date,integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.award_daily_reflection_heart(uuid,date,integer)', 'EXECUTE')
    as authenticated_rpc_ready;
