import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocalDateString } from "@/lib/date";
import type { PostReflectionHomeReturn } from "@/lib/postReflectionHome";
import {
  JANUARY_PERSONAL_CHALLENGE as january,
  awaitPersonalChallengeCompletion,
  loadPersonalChallengeStatus,
} from "@/lib/personalReflectionChallenges";

/**
 * Display only. The existing writer owns the dated completion proof. Home owns
 * all awards. A stale card, reflection streak or an unconfirmed save is never
 * enough to show a completed challenge.
 */
export async function readQtJanuaryProgress(
  client: SupabaseClient, completion: PostReflectionHomeReturn, isActive: () => boolean,
): Promise<number | null> {
  const { userId, date, qtRecordId } = completion;
  const current = () => isActive() && date === getLocalDateString();
  if (date < january.startDate || date > january.endDate || !current()) return null;
  if (!await awaitPersonalChallengeCompletion(userId, date, qtRecordId) || !current()) return null;

  const status = await loadPersonalChallengeStatus(client, date);
  if (!current() || !status || status.challengeId !== january.id
      || status.startDate !== january.startDate || status.endDate !== january.endDate
      || status.requiredDays !== january.requiredDays || !status.todayCompleted
      || status.hasMissedDay || status.awarded || status.status === "scheduled") return null;

  // The January campaign requires one distinct local date per day from Jan 1.
  const days = Number(date.slice(-2));
  if (status.completedDays !== days || status.consecutiveDays !== days
      || status.completedDates.length !== days
      || status.completedDates.some((day, i) => day !== `2027-01-${String(i + 1).padStart(2, "0")}`)
      || status.isComplete !== (days === january.requiredDays)) return null;
  return days;
}
