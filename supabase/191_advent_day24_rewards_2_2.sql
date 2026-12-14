-- 191_advent_day24_rewards_2_2.sql
-- Roots 2026 Advent Calendar, based on roots_safe_current_20261214_1448.zip.
-- Run the entire file after the matching app release and before Dec 24.
-- For new day-24 claims only: all 24 days -> badge + 30 hearts, otherwise
-- 15 hearts. No backfill or reclassification of a previously claimed gift.
-- Existing eligibility, table constraints, RPC signatures and grants stay intact.

begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

-- Only replace the existing private functions. Never create a new entry
-- point with default privileges if the base migration is missing.
do $preflight$
begin
  if to_regprocedure('roots_advent_private.claim_json(roots_advent_private.claims)') is null
    or to_regprocedure('roots_advent_private.claim_advent_gift(integer,integer,uuid)') is null then
    raise exception 'Apply the original Advent Calendar migration first.';
  end if;
end;
$preflight$;

-- Both the initial claim and a later calendar read use this serializer.
-- Old clients reject the ENTIRE calendar unless the day-24 hearts field
-- is 5. Keep that legacy wire value only. The new app uses awarded_hearts
-- from the saved claim or, for a badge, its single linked heart payment.
create or replace function roots_advent_private.claim_json(p_claim roots_advent_private.claims)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'day', p_claim.day, 'reward_type', p_claim.reward_type,
    'heart_count', case when p_claim.day = 24 and p_claim.reward_type = 'hearts'
                        then 5 else p_claim.heart_count end,
    'item_key', p_claim.item_key, 'claimed_at', p_claim.claimed_at
  ) || case when p_claim.day = 24 then jsonb_build_object(
    'awarded_hearts', case when p_claim.reward_type = 'badge' then (
      select e.amount from public.love_heart_events e
      where e.user_id = p_claim.user_id and e.source_type = 'advent_calendar'
        and e.source_id = p_claim.id
    ) else p_claim.heart_count end
  ) else '{}'::jsonb end;
$$;

create or replace function roots_advent_private.claim_advent_gift(
  p_day integer, p_utc_offset_minutes integer, p_expected_user_id uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := roots_advent_private.current_owner(p_expected_user_id);
  v_today date := roots_advent_private.device_date(p_utc_offset_minutes, statement_timestamp());
  v_claim roots_advent_private.claims%rowtype;
  v_reward_type text;
  v_hearts integer;
  v_item_keys text[];
  v_item_key text;
  v_credit integer;
begin
  if p_day is null or p_day not between 1 and 24 then raise exception 'invalid_day' using errcode = '22023'; end if;
  select * into v_claim from roots_advent_private.claims claim where claim.user_id = v_user_id and claim.day = p_day;
  if found then return roots_advent_private.claim_json(v_claim); end if;

  if v_today not between date '2026-12-01' and date '2026-12-24' then
    raise exception 'outside_event' using errcode = '22023';
  end if;
  if date '2026-12-01' + (p_day - 1) > v_today then raise exception 'future_day' using errcode = '22023'; end if;
  if not exists (select 1 from roots_advent_private.completions proof where proof.user_id = v_user_id and proof.day = p_day) then
    raise exception 'not_eligible' using errcode = '22023';
  end if;

  if p_day = 24 and (select count(*) from roots_advent_private.completions proof where proof.user_id = v_user_id) = 24 then
    v_reward_type := 'badge';
    v_hearts := 30;
  elsif p_day in (1, 5, 9, 14, 18, 22, 24) then
    v_reward_type := 'hearts';
    v_hearts := case p_day when 1 then 5 when 5 then 7 when 9 then 10
      when 14 then 13 when 18 then 15 when 22 then 20 when 24 then 15 end;
  elsif p_day in (3, 6, 10, 13, 20, 23) then
    v_reward_type := 'verse';
  else
    v_reward_type := 'item';
    v_item_key := case p_day
      when 2 then 'advent_2026_sheep'
      when 4 then 'advent_2026_red_scarf'
      when 7 then 'advent_2026_bethlehem'
      when 8 then 'advent_2026_cream_knit'
      when 11 then 'advent_2026_tree'
      when 12 then 'advent_2026_hat'
      when 15 then 'advent_2026_cream_scarf'
      when 16 then 'advent_2026_church'
      when 17 then 'advent_2026_cardigan'
      when 19 then 'advent_2026_snowman'
      when 21 then 'advent_2026_home' end;
    -- Both fitted silhouettes belong to one gift so switching avatar later does
    -- not take the earned outfit away. The claim keeps its stable base key.
    v_item_keys := case when p_day in (4, 8, 12, 15, 17)
      then array[v_item_key || '_rootsman', v_item_key || '_rootswoman']
      else array[v_item_key] end;
    if v_item_key is null or (
      select count(*) from public.heart_shop_items item where item.item_key = any(v_item_keys)
    ) <> cardinality(v_item_keys) then
      raise exception 'reward_unavailable' using errcode = '55000';
    end if;
  end if;

  -- The unique owner/day row is the award lock. Any failed grant rolls back that
  -- row too, so a retry can safely complete the original transaction.
  -- A badge stays a badge in the profile. The existing claim check allows a
  -- heart_count only for heart-only gifts. The ledger records both payouts.
  insert into roots_advent_private.claims (user_id, day, reward_type, heart_count, item_key)
    values (v_user_id, p_day, v_reward_type,
      case when v_reward_type = 'hearts' then v_hearts end, v_item_key)
    on conflict (user_id, day) do nothing returning * into v_claim;
  if not found then
    select * into strict v_claim from roots_advent_private.claims claim
      where claim.user_id = v_user_id and claim.day = p_day;
    return roots_advent_private.claim_json(v_claim);
  end if;

  if v_hearts is not null then
    insert into public.love_heart_events (user_id, source_type, source_id, target_owner_id, amount)
      values (v_user_id, 'advent_calendar', v_claim.id, null, v_hearts)
      on conflict (user_id, source_type, source_id) do nothing returning amount into v_credit;
    if p_day = 24 and v_credit is distinct from v_hearts then
      raise exception 'reward_unavailable' using errcode = '55000';
    end if;
    if v_credit is not null then
      insert into public.love_heart_wallets as wallet (user_id, balance, lifetime_earned, created_at, updated_at)
        values (v_user_id, v_credit, v_credit, now(), now())
        on conflict (user_id) do update set balance = wallet.balance + excluded.balance,
          lifetime_earned = wallet.lifetime_earned + excluded.lifetime_earned, updated_at = now();
    end if;
  elsif v_reward_type = 'item' then
    insert into public.heart_shop_purchases (user_id, item_key, price_paid, is_enabled)
      select v_user_id, entitlement.item_key, 0, false from unnest(v_item_keys) entitlement(item_key)
      on conflict (user_id, item_key) do nothing;
  end if;
  return roots_advent_private.claim_json(v_claim);
end;
$$;

commit;
