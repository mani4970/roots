-- Christian Roots 199. Apply once, immediately before deploying the matching web files.
-- One transaction. SQL 166 keeps its normal trigger; only cutover grants are silent.
-- Only badges held before cutover retain the original criteria for that owner.
-- No changes to reflection progress, heart balances, special awards or existing receipts.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

do $preflight$
begin
  if to_regprocedure('public.sync_own_faith_badges(uuid,text)') is not null then
    raise exception '199 already installed. No backfill was repeated.';
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.profiles'::regclass
      and tgname = 'roots_activity_badge_presentation_capture'
      and tgenabled in ('O','A') and not tgisinternal
      and tgfoid = 'roots_badge_private.capture_activity_badge_presentations()'::regprocedure
  ) then raise exception '199 requires the active badge receipt trigger from 166'; end if;
  if to_regprocedure('public.award_own_prayer_share_badges(uuid,boolean)') is null
     or to_regprocedure('public.award_own_qt_share_badges(uuid,boolean)') is null
     or to_regprocedure('public.award_own_group_activity_badges(uuid,uuid)') is null
     or to_regprocedure('public.award_own_paul_badge(uuid)') is null
     or to_regprocedure('public.award_own_reward_badge(uuid,text)') is null then
    raise exception '199 requires the existing 89-93 badge functions';
  end if;
end;
$preflight$;

-- Both the migration and the online check use exactly these same keys and thresholds.
create function roots_badge_private.faith_owned(p public.profiles)
returns text[] language sql immutable set search_path = '' as $$
  select array_remove(array[
    case when (p).badge_word_fruit is true then 'badge_word_fruit' end,
    case when (p).badge_word_peace is true then 'badge_word_peace' end,
    case when (p).badge_qt_bird is true then 'badge_qt_bird' end,
    case when (p).badge_prayer_ember is true then 'badge_prayer_ember' end,
    case when (p).badge_peter is true then 'badge_peter' end,
    case when (p).badge_paul is true then 'badge_paul' end,
    case when (p).badge_prayer_warrior is true then 'badge_prayer_warrior' end,
    case when (p).badge_jesus_and_me is true then 'badge_jesus_and_me' end,
    case when (p).badge_joseph is true then 'badge_joseph' end,
    case when (p).badge_receive_my_love is true then 'badge_receive_my_love' end,
    case when (p).badge_roots_together is true then 'badge_roots_together' end,
    case when (p).badge_jesus_love is true then 'badge_jesus_love' end,
    case when (p).badge_prayer_cheer is true then 'badge_prayer_cheer' end
  ]::text[],null);
$$;

create function roots_badge_private.faith_due(
  already text[], days integer, written bigint, answers bigint, thanks bigint, challenges bigint
) returns text[] language sql immutable set search_path = '' as $$
  select array(
    select rule.k from (values
      (1, 'badge_word_fruit', days >= 180),
      (2, 'badge_word_peace', days >= 365),
      (3, 'badge_qt_bird', days >= 730),
      (4, 'badge_prayer_ember', written >= 7),
      (5, 'badge_peter', written >= 15),
      (6, 'badge_paul', written >= 30),
      (7, 'badge_prayer_warrior', written >= 50),
      (8, 'badge_jesus_and_me', answers >= 10),
      (9, 'badge_joseph', answers >= 30),
      (10, 'badge_receive_my_love', thanks >= 7),
      (11, 'badge_roots_together', thanks >= 20),
      (12, 'badge_jesus_love', thanks >= 35),
      (13, 'badge_prayer_cheer', challenges >= 5)
    ) rule(ord,k,eligible)
    where rule.eligible and not rule.k = any(already)
    order by rule.ord
  );
$$;

-- Caller holds either the owner's row lock or the short migration write lock.
-- CASE preserves null/false/true on every other flag. No dynamic column names.
create function roots_badge_private.grant_faith(p_id uuid, due text[])
returns void language plpgsql set search_path = '' as $$
begin
  if cardinality(due) > 0 then
    update public.profiles p set
      badge_word_fruit = case when 'badge_word_fruit' = any(due) then true else p.badge_word_fruit end,
      badge_word_peace = case when 'badge_word_peace' = any(due) then true else p.badge_word_peace end,
      badge_qt_bird = case when 'badge_qt_bird' = any(due) then true else p.badge_qt_bird end,
      badge_prayer_ember = case when 'badge_prayer_ember' = any(due) then true else p.badge_prayer_ember end,
      badge_peter = case when 'badge_peter' = any(due) then true else p.badge_peter end,
      badge_paul = case when 'badge_paul' = any(due) then true else p.badge_paul end,
      badge_prayer_warrior = case when 'badge_prayer_warrior' = any(due) then true else p.badge_prayer_warrior end,
      badge_jesus_and_me = case when 'badge_jesus_and_me' = any(due) then true else p.badge_jesus_and_me end,
      badge_joseph = case when 'badge_joseph' = any(due) then true else p.badge_joseph end,
      badge_receive_my_love = case when 'badge_receive_my_love' = any(due) then true else p.badge_receive_my_love end,
      badge_roots_together = case when 'badge_roots_together' = any(due) then true else p.badge_roots_together end,
      badge_jesus_love = case when 'badge_jesus_love' = any(due) then true else p.badge_jesus_love end,
      badge_prayer_cheer = case when 'badge_prayer_cheer' = any(due) then true else p.badge_prayer_cheer end
    where p.id = p_id;
    if not found then raise exception 'Missing badge owner'; end if;
  end if;
end;
$$;

revoke all on function roots_badge_private.faith_owned(public.profiles),
  roots_badge_private.faith_due(text[],integer,bigint,bigint,bigint,bigint),
  roots_badge_private.grant_faith(uuid,text[]) from public, anon, authenticated, service_role;

-- A single immutable list per prior holder. The cutover below is its only writer.
-- Delay the foreign key until the existing profile write lock is held.
create table roots_badge_private.legacy_faith_badges (
  user_id uuid primary key,
  badge_keys text[] not null check (cardinality(badge_keys) between 1 and 13)
);
alter table roots_badge_private.legacy_faith_badges enable row level security;
revoke all on table roots_badge_private.legacy_faith_badges from public, anon, authenticated, service_role;

-- A pending popup can precede the first sync. This reads one owner key only,
-- without computing eligibility or changing a badge or acknowledgement.
create function public.read_own_legacy_faith_badges(p_user_id uuid)
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null or p_user_id is distinct from uid then
    raise exception 'Badge owner mismatch' using errcode = '42501';
  end if;
  return coalesce((
    select l.badge_keys from roots_badge_private.legacy_faith_badges l where l.user_id = uid
  ), '{}'::text[]);
end;
$$;
revoke all on function public.read_own_legacy_faith_badges(uuid) from public, anon, authenticated, service_role;
grant execute on function public.read_own_legacy_faith_badges(uuid) to authenticated;

-- Scopes select work, never counts. Reads are by authenticated owner.
-- Only missing eligible awards acquire a write lock, followed by a fresh owner check.
create function public.sync_own_faith_badges(p_user_id uuid, p_scope text default 'all')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  owned text[];
  legacy text[];
  due text[];
  days integer;
  written bigint;
  answers bigint;
  thanks bigint;
  challenges bigint;
begin
  if uid is null or p_user_id is distinct from uid then
    raise exception 'Badge owner mismatch' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('reflection','prayer','answer','gratitude','personal','all') then
    raise exception 'Unknown badge scope' using errcode = '22023';
  end if;
  select roots_badge_private.faith_owned(p), p.streak_days, coalesce(l.badge_keys, '{}'::text[])
  into strict owned, days, legacy
  from public.profiles p
  left join roots_badge_private.legacy_faith_badges l on l.user_id = p.id
  where p.id = uid;

  if p_scope not in ('reflection','all') then days := null; end if;
  if p_scope in ('prayer','all') and not owned @> array['badge_prayer_ember','badge_peter','badge_paul','badge_prayer_warrior'] then
    select count(*) into written from (
      select 1 from public.prayer_items i where i.user_id = uid limit 50
    ) saved;
  end if;
  -- Match the app's String.trim(), including nonbreaking spaces and pasted line breaks.
  if p_scope in ('answer','all') and not owned @> array['badge_jesus_and_me','badge_joseph'] then
    select count(*) into answers from (
      select 1 from public.prayer_items i where i.user_id = uid
        and i.is_answered is true and btrim(i.testimony,U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' limit 30
    ) answered;
  end if;
  if p_scope in ('gratitude','all') and not owned @> array['badge_receive_my_love','badge_roots_together','badge_jesus_love'] then
    select count(*) into thanks from (
      select distinct g.entry_date from public.gratitude_entries g where g.user_id = uid limit 35
    ) dates_saved;
  end if;
  if p_scope in ('personal','all') and not 'badge_prayer_cheer' = any(owned) then
    select count(*) into challenges from (
      select distinct a.challenge_id from public.personal_reflection_challenge_awards a
      where a.user_id = uid limit 5
    ) personal_awards;
  end if;
  due := roots_badge_private.faith_due(owned, days, written, answers, thanks, challenges);
  if cardinality(due) > 0 then
    select roots_badge_private.faith_owned(p) into strict owned
    from public.profiles p where p.id = uid for update;
    due := roots_badge_private.faith_due(owned, days, written, answers, thanks, challenges);
    perform roots_badge_private.grant_faith(uid, due);
  end if;
  return jsonb_build_object('awarded_badges',due,'owned_badges',owned || due,'legacy_badges',legacy);
end;
$$;
revoke all on function public.sync_own_faith_badges(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.sync_own_faith_badges(uuid,text) to authenticated;

-- Preserve the old clients' success shapes during rollout, without allowing an
-- old social-action path to issue even one of the repurposed badges.
create or replace function public.award_own_group_activity_badges(p_user_id uuid, p_created_group_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if p_user_id is null or auth.uid() is distinct from p_user_id then
    raise exception 'Badge owner mismatch' using errcode = '42501';
  end if;
  return jsonb_build_object('awarded',false,'awarded_badges','[]'::jsonb,'reason','retired');
end;
$$;
comment on function public.award_own_group_activity_badges(uuid,uuid) is 'Compatibility only. Replaced by sync_own_faith_badges (199).';
revoke all on function public.award_own_group_activity_badges(uuid,uuid) from public, anon;
grant execute on function public.award_own_group_activity_badges(uuid,uuid) to authenticated;

create or replace function public.award_own_prayer_share_badges(p_user_id uuid, p_include_partner_recipients boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if p_user_id is null or auth.uid() is distinct from p_user_id then
    raise exception 'Badge owner mismatch' using errcode = '42501';
  end if;
  return jsonb_build_object('awarded',false,'awarded_badges','[]'::jsonb,'reason','retired');
end;
$$;
comment on function public.award_own_prayer_share_badges(uuid,boolean) is 'Compatibility only. Replaced by sync_own_faith_badges (199).';
revoke all on function public.award_own_prayer_share_badges(uuid,boolean) from public, anon;
grant execute on function public.award_own_prayer_share_badges(uuid,boolean) to authenticated;

create or replace function public.award_own_qt_share_badges(p_user_id uuid, p_include_partner_recipients boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if p_user_id is null or auth.uid() is distinct from p_user_id then
    raise exception 'Badge owner mismatch' using errcode = '42501';
  end if;
  return jsonb_build_object('awarded',false,'awarded_badges','[]'::jsonb,'reason','retired');
end;
$$;
comment on function public.award_own_qt_share_badges(uuid,boolean) is 'Compatibility only. Replaced by sync_own_faith_badges (199).';
revoke all on function public.award_own_qt_share_badges(uuid,boolean) from public, anon;
grant execute on function public.award_own_qt_share_badges(uuid,boolean) to authenticated;

create or replace function public.award_own_paul_badge(p_user_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if p_user_id is null or auth.uid() is distinct from p_user_id then
    raise exception 'Badge owner mismatch' using errcode = '42501';
  end if;
  return jsonb_build_object('awarded',false,'awarded_badges','[]'::jsonb,'reason','retired');
end;
$$;
comment on function public.award_own_paul_badge(uuid) is 'Compatibility only. Replaced by sync_own_faith_badges (199).';
revoke all on function public.award_own_paul_badge(uuid) from public, anon;
grant execute on function public.award_own_paul_badge(uuid) to authenticated;

create or replace function public.award_own_reward_badge(p_user_id uuid, p_badge_key text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if p_user_id is null or auth.uid() is distinct from p_user_id then
    raise exception 'Badge owner mismatch' using errcode = '42501';
  end if;
  return jsonb_build_object('awarded',false,'awarded_badges','[]'::jsonb,'reason','retired');
end;
$$;
comment on function public.award_own_reward_badge(uuid,text) is 'Compatibility only. Replaced by sync_own_faith_badges (199).';
revoke all on function public.award_own_reward_badge(uuid,text) from public, anon;
grant execute on function public.award_own_reward_badge(uuid,text) to authenticated;


-- CUTOVER. Reads stay available. Stop instead of waiting behind a long write.
-- Snapshot and silent grants are invisible outside this transaction until commit.
lock table public.profiles in share row exclusive mode;
alter table roots_badge_private.legacy_faith_badges
  add foreign key (user_id) references public.profiles(id) on delete cascade;
create temporary table roots_199_snapshot on commit drop as
with prayers as (
  select i.user_id, count(*) as written,
    count(*) filter (where i.is_answered is true and btrim(i.testimony,U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '') as answers
  from public.prayer_items i group by i.user_id
), notes as (
  select user_id, count(distinct entry_date) as thanks from public.gratitude_entries group by user_id
), personal as (
  select user_id, count(distinct challenge_id) as challenges
  from public.personal_reflection_challenge_awards group by user_id
)
select p.id, roots_badge_private.faith_owned(p) as owned,
  roots_badge_private.faith_due(roots_badge_private.faith_owned(p), p.streak_days,
    coalesce(q.written,0), coalesce(q.answers,0), coalesce(g.thanks,0), coalesce(c.challenges,0)) as due
from public.profiles p left join prayers q on q.user_id=p.id
left join notes g on g.user_id=p.id left join personal c on c.user_id=p.id;

-- Store original ownership before granting anything. Backfill and future awards
-- always use the new criteria, including for someone who also holds old badges.
insert into roots_badge_private.legacy_faith_badges(user_id,badge_keys)
select id,owned from pg_temp.roots_199_snapshot where cardinality(owned)>0;

-- Pre-create a closed receipt ONLY for each newly eligible (user,key).
-- 166 uses ON CONFLICT DO NOTHING. Never overwrite a pending/old receipt.
-- An inconsistent pre-existing receipt aborts the entire cutover.
insert into public.activity_badge_presentations(user_id,badge_key,acknowledged_at)
select s.id,k,now() from pg_temp.roots_199_snapshot s cross join lateral unnest(s.due) f(k);

do $verify$
declare r record;
begin
  for r in select id,due from pg_temp.roots_199_snapshot where cardinality(due)>0 order by id loop
    perform roots_badge_private.grant_faith(r.id,r.due);
  end loop;
  if exists (
    select 1 from pg_temp.roots_199_snapshot s left join public.profiles p on p.id=s.id
    left join roots_badge_private.legacy_faith_badges l on l.user_id=s.id
    where p.id is null or not (roots_badge_private.faith_owned(p) @> (s.owned || s.due))
       or not (roots_badge_private.faith_owned(p) <@ (s.owned || s.due))
       or coalesce(l.badge_keys,'{}'::text[]) is distinct from s.owned
  ) then raise exception '199 stopped: ownership mismatch'; end if;
  if has_function_privilege('anon','public.sync_own_faith_badges(uuid,text)','execute')
     or not has_function_privilege('authenticated','public.sync_own_faith_badges(uuid,text)','execute')
     or has_function_privilege('authenticated','roots_badge_private.grant_faith(uuid,text[])','execute')
     or not has_function_privilege('authenticated','public.read_own_legacy_faith_badges(uuid)','execute')
     or has_function_privilege('anon','public.read_own_legacy_faith_badges(uuid)','execute')
     or has_function_privilege('service_role','public.read_own_legacy_faith_badges(uuid)','execute')
     or exists (
       select 1 from (values ('anon'),('authenticated'),('service_role')) as api(role_name)
       where has_table_privilege(api.role_name,'roots_badge_private.legacy_faith_badges','select,insert,update,delete')
     )
  then raise exception '199 stopped: invalid badge permissions'; end if;
end;
$verify$;
-- Return measured totals only. Neither owner IDs nor user-entered content leave SQL.
create temporary table roots_199_summary on commit drop as
select count(*) filter (where cardinality(due)>0) as recipients,
       coalesce(sum(cardinality(due)),0) as silent_badges,
       coalesce(sum(cardinality(owned)),0) as preserved_badges,
       (select count(*) from pg_temp.roots_199_snapshot s cross join lateral unnest(s.owned) f(k)
        left join public.profiles p on p.id=s.id
        where p.id is null or not f.k = any(roots_badge_private.faith_owned(p))) as lost_badges,
       (select count(*) from pg_temp.roots_199_snapshot s cross join lateral unnest(s.due) f(k)
        left join public.activity_badge_presentations b on b.user_id=s.id and b.badge_key=f.k
        where b.acknowledged_at is null) as backfill_popups
from pg_temp.roots_199_snapshot;
do $guard$
begin
  if exists (select 1 from pg_temp.roots_199_summary where lost_badges <> 0 or backfill_popups <> 0)
  then raise exception '199 stopped: existing award lost or unexpected popup'; end if;
end;
$guard$;
notify pgrst, 'reload schema';
select * from pg_temp.roots_199_summary;
commit;
