import { t, type Lang, type TKey } from "@/lib/i18n";
import { recordActivityBadgeAwards } from "@/lib/activityBadgePresentations";

type SupabaseLike = any;
export type NewRewardBadgeKey =
  | "badge_jesus_love"
  | "badge_jesus_and_me"
  | "badge_receive_my_love"
  | "badge_prayer_cheer"
  | "badge_word_fruit";

export const NEW_REWARD_BADGES = [
  { key: "badge_jesus_love", img: "/Jesus_watering_plant.webp", titleKey: "badge_jesus_love_title", descKey: "badge_jesus_love_desc" },
  { key: "badge_jesus_and_me", img: "/Jesus_with_rootsman.webp", titleKey: "badge_jesus_and_me_title", descKey: "badge_jesus_and_me_desc" },
  { key: "badge_receive_my_love", img: "/rootsman_finger_heart.webp", titleKey: "badge_receive_my_love_title", descKey: "badge_receive_my_love_desc" },
  { key: "badge_prayer_cheer", img: "/rootsman_rock.webp", titleKey: "badge_prayer_cheer_title", descKey: "badge_prayer_cheer_desc" },
  { key: "badge_word_fruit", img: "/rootsman_with_plant.webp", titleKey: "badge_word_fruit_title", descKey: "badge_word_fruit_desc" },
] as const satisfies readonly { key: NewRewardBadgeKey; img: string; titleKey: TKey; descKey: TKey }[];

const NEW_REWARD_BADGE_META = {
  badge_jesus_love: {
    img: "/Jesus_watering_plant.webp",
    popupTitleKey: "badge_popup_jesus_love" as TKey,
    msgKey: "badge_jesus_love_msg" as TKey,
  },
  badge_jesus_and_me: {
    img: "/Jesus_with_rootsman.webp",
    popupTitleKey: "badge_popup_jesus_and_me" as TKey,
    msgKey: "badge_jesus_and_me_msg" as TKey,
  },
  badge_receive_my_love: {
    img: "/rootsman_finger_heart.webp",
    popupTitleKey: "badge_popup_receive_my_love" as TKey,
    msgKey: "badge_receive_my_love_msg" as TKey,
  },
  badge_prayer_cheer: {
    img: "/rootsman_rock.webp",
    popupTitleKey: "badge_popup_prayer_cheer" as TKey,
    msgKey: "badge_prayer_cheer_msg" as TKey,
  },
  badge_word_fruit: {
    img: "/rootsman_with_plant.webp",
    popupTitleKey: "badge_popup_word_fruit" as TKey,
    msgKey: "badge_word_fruit_msg" as TKey,
  },
} as const satisfies Record<NewRewardBadgeKey, { img: string; popupTitleKey: TKey; msgKey: TKey }>;

export function getRewardBadgePopup(key: NewRewardBadgeKey, lang: Lang) {
  const meta = NEW_REWARD_BADGE_META[key];
  return {
    img: meta.img,
    title: t(meta.popupTitleKey, lang),
    msg: t(meta.msgKey, lang),
  };
}

async function awardBadgeIfNeeded(
  supabase: SupabaseLike,
  userId: string,
  key: NewRewardBadgeKey
): Promise<NewRewardBadgeKey | null> {
  const { data, error } = await supabase.rpc("award_own_reward_badge", {
    p_user_id: userId,
    p_badge_key: key,
  });

  if (error) {
    console.warn("새 보상 배지를 저장하지 못했어요:", key, error.message);
    return null;
  }

  if (data?.awarded !== true) return null;
  recordActivityBadgeAwards(supabase, userId, [key]);
  return key;
}

export async function checkAndAwardQtReactionBadge(supabase: SupabaseLike, userId: string) {
  return awardBadgeIfNeeded(supabase, userId, "badge_jesus_love");
}

export async function checkAndAwardAnsweredPrayerBadge(supabase: SupabaseLike, userId: string) {
  return awardBadgeIfNeeded(supabase, userId, "badge_jesus_and_me");
}

export async function checkAndAwardCompanionBadge(supabase: SupabaseLike, userId: string) {
  return awardBadgeIfNeeded(supabase, userId, "badge_receive_my_love");
}

export async function checkAndAwardPrayTogetherBadge(supabase: SupabaseLike, userId: string) {
  return awardBadgeIfNeeded(supabase, userId, "badge_prayer_cheer");
}

export async function checkAndAwardDailyWordBadge(_supabase: SupabaseLike, _userId: string): Promise<NewRewardBadgeKey | null> {
  // Today's Word is retired. Keep its metadata for earned badges and pending
  // award presentations, but never request another award from an old caller.
  return null;
}

export async function repairNewRewardBadges(
  supabase: SupabaseLike,
  userId: string,
  profile?: { id: string } & Partial<Record<NewRewardBadgeKey, boolean | null>>,
) {
  const owned = userId && profile?.id === userId ? profile : undefined;
  const awarded = await Promise.all([
    owned?.badge_jesus_love === true ? null : checkAndAwardQtReactionBadge(supabase, userId),
    owned?.badge_jesus_and_me === true ? null : checkAndAwardAnsweredPrayerBadge(supabase, userId),
    owned?.badge_receive_my_love === true ? null : checkAndAwardCompanionBadge(supabase, userId),
    owned?.badge_prayer_cheer === true ? null : checkAndAwardPrayTogetherBadge(supabase, userId),
  ]);

  return awarded.filter(Boolean).reduce<Record<string, boolean>>((acc, key) => {
    if (key) acc[key] = true;
    return acc;
  }, {});
}
