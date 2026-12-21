import type { TKey } from "@/lib/i18n";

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
