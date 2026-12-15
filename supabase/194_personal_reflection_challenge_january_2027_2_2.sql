-- Roots 194 | 말씀으로 여는 새해
-- 앱 패치 배포 후 Supabase SQL Editor에서 이 파일 전체를 실행하세요.
-- 172번과 180번에서 준비한 개인 챌린지 기능에 일정 한 건만 추가합니다.
-- 기존 묵상, 말씀동행, 배지, 하트, 권한, 함수는 변경하지 않습니다.

begin;
set local search_path = pg_catalog, public, pg_temp;
set local lock_timeout = '1s';
set local statement_timeout = '5s';

do $january$
declare
  campaign_id constant text := 'january-2027-new-year';
  announcement constant date := date '2026-12-28';
  first_day constant date := date '2027-01-01';
  last_day constant date := date '2027-01-10';
  campaign_title constant text := '말씀으로 여는 새해';
  badge_title constant text := '새해 첫 결단';
  image_path constant text := '/images/personal-challenges/roots_challenge_badge_2027_01.webp';
begin
  -- The installed 180 functions must both defer awards until after the last day.
  if to_regprocedure('public.record_personal_challenge_completion(date,uuid,integer,uuid)') is null
    or to_regprocedure('public.sync_personal_challenge(date,uuid)') is null
    or not exists (
      select 1 from pg_proc where oid = to_regprocedure('public.claim_personal_challenge_rewards(date)')
        and position('c.end_date < p_today' in prosrc) > 0
    ) or not exists (
      select 1 from pg_proc where oid = to_regprocedure('public.get_personal_challenge_status(date)')
        and position('p_today > v_campaign.end_date' in prosrc) > 0
    )
  then
    raise exception '194: 개인 챌린지와 다음 날 보상 설정(172, 180)을 확인해 주세요.';
  end if;

  -- Home shows only one personal campaign, including its announcement window.
  if exists (
    select 1 from public.personal_reflection_challenges c
    where c.enabled and c.id <> campaign_id
      and c.announcement_date <= last_day and c.end_date >= announcement
  ) then
    raise exception '194: 공지 또는 진행 기간이 다른 개인 챌린지와 겹칩니다.';
  end if;

  insert into public.personal_reflection_challenges (
    id, title, announcement_date, start_date, end_date, required_days,
    reward_hearts, badge_name, badge_image_path, enabled
  ) values (
    campaign_id, campaign_title, announcement, first_day, last_day, 10,
    30, badge_title, image_path, true
  ) on conflict (id) do nothing;

  if not exists (
    select 1 from public.personal_reflection_challenges c
    where c.id = campaign_id and c.enabled and c.title = campaign_title
      and c.announcement_date = announcement and c.start_date = first_day and c.end_date = last_day
      and c.required_days = 10 and c.reward_hearts = 30
      and c.badge_name = badge_title and c.badge_image_path = image_path
  ) then
    raise exception '194: 같은 ID에 다른 설정이 있어 기존 값을 유지합니다.';
  end if;
end;
$january$;
commit;

-- 실행 결과 한 행에서 일정, 보상, 배지 이름을 확인하세요.
select title, announcement_date, start_date, end_date, required_days,
       end_date + 1 as reward_from, badge_name, reward_hearts, enabled
from public.personal_reflection_challenges
where id = 'january-2027-new-year';
