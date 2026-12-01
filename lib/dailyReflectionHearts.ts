import { storageGetJson, storageRemove, storageSetJson } from "@/lib/clientStorage";
import { getLocalDateString } from "@/lib/date";
import { withQtDraftTimeout } from "@/lib/qtDraftSync";
import type { createClient } from "@/lib/supabase";

type Client = ReturnType<typeof createClient>;
type Completion = { userId: string; completionDate: string; utcOffsetMinutes: number };
type PendingHeart = Completion & { qtRecordId: string };

export type DailyReflectionHeartReceipt = {
  userId: string;
  completionDate: string;
  qtRecordId: string;
  balance: number;
  firstDailyHeart: boolean;
};

export const DAILY_REFLECTION_HEART_EVENT = "roots:daily-reflection-heart";
const prefix = "roots_daily_reflection_heart_pending_";
const stagedWrites = new Map<string, Completion>();
const pending = new Map<string, PendingHeart>();
const inFlight = new Map<string, Promise<void>>();
const receipts = new Map<string, DailyReflectionHeartReceipt>();

export function captureDailyReflectionHeart(userId: string, completionDate: string): Completion | null {
  const now = new Date();
  return userId && completionDate === getLocalDateString(now)
    ? { userId, completionDate, utcOffsetMinutes: now.getTimezoneOffset() }
    : null;
}

function requestKey(userId: string, qtRecordId: string) {
  return `${prefix}${userId}_${qtRecordId}`;
}

function intentKey(context: Completion) {
  return requestKey(context.userId, `intent_${context.completionDate}`);
}

function clearIntent(context: Completion) {
  const key = intentKey(context);
  stagedWrites.delete(key);
  storageRemove(key);
}

// The database can commit a new reflection even if the device never receives
// its ID. Remember only the intended local day; on return, verify the saved row.
export function beginDailyReflectionHeartWrite(userId: string, completionDate: string) {
  const context = captureDailyReflectionHeart(userId, completionDate);
  if (context) {
    const key = intentKey(context);
    stagedWrites.set(key, context);
    storageSetJson(key, context);
  }
  return context;
}

async function recoverUnconfirmedWrite(supabase: Client, context: Completion, rejectedRecordId?: string) {
  const utcStart = Date.parse(`${context.completionDate}T00:00:00Z`) + context.utcOffsetMinutes * 60_000;
  if (!Number.isFinite(utcStart)) return;
  const { data, error } = await supabase.from("qt_records").select("id")
    .eq("user_id", context.userId).eq("date", context.completionDate).eq("is_draft", false)
    .gte("completed_at", new Date(utcStart).toISOString())
    .lt("completed_at", new Date(utcStart + 86_400_000).toISOString())
    .order("completed_at").order("id").limit(1).maybeSingle();
  if (error) return;
  if (data?.id && data.id === rejectedRecordId) {
    // The original saved row itself was rejected (for example before rollout).
    clearIntent(context);
  } else if (data?.id) {
    recordDailyReflectionHeart(supabase, context, data.id);
  } else if (Date.now() > utcStart + 2 * 86_400_000) {
    // The local day has closed and the server has no completed record.
    const { data: current } = await supabase.auth.getSession();
    if (current.session?.user.id === context.userId) clearIntent(context);
  }
}

export function getDailyReflectionHeartReceipt(userId?: string | null, qtRecordId?: string | null) {
  return userId && qtRecordId ? receipts.get(requestKey(userId, qtRecordId)) ?? null : null;
}

function submit(supabase: Client, proof: PendingHeart): Promise<void> {
  const key = requestKey(proof.userId, proof.qtRecordId);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const operation = async () => {
    const { data: session } = await supabase.auth.getSession();
    if (session.session?.user.id !== proof.userId) return;
    const { data, error } = await supabase.rpc("award_daily_reflection_heart", {
      p_qt_record_id: proof.qtRecordId,
      p_completion_date: proof.completionDate,
      p_utc_offset_minutes: proof.utcOffsetMinutes,
    });
    // The RPC can finish after its timeout and even after a retry has settled.
    if (pending.get(key) !== proof) return;
    if (error || !data || data.qt_record_id !== proof.qtRecordId ||
        data.completion_date !== proof.completionDate || typeof data.eligible !== "boolean") return;
    if (data.eligible) {
      // A retry can recover a committed credit even when the first reply was lost.
      if (!(data.awarded === true || data.already_awarded === true) ||
          !Number.isInteger(data.balance) || data.balance < 0) return;
      const receipt: DailyReflectionHeartReceipt = {
        userId: proof.userId, completionDate: proof.completionDate, qtRecordId: proof.qtRecordId,
        balance: data.balance, firstDailyHeart: data.first_daily_heart === true,
      };
      clearIntent(proof);
      receipts.set(key, receipt);
      if (receipts.size > 32) receipts.delete(receipts.keys().next().value!);
      window.dispatchEvent(new CustomEvent(DAILY_REFLECTION_HEART_EVENT, { detail: receipt }));
    } else {
      // A request sent while the device switches accounts must remain retryable.
      const { data: current } = await supabase.auth.getSession();
      if (current.session?.user.id !== proof.userId) return;
      // A transport failure can commit row A before a writer fallback reports
      // row B. Only reconcile the date of an actual, locally staged write.
      const intent = stagedWrites.get(intentKey(proof)) ?? storageGetJson<Completion | null>(intentKey(proof), null);
      if (intent?.userId === proof.userId && intent.completionDate === proof.completionDate) {
        await recoverUnconfirmedWrite(supabase, intent, proof.qtRecordId);
      }
    }
    pending.delete(key);
    storageRemove(key);
  };
  const task = withQtDraftTimeout(operation(), 10_000, "daily reflection heart")
    .catch(() => { /* Keep the original date and record for the next retry. */ })
    .finally(() => { inFlight.delete(key); });
  inFlight.set(key, task);
  return task;
}

export function recordDailyReflectionHeart(supabase: Client, context: Completion | null, qtRecordId: string) {
  if (!context || !qtRecordId) return;
  const key = requestKey(context.userId, qtRecordId);
  if (receipts.has(key)) {
    clearIntent(context);
    return;
  }
  // Each confirmed record owns its own storage key, even across tabs or accounts.
  const proof = pending.get(key) ?? storageGetJson<PendingHeart | null>(key, null)
    ?? { ...context, qtRecordId };
  if (proof.qtRecordId !== qtRecordId || proof.userId !== context.userId ||
      proof.completionDate !== context.completionDate) return;
  pending.set(key, proof);
  storageSetJson(key, proof);
  void submit(supabase, proof);
}

export async function flushPendingDailyReflectionHearts(supabase: Client, userId: string) {
  if (!userId || typeof window === "undefined") return;
  const ownerPrefix = `${prefix}${userId}_`;

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key?.startsWith(ownerPrefix) || pending.has(key)) continue;
      if (key.startsWith(`${ownerPrefix}intent_`)) {
        const intent = storageGetJson<Completion | null>(key, null);
        if (intent?.userId === userId && key === intentKey(intent) && Number.isInteger(intent.utcOffsetMinutes)) stagedWrites.set(key, intent);
        continue;
      }
      const proof = storageGetJson<PendingHeart | null>(key, null);
      if (proof?.userId === userId && key === requestKey(userId, proof.qtRecordId) &&
          typeof proof.completionDate === "string" && Number.isInteger(proof.utcOffsetMinutes)) pending.set(key, proof);
    }
  } catch { /* The in-memory queue is enough when browser storage is unavailable. */ }
  for (const intent of Array.from(stagedWrites.values())) {
    if (intent.userId !== userId) continue;
    // The confirmed record path owns the fast path and any first-record lookup.
    if (Array.from(pending.values()).some(proof => proof.userId === userId && proof.completionDate === intent.completionDate)) continue;
    try {
      await withQtDraftTimeout(recoverUnconfirmedWrite(supabase, intent), 10_000, "daily heart completion lookup");
    } catch { /* Retry on the next visit or when connectivity returns. */ }
  }
  for (const proof of Array.from(pending.values())) {
    if (proof.userId === userId) await submit(supabase, proof);
  }
}
