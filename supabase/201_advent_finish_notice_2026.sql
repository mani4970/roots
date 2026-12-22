-- Roots 201 · 0848 통합판. 191, 198 적용 후 웹 배포 전에 이 파일 전체를 한 번 실행.
-- 설치 시 지급 없음. 기존 198번 예약 작업과 홈이 같은 24번 선물 지급 함수를 사용합니다.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

do $check$
begin
  if to_regprocedure('roots_advent_private.grant_advent_finish_2026(uuid)') is null
    or to_regprocedure('roots_advent_private.sync_advent_finish_2026(integer,uuid,boolean)') is null
    or to_regprocedure('roots_advent_private.run_advent_finish_2026()') is null
    or not exists (
      select 1 from pg_proc where oid = to_regprocedure('roots_advent_private.claim_advent_gift(integer,integer,uuid)')
        and prosrc like '%v_hearts := 30%' and prosrc like '%when 24 then 15%'
    ) then
    raise exception '201: Advent 191 and 198 are required';
  end if;
  if not exists (
    select 1 from pg_constraint where conrelid = 'roots_advent_private.claims'::regclass
      and contype = 'p' and not condeferrable and pg_get_constraintdef(oid) = 'PRIMARY KEY (user_id, day)'
  ) or not exists (
    select 1 from pg_constraint where conrelid = 'roots_advent_private.completions'::regclass
      and contype = 'p' and pg_get_constraintdef(oid) = 'PRIMARY KEY (user_id, day)'
  ) or not exists (
    select 1 from pg_constraint where conrelid = 'public.love_heart_events'::regclass
      and contype = 'u' and pg_get_constraintdef(oid) = 'UNIQUE (user_id, source_type, source_id)'
  ) then
    raise exception '201: Advent uniqueness guards are missing';
  end if;
  if statement_timestamp() < timestamptz '2026-12-27 14:00:00+00' and
    (select count(*) from cron.job where jobname = 'roots-advent-finish-2026' and active
      and command = 'select roots_advent_private.run_advent_finish_2026();') <> 1 then
    raise exception '201: expected one active Advent 198 job';
  end if;
end;
$check$;

alter table roots_advent_private.finish_notices_2026
  add column if not exists lease_token uuid,
  add column if not exists lease_until timestamptz;

-- Only the existing dated cron and owner sync may call this function. Evaluate
-- eligibility and choose one reward from the same snapshot of on-time proofs.
create or replace function roots_advent_private.grant_advent_finish_2026(owner_id uuid)
returns boolean language plpgsql volatile security invoker set search_path = '' as $$
declare
  full_calendar boolean;
  new_claim uuid;
  hearts integer;
  credited integer;
begin
  select count(*) = 24 into full_calendar
    from roots_advent_private.completions p
    where p.user_id = owner_id and p.day between 1 and 24
    having bool_or(p.day = 24);
  if not found then return false; end if;
  hearts := case when full_calendar then 30 else 15 end;

  -- Same primary key as the manual claim in 191. Only the transaction that
  -- inserts day 24 may write a ledger entry, increment the wallet and queue a
  -- notice. A conflict with any earlier claim, regardless of type, pays zero.
  insert into roots_advent_private.claims (user_id, day, reward_type, heart_count)
    values (owner_id, 24, case when full_calendar then 'badge' else 'hearts' end,
      case when not full_calendar then hearts end)
    on conflict (user_id, day) do nothing returning id into new_claim;
  if not found then return false; end if;

  insert into public.love_heart_events (user_id, source_type, source_id, target_owner_id, amount)
    values (owner_id, 'advent_calendar', new_claim, null, hearts)
    returning amount into credited;
  if credited is distinct from hearts then
    raise exception 'reward_unavailable' using errcode = '55000';
  end if;
  insert into public.love_heart_wallets as w (user_id, balance, lifetime_earned, created_at, updated_at)
    values (owner_id, credited, credited, now(), now())
    on conflict (user_id) do update set balance = w.balance + excluded.balance,
      lifetime_earned = w.lifetime_earned + excluded.lifetime_earned, updated_at = now();
  if not found then raise exception 'wallet_unavailable' using errcode = '55000'; end if;
  insert into roots_advent_private.finish_notices_2026 (claim_id) values (new_claim);
  if not found then raise exception 'notice_unavailable' using errcode = '55000'; end if;
  return true;
end;
$$;
revoke all on function roots_advent_private.grant_advent_finish_2026(uuid)
  from public, anon, authenticated, service_role;

-- Preserve 198's public signature. Old clients cannot mark unseen notices as
-- presented or mistake a hearts-only gift for the completion badge.
create or replace function roots_advent_private.sync_advent_finish_2026(
  p_utc_offset_minutes integer, p_expected_user_id uuid, p_present boolean
) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  owner_id uuid := roots_advent_private.current_owner(p_expected_user_id);
  local_day date := roots_advent_private.device_date(p_utc_offset_minutes, statement_timestamp());
begin
  if p_present is distinct from false or local_day not in (date '2026-12-25', date '2026-12-26') then
    return false;
  end if;
  perform roots_advent_private.grant_advent_finish_2026(owner_id);
  return exists (
    select 1 from roots_advent_private.finish_notices_2026 n
    join roots_advent_private.claims c on c.id = n.claim_id
    where c.user_id = owner_id and c.day = 24 and n.presented_at is null
      and (c.reward_type = 'badge' or (c.reward_type = 'hearts' and c.heart_count = 15))
  );
end;
$$;

-- Presentation is independent of payment. Identify the gift from the winning
-- claim, never from a client-supplied amount or a second count of the days.
create or replace function roots_advent_private.advent_finish_notice_2026(
  p_expected_user_id uuid, p_utc_offset_minutes integer, p_token uuid, p_ack boolean
) returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  owner_id uuid := roots_advent_private.current_owner(p_expected_user_id);
  notice record;
begin
  if p_token is null or p_ack is null then return 'unavailable'; end if;
  if not p_ack and roots_advent_private.device_date(p_utc_offset_minutes, statement_timestamp())
      not in (date '2026-12-25', date '2026-12-26') then
    return 'unavailable';
  end if;

  select n.claim_id, n.presented_at, n.lease_token, n.lease_until, c.reward_type into notice
    from roots_advent_private.finish_notices_2026 n
    join roots_advent_private.claims c on c.id = n.claim_id
    where c.user_id = owner_id and c.day = 24
      and (c.reward_type = 'badge' or (c.reward_type = 'hearts' and c.heart_count = 15))
    for update of n;
  if not found then return 'unavailable'; end if;
  if notice.presented_at is not null then return 'done'; end if;

  if p_ack then
    -- Permit a delayed offline acknowledgement only for the last issued lease.
    if notice.lease_token is distinct from p_token then return 'stale'; end if;
    update roots_advent_private.finish_notices_2026
      set presented_at = clock_timestamp(), lease_token = null, lease_until = null
      where claim_id = notice.claim_id;
    return 'done';
  end if;

  if notice.lease_token is distinct from p_token and notice.lease_until > clock_timestamp() then
    return 'busy';
  end if;
  update roots_advent_private.finish_notices_2026
    set lease_token = p_token, lease_until = clock_timestamp() + interval '45 seconds'
    where claim_id = notice.claim_id;
  return 'reserved_' || notice.reward_type;
end;
$$;

create or replace function public.advent_finish_notice_2026(
  p_expected_user_id uuid, p_utc_offset_minutes integer, p_token uuid, p_ack boolean
) returns text language sql volatile security invoker set search_path = '' as $$
  select roots_advent_private.advent_finish_notice_2026(
    p_expected_user_id, p_utc_offset_minutes, p_token, p_ack
  );
$$;

revoke all on function roots_advent_private.advent_finish_notice_2026(uuid,integer,uuid,boolean),
  public.advent_finish_notice_2026(uuid,integer,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function roots_advent_private.advent_finish_notice_2026(uuid,integer,uuid,boolean),
  public.advent_finish_notice_2026(uuid,integer,uuid,boolean) to authenticated;

notify pgrst, 'reload schema';
commit;

-- 설치 확인 전용. 12월 24일 전에 실행하면 다섯 열이 모두 true여야 합니다.
select
  has_function_privilege('authenticated','public.advent_finish_notice_2026(uuid,integer,uuid,boolean)','execute')
    and has_function_privilege('authenticated','roots_advent_private.advent_finish_notice_2026(uuid,integer,uuid,boolean)','execute') as notice_ready,
  not has_function_privilege('anon','public.advent_finish_notice_2026(uuid,integer,uuid,boolean)','execute')
    and not has_function_privilege('anon','roots_advent_private.advent_finish_notice_2026(uuid,integer,uuid,boolean)','execute') as anonymous_blocked,
  not has_table_privilege('authenticated','roots_advent_private.finish_notices_2026','select,insert,update,delete')
    and not has_function_privilege('authenticated','roots_advent_private.grant_advent_finish_2026(uuid)','execute') as notices_private,
  exists (select 1 from pg_proc where oid = to_regprocedure('roots_advent_private.grant_advent_finish_2026(uuid)')
    and prosrc like '%then 30 else 15%' and prosrc like '%on conflict (user_id, day) do nothing%') as day24_rewards_ready,
  (select count(*) from cron.job where jobname = 'roots-advent-finish-2026' and active
    and command = 'select roots_advent_private.run_advent_finish_2026();') = 1 as cron_ready;
