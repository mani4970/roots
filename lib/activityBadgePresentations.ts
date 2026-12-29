import type { SupabaseClient } from "@supabase/supabase-js";
import { storageGet, storageSet } from "@/lib/clientStorage";
import { withQtDraftTimeout } from "@/lib/qtDraftSync";
import { isActivityBadgeKey, type ActivityBadgeKey } from "@/lib/activityBadgeMetadata";

export * from "@/lib/activityBadgeMetadata";

export const ACTIVITY_BADGE_PRESENTATIONS_EVENT = "roots:activity-badge-presentations";
export const ACTIVITY_BADGE_PRESENTATIONS_STORAGE_PREFIX = "roots_reward_presentations_activity_";
const CHECKS = ["reflection", "prayer", "answer", "gratitude", "personal"] as const;
export type ActivityBadgeAwardRetry = typeof CHECKS[number];
type Scope = ActivityBadgeAwardRetry | "all";
function isCheck(kind: unknown): kind is ActivityBadgeAwardRetry {
  return CHECKS.some(value => value === kind);
}
type LocalPresentations = {
  pending: ActivityBadgeKey[];
  cached: ActivityBadgeKey[];
  acknowledged: ActivityBadgeKey[];
  syncedAcknowledged: ActivityBadgeKey[];
  retryChecks: ActivityBadgeAwardRetry[];
  noahPrayerIds: string[];
  retryTokens: Partial<Record<ActivityBadgeAwardRetry, string>>;
};
const memoryFallback = new Map<string, string>();
const acknowledgementRequests = new Map<string, Promise<void>>();
const prayerIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
let retryAttemptSequence = 0;

function uniqueKeys(value: unknown): ActivityBadgeKey[] {
  return Array.isArray(value) ? Array.from(new Set(value.filter(isActivityBadgeKey))) : [];
}
function validOwner(userId: string): boolean { return typeof userId === "string" && userId.trim().length > 0; }
// The cutover snapshot never changes. Keep it separate from pending/ACK
// state and scoped by owner, including when multiple requests finish out of order.
const legacyRequests = new Map<string, Promise<ActivityBadgeKey[]>>();
const legacyCache = new Map<string, ActivityBadgeKey[]>();
const legacyStorageKey = (userId: string) => `roots_reward_presentations_legacy_199_${userId}`;
function legacyKeys(value: unknown): ActivityBadgeKey[] {
  if (!Array.isArray(value) || !value.every(key => isActivityBadgeKey(key) && key !== "badge_noah")) {
    throw new Error("Invalid badge history");
  }
  return uniqueKeys(value);
}
function cacheLegacy(userId: string, value: unknown): ActivityBadgeKey[] {
  const keys = legacyKeys(value);
  legacyCache.set(userId, keys);
  storageSet(legacyStorageKey(userId), JSON.stringify(keys));
  return keys;
}
export function getCachedLegacyFaithBadges(userId: string): ActivityBadgeKey[] | null {
  if (!validOwner(userId)) return null;
  const cached = legacyCache.get(userId);
  if (cached) return cached;
  try {
    const raw = storageGet(legacyStorageKey(userId));
    if (!raw) return null;
    const keys = legacyKeys(JSON.parse(raw));
    legacyCache.set(userId, keys);
    return keys;
  } catch { return null; }
}
export async function readLegacyFaithBadges(supabase: SupabaseClient, userId: string): Promise<ActivityBadgeKey[]> {
  if (!validOwner(userId)) throw new Error("Missing badge owner");
  const cached = getCachedLegacyFaithBadges(userId);
  if (cached) return cached;
  const current = legacyRequests.get(userId);
  if (current) return current;
  const request = (async () => {
    const { data, error } = await supabase.rpc("read_own_legacy_faith_badges", { p_user_id: userId });
    if (error) throw error;
    return cacheLegacy(userId, data);
  })();
  legacyRequests.set(userId, request);
  try { return await request; }
  finally { legacyRequests.delete(userId); }
}
function storageKey(userId: string): string { return `${ACTIVITY_BADGE_PRESENTATIONS_STORAGE_PREFIX}${userId}`; }
function readLocal(userId: string): LocalPresentations {
  try {
    const key = storageKey(userId);
    const raw = memoryFallback.get(key) ?? storageGet(key);
    const value = raw ? JSON.parse(raw) : null;
    return {
      pending: uniqueKeys(value?.pending), cached: uniqueKeys(value?.cached),
      acknowledged: uniqueKeys(value?.acknowledged), syncedAcknowledged: uniqueKeys(value?.syncedAcknowledged),
      retryChecks: Array.isArray(value?.retryChecks)
        ? Array.from(new Set(value.retryChecks.filter(isCheck))) : [],
      noahPrayerIds: Array.isArray(value?.noahPrayerIds)
        ? Array.from(new Set<string>(value.noahPrayerIds.filter((id: unknown) =>
          typeof id === "string" && prayerIdPattern.test(id)))) : [],
      retryTokens: Object.fromEntries(CHECKS
        .filter(kind => typeof value?.retryTokens?.[kind] === "string" && value.retryTokens[kind].length > 0)
        .map(kind => [kind, value.retryTokens[kind]])),
    };
  } catch { return { pending: [], cached: [], acknowledged: [], syncedAcknowledged: [], retryChecks: [], noahPrayerIds: [], retryTokens: {} }; }
}
function writeLocal(userId: string, value: LocalPresentations): void {
  const key = storageKey(userId);
  const raw = JSON.stringify(value);
  storageSet(key, raw);
  if (storageGet(key) === raw) memoryFallback.delete(key); else memoryFallback.set(key, raw);
}
function notify(userId: string): void {
  if (typeof window === "undefined") return;
  try { window.dispatchEvent(new CustomEvent(ACTIVITY_BADGE_PRESENTATIONS_EVENT, { detail: { userId } })); }
  catch { /* Presentation events cannot invalidate an award or acknowledgement. */ }
}

export function readLocalPendingActivityBadges(userId: string): ActivityBadgeKey[] {
  if (!validOwner(userId)) return [];
  const local = readLocal(userId);
  const seen = new Set(local.acknowledged);
  return uniqueKeys([...local.pending, ...local.cached]).filter(key => !seen.has(key));
}

/** Call only for keys explicitly reported as newly awarded by an award RPC. */
export function recordActivityBadgeAwards(
  _supabase: SupabaseClient, userId: string, keys: readonly unknown[],
): ActivityBadgeKey[] {
  if (!validOwner(userId)) return [];
  const local = readLocal(userId);
  const seen = new Set(local.acknowledged);
  const incoming = uniqueKeys(keys).filter(key => !seen.has(key));
  const pending = uniqueKeys([...local.pending, ...incoming]);
  if (pending.length !== local.pending.length) {
    // This is synchronous. Navigating away immediately cannot discard an earned popup.
    writeLocal(userId, { ...local, pending });
    notify(userId);
  }
  // No server INSERT: the profile false→true trigger owns the server receipt.
  return incoming;
}

async function synchronizeAcknowledgements(supabase: SupabaseClient, userId: string): Promise<void> {
  const existing = acknowledgementRequests.get(userId);
  if (existing) {
    await existing;
    const local = readLocal(userId);
    if (local.acknowledged.some(key => !local.syncedAcknowledged.includes(key))) {
      return synchronizeAcknowledgements(supabase, userId);
    }
    return;
  }
  const initial = readLocal(userId);
  const keys = initial.acknowledged.filter(key => !initial.syncedAcknowledged.includes(key));
  if (keys.length === 0) return;
  const request = (async () => {
    const { error } = await supabase.rpc("acknowledge_activity_badge_presentations", {
      p_user_id: userId, p_badge_keys: keys,
    });
    if (error) throw error;
    const latest = readLocal(userId);
    writeLocal(userId, { ...latest, syncedAcknowledged: uniqueKeys([...latest.syncedAcknowledged, ...keys]) });
  })();
  acknowledgementRequests.set(userId, request);
  try { await request; }
  finally { if (acknowledgementRequests.get(userId) === request) acknowledgementRequests.delete(userId); }
}

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && Number.isFinite(Date.parse(value));
}

/** Restores only presentation state; it never grants badges or changes progress. */
export async function readPendingActivityBadges(supabase: SupabaseClient, userId: string): Promise<ActivityBadgeKey[]> {
  if (!validOwner(userId)) return [];
  // A failed ACK retry must not prevent a successful read learning another device's ACK.
  try { await synchronizeAcknowledgements(supabase, userId); } catch { /* Durable outbox remains for the next read. */ }
  try {
    const { data, error } = await supabase.from("activity_badge_presentations")
      .select("user_id,badge_key,awarded_at,acknowledged_at")
      .eq("user_id", userId).order("awarded_at", { ascending: true });
    if (error) throw error;
    const rows = Array.isArray(data) ? data.filter(row => row?.user_id === userId && isActivityBadgeKey(row?.badge_key)
      && isTimestamp(row?.awarded_at) && (row?.acknowledged_at === null || isTimestamp(row?.acknowledged_at))) : [];
    const local = readLocal(userId);
    const serverAcknowledged = uniqueKeys(rows.filter(row => row.acknowledged_at !== null).map(row => row.badge_key));
    const acknowledged = uniqueKeys([...local.acknowledged, ...serverAcknowledged]);
    const seen = new Set(acknowledged);
    const next = {
      ...local,
      pending: local.pending.filter(key => !seen.has(key)),
      cached: uniqueKeys(rows.filter(row => row.acknowledged_at === null).map(row => row.badge_key)).filter(key => !seen.has(key)),
      acknowledged,
      syncedAcknowledged: uniqueKeys([...local.syncedAcknowledged, ...serverAcknowledged]),
    };
    writeLocal(userId, next);
    if (JSON.stringify(next) !== JSON.stringify(local)) notify(userId);
  } catch { /* SQL not installed/network unavailable: retain the local pending queue and ACKs. */ }
  return readLocalPendingActivityBadges(userId);
}

/** Explicit user dismissal only. Rendering, reset and unmount must never call this. */
export async function acknowledgeActivityBadges(
  supabase: SupabaseClient, userId: string, keys: readonly unknown[],
): Promise<void> {
  if (!validOwner(userId)) return;
  const valid = uniqueKeys(keys);
  if (valid.length === 0) return;
  const local = readLocal(userId);
  const acknowledged = uniqueKeys([...local.acknowledged, ...valid]);
  const seen = new Set(acknowledged);
  // Everything before the first await, including the tombstone, is durable locally.
  writeLocal(userId, { ...local, pending: local.pending.filter(key => !seen.has(key)),
    cached: local.cached.filter(key => !seen.has(key)), acknowledged });
  notify(userId);
  try { await synchronizeAcknowledgements(supabase, userId); }
  catch { /* Keep the ACK outbox; a later restore/reconnect retries it. */ }
}

type FaithReply = Awaited<ReturnType<typeof checkFaithBadges>>;
const activeChecks = new Map<string, { started: number; promise: Promise<FaithReply> }>();
// A navigation or foreground event is not a new saved activity. Only the
// recovery path joins a recent check; separate real saves always run.
export function activeFaithCheck(userId: string, scope: ActivityBadgeAwardRetry) {
  const request = activeChecks.get(`${userId}:${scope}`);
  return request && Date.now() - request.started < 8_000 ? request.promise : null;
}
export function readActivityBadgeAwardRetries(userId: string, skipActive = false): (ActivityBadgeAwardRetry | "noah")[] {
  if (!validOwner(userId)) return [];
  const { retryChecks, noahPrayerIds } = readLocal(userId);
  const pending = skipActive ? retryChecks.filter(scope => !activeFaithCheck(userId, scope)) : retryChecks;
  // Home joins any in-flight Noah request before reading the server receipts.
  return noahPrayerIds.length ? [...pending, "noah"] : pending;
}

// SQL 90 needs the exact committed prayer. The general "answer" sync excludes Noah.
// Store only the ID, never the testimony, before awaiting notification delivery.
export function queueNoahBadgeCheck(userId: string, prayerId: string): void {
  if (!validOwner(userId) || !prayerIdPattern.test(prayerId)) return;
  const local = readLocal(userId);
  if (!local.noahPrayerIds.includes(prayerId)) {
    writeLocal(userId, { ...local, noahPrayerIds: [...local.noahPrayerIds, prayerId] });
  }
}

const noahRequests = new Map<string, Promise<ActivityBadgeKey[]>>();
export async function checkNoahBadge(supabase: SupabaseClient, userId: string, prayerId: string): Promise<ActivityBadgeKey[]> {
  const key = `${userId}:${prayerId}`;
  const running = noahRequests.get(key);
  if (running) return running;
  if (!validOwner(userId) || !readLocal(userId).noahPrayerIds.includes(prayerId)) return [];
  const request = (async () => {
    const { data, error } = await withQtDraftTimeout(supabase.rpc("award_own_noah_badge", {
      p_user_id: userId, p_prayer_item_id: prayerId,
    }), 5_000, "Noah badge");
    if (error) throw error;
    const granted = data?.awarded === true && data.reason === "awarded";
    const settled = data?.awarded === false && (data.reason === "already_awarded" || data.reason === "not_eligible");
    if (data?.badge_key !== "badge_noah" || (!granted && !settled)) throw new Error("Invalid Noah badge response");
    // A lost reply can lead to already_awarded. Only an unacknowledged
    // server receipt may restore that popup, never the ownership flag itself.
    const awarded = granted ? recordActivityBadgeAwards(supabase, userId, ["badge_noah"]) : [];
    const latest = readLocal(userId);
    // Ownership settles every queued check for this one-time badge. An
    // ineligible (e.g. deleted) prayer says nothing about another prayer.
    const noahPrayerIds = data.reason === "not_eligible"
      ? latest.noahPrayerIds.filter(id => id !== prayerId) : [];
    writeLocal(userId, { ...latest, noahPrayerIds });
    return awarded;
  })();
  noahRequests.set(key, request);
  try { return await request; }
  finally { noahRequests.delete(key); }
}

async function retryNoahChecks(supabase: SupabaseClient, userId: string) {
  const awarded: ActivityBadgeKey[] = [];
  for (const id of readLocal(userId).noahPrayerIds) {
    try { awarded.push(...await checkNoahBadge(supabase, userId, id)); }
    catch { break; } // Leave unresolved IDs for the next Home refresh.
  }
  return { awarded };
}
function markRetry(userId: string, kind: ActivityBadgeAwardRetry, token: string, pending: boolean): void {
  const local = readLocal(userId);
  // A delayed earlier success must not clear a newer failed badge check.
  if (!pending && local.retryTokens[kind] !== token) return;
  const retryChecks = local.retryChecks.filter(item => item !== kind);
  const retryTokens = { ...local.retryTokens };
  if (pending) { retryChecks.push(kind); retryTokens[kind] = token; }
  else delete retryTokens[kind];
  writeLocal(userId, { ...local, retryChecks, retryTokens });
}
// Counts are verified by the server, including for private entries. Only the
// transition returned in awarded_badges may enqueue a popup. owned_badges
// also contains old awards and the silent, one-time backfill from SQL 199.
export async function syncFaithBadges(supabase: SupabaseClient, userId: string, scope: Scope) {
  if (!validOwner(userId)) throw new Error("Missing badge owner");
  const promise = checkFaithBadges(supabase, userId, scope);
  if (scope === "all") return promise;
  const id = `${userId}:${scope}`;
  activeChecks.set(id, { started: Date.now(), promise });
  try { return await promise; }
  finally { if (activeChecks.get(id)?.promise === promise) activeChecks.delete(id); }
}
async function checkFaithBadges(supabase: SupabaseClient, userId: string, scope: Scope) {
  const token = `${++retryAttemptSequence}:${Math.random().toString(36).slice(2)}`;
  if (scope !== "all") markRetry(userId, scope, token, true);
  const { data, error } = await supabase.rpc("sync_own_faith_badges", { p_user_id: userId, p_scope: scope });
  if (error) throw error;
  if (!data || !Array.isArray(data.awarded_badges) || !Array.isArray(data.owned_badges)) {
    throw new Error("Invalid faith badge response");
  }
  // The same server reply classifies all prior holdings. Persist before
  // enqueueing so a new popup never requires a second round-trip.
  if (Array.isArray(data.legacy_badges)) cacheLegacy(userId, data.legacy_badges);
  const owned = uniqueKeys(data.owned_badges).filter(key => key !== "badge_noah");
  const newlyAwarded = uniqueKeys(data.awarded_badges).filter(key => owned.some(k => k === key));
  const awarded = newlyAwarded.length ? recordActivityBadgeAwards(supabase, userId, newlyAwarded) : [];
  if (scope !== "all") markRetry(userId, scope, token, false);
  return { owned, awarded };
}

export async function retryPendingActivityBadgeAwards(supabase: SupabaseClient, userId: string): Promise<ActivityBadgeKey[]> {
  const results = await Promise.allSettled(readActivityBadgeAwardRetries(userId, true).map(kind =>
    kind === "noah" ? retryNoahChecks(supabase, userId) : syncFaithBadges(supabase, userId, kind)));
  return uniqueKeys(results.flatMap(result => result.status === "fulfilled" ? result.value.awarded : []));
}
