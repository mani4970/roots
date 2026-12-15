-- Roots 2027 올해의 말씀 카드
-- 앱 배포 전에 이 파일 전체를 한 번 실행합니다. 다시 실행해도 받은 카드는 유지됩니다.
-- 기기 현지 날짜로 2027년 1월 1~3일에만 처음 받을 수 있고, 이후에도 본인 카드는 조회됩니다.
-- 2027년의 카드 번호 1~50은 고정입니다. 앱에서 번호에 대응하는 구절을 변경하지 마세요.
-- 본문이나 이미지는 저장하지 않고 카드 번호, 수령 당시 역본, 현지 수령일만 보관합니다.

begin;
set local lock_timeout = '2s';
set local statement_timeout = '15s';

create schema if not exists roots_year_verse_private;
revoke all on schema roots_year_verse_private from public, anon, authenticated, service_role;
grant usage on schema roots_year_verse_private to authenticated;

create table if not exists roots_year_verse_private.claims (
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_year integer not null,
  card_id integer not null check (card_id between 1 and 50),
  -- lib/bibleData.ts의 TRANSLATIONS에 있는 14개 역본만 허용합니다.
  translation_id integer not null check (translation_id in (92, 84, 98, 89, 88, 80, 100, 62, 97, 29, 27, 21, 26, 101)),
  claimed_on date not null,
  primary key (user_id, event_year)
);
alter table roots_year_verse_private.claims enable row level security;
revoke all on roots_year_verse_private.claims from public, anon, authenticated, service_role;

-- 기존 192번을 실행한 경우에도 수령 기록은 그대로 두고 연도별로 한 장씩 보관합니다.
-- 보관함은 여러 연도를 지원합니다. 실제 수령은 아래 2027년 전용 함수에서만 허용합니다.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'roots_year_verse_private.claims'::regclass
      and conname = 'claims_year_window'
  ) then
    alter table roots_year_verse_private.claims
      drop constraint if exists claims_event_year_check,
      drop constraint if exists claims_claimed_on_check,
      add constraint claims_year_window check (
        event_year between 2027 and 9999
        and claimed_on between make_date(event_year, 1, 1) and make_date(event_year, 1, 3)
      );
  end if;
end;
$$;

-- 로그인 계정이 요청을 시작한 계정과 다르면 조회와 수령을 모두 중단합니다.
create or replace function roots_year_verse_private.get_year_verse_2027(p_expected_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
begin
  if v_owner is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if v_owner is distinct from p_expected_user_id then raise exception 'owner_changed' using errcode = '42501'; end if;

  return (
    select jsonb_build_object('card_id', c.card_id, 'translation_id', c.translation_id, 'claimed_on', c.claimed_on)
    from roots_year_verse_private.claims c where c.user_id = v_owner and c.event_year = 2027
  );
end;
$$;

-- 본문과 이미지는 보관하지 않고 소유자의 카드 정보만 최신 연도부터 반환합니다.
create or replace function roots_year_verse_private.list_year_verse_cards(p_expected_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
begin
  if v_owner is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if v_owner is distinct from p_expected_user_id then raise exception 'owner_changed' using errcode = '42501'; end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'card_id', c.card_id, 'translation_id', c.translation_id, 'claimed_on', c.claimed_on
    ) order by c.event_year desc), '[]'::jsonb)
    from roots_year_verse_private.claims c where c.user_id = v_owner
  );
end;
$$;

create or replace function roots_year_verse_private.claim_year_verse_2027(
  p_expected_user_id uuid, p_translation_id integer, p_utc_offset_minutes integer
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_card jsonb;
  v_today date;
begin
  -- 먼저 본인을 확인합니다. 이미 받았다면 날짜나 역본 설정이 달라져도 원래 결과를 반환합니다.
  v_card := roots_year_verse_private.get_year_verse_2027(p_expected_user_id);
  if v_card is not null then return v_card; end if;
  if p_utc_offset_minutes is null or p_utc_offset_minutes not between -840 and 840 then
    raise exception 'invalid_utc_offset' using errcode = '22023';
  end if;

  -- JS getTimezoneOffset()은 현지 시각에서 UTC로 갈 때 더하는 분 수입니다.
  v_today := ((statement_timestamp() at time zone 'UTC') - make_interval(mins => p_utc_offset_minutes))::date;
  if v_today < date '2027-01-01' or v_today >= date '2027-01-04' then
    raise exception 'outside_event' using errcode = '22023';
  end if;

  -- 두 기기에서 동시에 요청해도 먼저 저장한 한 장이 최종 결과입니다.
  insert into roots_year_verse_private.claims (user_id, event_year, card_id, translation_id, claimed_on)
    values (auth.uid(), 2027, 1 + floor(random() * 50)::integer, p_translation_id, v_today)
    on conflict (user_id, event_year) do nothing;
  return roots_year_verse_private.get_year_verse_2027(p_expected_user_id);
end;
$$;

-- 미수령은 { "claim": null }로 명시해 응답 누락이나 네트워크 오류와 구별합니다.
create or replace function public.get_year_verse_2027(p_expected_user_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('claim', roots_year_verse_private.get_year_verse_2027(p_expected_user_id));
$$;

create or replace function public.list_year_verse_cards(p_expected_user_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('claims', roots_year_verse_private.list_year_verse_cards(p_expected_user_id));
$$;

create or replace function public.claim_year_verse_2027(
  p_expected_user_id uuid, p_translation_id integer, p_utc_offset_minutes integer
) returns jsonb language sql volatile security invoker set search_path = '' as $$
  select jsonb_build_object('claim', roots_year_verse_private.claim_year_verse_2027(
    p_expected_user_id, p_translation_id, p_utc_offset_minutes
  ));
$$;

revoke all on function roots_year_verse_private.get_year_verse_2027(uuid),
  roots_year_verse_private.list_year_verse_cards(uuid), public.list_year_verse_cards(uuid),
  roots_year_verse_private.claim_year_verse_2027(uuid, integer, integer),
  public.get_year_verse_2027(uuid), public.claim_year_verse_2027(uuid, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function roots_year_verse_private.get_year_verse_2027(uuid),
  roots_year_verse_private.list_year_verse_cards(uuid), public.list_year_verse_cards(uuid),
  roots_year_verse_private.claim_year_verse_2027(uuid, integer, integer),
  public.get_year_verse_2027(uuid), public.claim_year_verse_2027(uuid, integer, integer)
  to authenticated;

notify pgrst, 'reload schema';
commit;
