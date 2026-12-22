import type { SupabaseClient } from "@supabase/supabase-js";
import { t, type Lang } from "@/lib/i18n";
import { normalizeRootsAvatarType, type RootsAvatarType } from "@/lib/avatar";
import { getLocalDateString } from "@/lib/date";
import type { PostReflectionHomeReturn } from "@/lib/postReflectionHome";
import {
  acknowledgeRewardPresentations, isRewardPresentationStageDay,
  readLocalPendingRewardPresentations, readPendingRewardPresentations,
  type RewardPresentationReceipt,
} from "@/lib/rewardPresentationReceipts";
import {
  acknowledgeActivityBadges, activeFaithCheck, getActivityBadgePopup, getCachedLegacyFaithBadges,
  readLegacyFaithBadges, readLocalPendingActivityBadges, readPendingActivityBadges, syncFaithBadges,
} from "@/lib/activityBadgePresentations";
import { acknowledgePendingAwardedBadge } from "@/lib/reflectionProgress";
import { getQtBadgeLabel, getQtBadgeStep, type QTRewardStep } from "@/lib/qtRewardCopy";

// Presentation is driven by actual pending receipts, never inferred from a counter.
// Only these SQL 199 awards belong to reflection. Prayer, gratitude, personal and
// seasonal campaigns keep their own priority and acknowledgement rules on Home.
const WORD_DAYS = { badge_word_fruit: 180, badge_word_peace: 365, badge_qt_bird: 730 } as const;
type WordKey = keyof typeof WORD_DAYS;
const WORD_KEYS = Object.keys(WORD_DAYS) as WordKey[];
type Receipt = RewardPresentationReceipt;
type Completion = PostReflectionHomeReturn;
type MapStep = "map_start" | "stage" | "map_complete" | "action";
export type CompletionReward = {
  id: string;
  step: Exclude<QTRewardStep, { kind: "complete" }>;
  receipts: Receipt[];
  activityKey?: WordKey;
  // Home owns this receipt until the character is actually seen.
  playback?: Receipt;
};

export function isCurrentCompletion(completion: Completion | null, owner: string | null): completion is Completion {
  return !!owner && completion?.userId === owner && !!completion.qtRecordId && completion.date === getLocalDateString();
}

/** The writer's progress gate has already succeeded. All three reads start on
 * mount. Conditional badge sync is the same owner-checked RPC used by Home. */
export async function prepareCompletionRewards(
  client: SupabaseClient, completion: Completion, isActive: () => boolean,
  onAvatar: (value: RootsAvatarType) => void,
) {
  const { userId, date } = completion;
  if (!isActive() || !isCurrentCompletion(completion, userId)) return;
  const profileCheck = async () => {
    const { data, error } = await client.from("profiles")
      .select("id,last_checkin,streak_days,avatar_type,badge_word_fruit,badge_word_peace,badge_qt_bird")
      .eq("id", userId).single();
    if (error || data?.id !== userId || !isActive()) return;
    onAvatar(normalizeRootsAvatarType(data.avatar_type));
    if (data.last_checkin !== date || date !== getLocalDateString()) return;
    if (WORD_KEYS.some(key => data.streak_days >= WORD_DAYS[key] && !data[key])) {
      // The server rechecks ownership under lock and only returns new transitions.
      // Failures retain the existing per-owner retry token; never grant locally.
      await (activeFaithCheck(userId, "reflection") ?? syncFaithBadges(client, userId, "reflection"));
    }
  };
  const activityRead = async () => {
    const keys = await readPendingActivityBadges(client, userId);
    if (isActive() && WORD_KEYS.some(key => keys.includes(key)) && !getCachedLegacyFaithBadges(userId)) {
      await readLegacyFaithBadges(client, userId);
    }
  };
  await Promise.allSettled([profileCheck(), readPendingRewardPresentations(client, userId), activityRead()]);
}

function validMapStep(item: Receipt): item is Receipt & { itemKey: MapStep } {
  const { days, itemKey } = item;
  if (days < 1 || days > 500) return false;
  const finish = days === 100 || days === 200 || days === 300 || days === 500;
  switch (itemKey) {
    case "map_complete": return finish;
    case "action": return !finish;
    case "map_start": return days === 101 || days === 201 || days === 301;
    case "stage": return !finish && isRewardPresentationStageDay(days);
    default: return false;
  }
}

/** Re-read the merged outboxes after each tap, including late arrivals and ACKs.
 * A badge recovered from two receipts has a single screen and closes both rows. */
export function readCompletionSequence(completion: Completion, lang: Lang): CompletionReward[] {
  const { userId, date } = completion;
  if (!isCurrentCompletion(completion, userId)) return [];
  const badges = new Map<string, CompletionReward>();
  const maps: CompletionReward[] = [];
  for (const receipt of readLocalPendingRewardPresentations(userId)) {
    if (receipt.userId !== userId || receipt.date > date) continue;
    const key = receipt.itemKey;
    if (validMapStep(receipt)) {
      if (receipt.date !== date) continue;
      const playback = key === "action" || key === "map_complete" && (receipt.days === 300 || receipt.days === 500);
      maps.push({
        id: key, step: { kind: receipt.itemKey, days: receipt.days }, receipts: [receipt],
        playback: playback ? receipt : undefined,
      });
      continue;
    }
    const step = getQtBadgeStep(key, lang);
    if (!step) continue;
    const existing = badges.get(key);
    if (existing) existing.receipts.push(receipt);
    else badges.set(key, { id: key, step, receipts: [receipt] });
  }
  const legacy = getCachedLegacyFaithBadges(userId);
  const pending = readLocalPendingActivityBadges(userId);
  // A pre-199 holding can have a different meaning. If unclassified, defer it
  // intact to the ordinary Home reconciler, never label or acknowledge it early.
  if (legacy) for (const key of WORD_KEYS) {
    if (!pending.includes(key)) continue;
    const popup = getActivityBadgePopup(key, lang);
    const old = legacy.includes(key);
    badges.set(key, {
      id: key, activityKey: key, receipts: [],
      step: { kind: "badge", key, ...popup,
        msg: old ? t(`legacy_${key}_msg`, lang) : popup.msg,
        label: old ? undefined : getQtBadgeLabel(WORD_DAYS[key], lang),
      },
    });
  }
  const priority = ["map_start", "stage", "map_complete", "action"];
  return [...badges.values(), ...maps.sort((a, b) => priority.indexOf(a.id) - priority.indexOf(b.id))];
}

/** User confirmation only. Existing ACK helpers persist locally before their
 * first await; leaving the screen never waits on or repeats an award. */
export function confirmCompletionReward(
  client: SupabaseClient, userId: string, item: CompletionReward,
) {
  if (item.playback) return;
  if (item.activityKey) {
    void acknowledgeActivityBadges(client, userId, [item.activityKey]).catch(() => undefined);
    return;
  }
  const owned = item.receipts.filter(r => r.userId === userId);
  void acknowledgeRewardPresentations(client, userId, owned).catch(() => undefined);
  if (item.step.kind === "badge") {
    for (const receipt of owned) acknowledgePendingAwardedBadge(userId, receipt.date, receipt.itemKey);
  }
}
