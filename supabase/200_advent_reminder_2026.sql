-- Roots 200. Run before deploying the matching web files.
-- A brief reservation serializes devices. Only the rendered popup writes
-- the existing account/day receipt in public.user_campaign_impressions.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '10s';

-- One replaceable timestamp per account. Expiry needs no cleanup job.
create table if not exists roots_advent_private.reminder_leases_2026 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table roots_advent_private.reminder_leases_2026 enable row level security;
revoke all on roots_advent_private.reminder_leases_2026 from public, anon, authenticated, service_role;

create or replace function roots_advent_private.reserve_advent_reminder_2026(
  p_expected_user_id uuid, p_local_date date, p_utc_offset_minutes integer
) returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  owner_id uuid := roots_advent_private.current_owner(p_expected_user_id);
  today date := roots_advent_private.device_date(p_utc_offset_minutes, statement_timestamp());
  reminder_key text := 'advent_2026_unopened_' || to_char(today, 'YYYY-MM-DD');
begin
  if p_local_date is distinct from today or today not between date '2026-12-01' and date '2026-12-24' then
    return 'ineligible';
  end if;
  if exists (select 1 from public.user_campaign_impressions i
    where i.user_id = owner_id and i.campaign_key = reminder_key) then
    return 'seen';
  end if;

  -- Another device may already have opened the last gift since Home loaded.
  if not exists (
    select 1 from roots_advent_private.completions c
    where c.user_id = owner_id and c.day <= today - date '2026-12-01' + 1
      and not exists (select 1 from roots_advent_private.claims g
        where g.user_id = owner_id and g.day = c.day)
  ) then return 'ineligible'; end if;

  insert into roots_advent_private.reminder_leases_2026 as l (user_id, expires_at)
    values (owner_id, clock_timestamp() + interval '12 seconds')
    on conflict (user_id) do update set expires_at = clock_timestamp() + interval '12 seconds'
    where l.expires_at <= clock_timestamp();
  if not found then return 'busy'; end if;
  -- Recheck after the atomic reservation in case another client just confirmed.
  if exists (select 1 from public.user_campaign_impressions i
    where i.user_id = owner_id and i.campaign_key = reminder_key) then
    return 'seen';
  end if;
  return 'reserved';
end;
$$;

create or replace function public.reserve_advent_reminder_2026(
  p_expected_user_id uuid, p_local_date date, p_utc_offset_minutes integer
) returns text language sql volatile security invoker set search_path = '' as $$
  select roots_advent_private.reserve_advent_reminder_2026(p_expected_user_id, p_local_date, p_utc_offset_minutes);
$$;

revoke all on function roots_advent_private.reserve_advent_reminder_2026(uuid,date,integer),
  public.reserve_advent_reminder_2026(uuid,date,integer) from public, anon, authenticated, service_role;
grant execute on function roots_advent_private.reserve_advent_reminder_2026(uuid,date,integer),
  public.reserve_advent_reminder_2026(uuid,date,integer) to authenticated;

notify pgrst, 'reload schema';
select
  has_function_privilege('authenticated','public.reserve_advent_reminder_2026(uuid,date,integer)','execute') as reminder_ready,
  not has_function_privilege('anon','public.reserve_advent_reminder_2026(uuid,date,integer)','execute') as anonymous_blocked,
  not has_table_privilege('authenticated','roots_advent_private.reminder_leases_2026','select,insert,update,delete') as leases_private;
commit;
