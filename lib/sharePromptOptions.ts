"use client";

import type { ShareTargetGroup, ShareTargetPartner } from "@/components/SharePromptModal";
import { isSignedOutAuthError } from "@/lib/authErrorCopy";
import { loadProfileCards } from "@/lib/profileCards";
import { createClient } from "@/lib/supabase";

type RawSharePartner = {
  id: string;
  name: string | null;
  avatar_url: string | null;
  isFavorite?: boolean | null;
};

type CachedSharePromptOptions = {
  groups: ShareTargetGroup[];
  partners: RawSharePartner[];
};

export type SharePromptOptions = {
  groups: ShareTargetGroup[];
  partners: ShareTargetPartner[];
};

const SHARE_PROMPT_BULK_SELECTION_LABELS = {
  ko: { selectAll: "전체 선택", deselectAll: "전체 선택 해제", showMore: "더보기", showLess: "접기" },
  de: { selectAll: "Alle auswählen", deselectAll: "Auswahl aufheben", showMore: "Mehr anzeigen", showLess: "Weniger anzeigen" },
  en: { selectAll: "Select all", deselectAll: "Clear selection", showMore: "Show more", showLess: "Show less" },
  fr: { selectAll: "Tout sélectionner", deselectAll: "Tout désélectionner", showMore: "Afficher plus", showLess: "Réduire" },
  es: { selectAll: "Seleccionar todo", deselectAll: "Quitar selección", showMore: "Ver más", showLess: "Ver menos" },
} as const;

export function getSharePromptBulkSelectionLabels(lang: string) {
  return SHARE_PROMPT_BULK_SELECTION_LABELS[lang as keyof typeof SHARE_PROMPT_BULK_SELECTION_LABELS]
    ?? SHARE_PROMPT_BULK_SELECTION_LABELS.ko;
}

const SHARE_PROMPT_OPTIONS_CACHE_MS = 45 * 1000;

let cachedSharePromptOptions: { userId: string; fetchedAt: number; data: CachedSharePromptOptions } | null = null;
let pendingSharePromptOptions: { userId: string; promise: Promise<CachedSharePromptOptions> } | null = null;

function uniqueStrings(values: unknown[]) {
  return Array.from(new Set(values.map(value => String(value ?? "")).filter(Boolean)));
}

function sortFavoritesFirst<T extends { isFavorite?: boolean | null }>(items: T[]) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const favoriteDiff = Number(!!b.item.isFavorite) - Number(!!a.item.isFavorite);
      return favoriteDiff !== 0 ? favoriteDiff : a.index - b.index;
    })
    .map(({ item }) => item);
}

function applyPartnerFallback(data: CachedSharePromptOptions, fallbackPartnerName: string): SharePromptOptions {
  return {
    groups: data.groups,
    partners: data.partners.map(partner => ({
      id: partner.id,
      name: partner.name?.trim() || fallbackPartnerName,
      avatar_url: partner.avatar_url,
      isFavorite: !!partner.isFavorite,
    })),
  };
}

async function fetchSharePromptOptions(userId: string, signal?: AbortSignal): Promise<CachedSharePromptOptions> {
  const supabase = createClient();

  const cancellable = <T extends { abortSignal: (signal: AbortSignal) => T }>(request: T): T => {
    if (!signal) return request;
    if (signal.aborted) throw shareOptionsAbortError(signal);
    return request.abortSignal(signal);
  };

  const [memberResult, companionResult] = await Promise.all([
    cancellable(supabase
      .from("group_members")
      .select("group_id,is_favorite")
      .eq("user_id", userId)),
    cancellable(supabase
      .from("companions")
      .select("requester_id, receiver_id")
      .eq("status", "accepted")
      .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)),
  ]);

  if (signal?.aborted) throw shareOptionsAbortError(signal);
  let memberRows: any[] = memberResult.data ?? [];
  if (memberResult.error) {
    if (/is_favorite/i.test(memberResult.error.message ?? "")) {
      console.warn("share prompt group favorite column not available. Loading groups without favorite order:", memberResult.error.message);
      const fallbackResult = await cancellable(supabase
        .from("group_members")
        .select("group_id")
        .eq("user_id", userId));
      if (fallbackResult.error) throw fallbackResult.error;
      memberRows = fallbackResult.data ?? [];
    } else {
      throw memberResult.error;
    }
  }
  if (companionResult.error) throw companionResult.error;

  const groupIds = uniqueStrings(memberRows.map((row: any) => row.group_id));
  const groupFavoriteMap: Record<string, boolean> = {};
  memberRows.forEach((row: any) => {
    const groupId = String(row.group_id ?? "");
    if (groupId) groupFavoriteMap[groupId] = !!row.is_favorite;
  });

  const partnerIds = uniqueStrings((companionResult.data ?? []).map((row: any) => (
    row.requester_id === userId ? row.receiver_id : row.requester_id
  )));

  const [groupsResult, profilesResult, partnerPreferencesResult] = await Promise.all([
    groupIds.length > 0
      ? cancellable(supabase
        .from("groups")
        .select("id, name")
        .in("id", groupIds))
      : Promise.resolve({ data: [], error: null }),
    partnerIds.length > 0
      ? loadProfileCards(supabase, partnerIds, signal ? { signal } : undefined)
        .then(data => ({ data, error: null }))
        .catch((error: any) => ({ data: [], error }))
      : Promise.resolve({ data: [], error: null }),
    partnerIds.length > 0
      ? cancellable(supabase
        .from("companion_preferences")
        .select("companion_user_id,is_favorite")
        .eq("user_id", userId)
        .in("companion_user_id", partnerIds))
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (signal?.aborted) throw shareOptionsAbortError(signal);
  if (groupsResult.error) throw groupsResult.error;
  if (profilesResult.error) throw profilesResult.error;

  const groupMap: Record<string, any> = {};
  (groupsResult.data ?? []).forEach((group: any) => { groupMap[String(group.id)] = group; });

  const profileMap: Record<string, any> = {};
  (profilesResult.data ?? []).forEach((profile: any) => { profileMap[String(profile.id)] = profile; });

  const partnerFavoriteIds = new Set<string>();
  if (partnerPreferencesResult.error) {
    console.warn("share prompt partner favorites failed to load. Loading partners without favorite order:", partnerPreferencesResult.error.message);
  } else {
    (partnerPreferencesResult.data ?? []).forEach((row: any) => {
      if (row.is_favorite && row.companion_user_id) partnerFavoriteIds.add(String(row.companion_user_id));
    });
  }

  return {
    groups: sortFavoritesFirst(groupIds
      .map(groupId => groupMap[groupId])
      .filter(Boolean)
      .map((group: any) => ({
        id: String(group.id),
        name: String(group.name ?? ""),
        isFavorite: !!groupFavoriteMap[String(group.id)],
      }))),
    partners: sortFavoritesFirst(partnerIds.map(partnerId => ({
      id: String(partnerId),
      name: profileMap[partnerId]?.name ? String(profileMap[partnerId].name) : null,
      avatar_url: profileMap[partnerId]?.avatar_url ?? null,
      isFavorite: partnerFavoriteIds.has(String(partnerId)),
    }))),
  };
}

export async function loadSharePromptOptions(
  fallbackPartnerName: string,
  options: { force?: boolean; expectedUserId?: string; signal?: AbortSignal } = {},
): Promise<SharePromptOptions> {
  const supabase = createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (options.signal?.aborted) throw shareOptionsAbortError(options.signal);
  // An existing reflection must never treat an auth failure as an empty sharing list.
  if (options.expectedUserId && (error || user?.id !== options.expectedUserId)) {
    throw error ?? new Error("Reflection viewer changed");
  }
  if (!user) return { groups: [], partners: [] };

  const now = Date.now();
  if (!options.force && cachedSharePromptOptions?.userId === user.id && now - cachedSharePromptOptions.fetchedAt < SHARE_PROMPT_OPTIONS_CACHE_MS) {
    return applyPartnerFallback(cachedSharePromptOptions.data, fallbackPartnerName);
  }

  if (!options.force && pendingSharePromptOptions?.userId === user.id) {
    const data = await pendingSharePromptOptions.promise;
    return applyPartnerFallback(data, fallbackPartnerName);
  }

  const promise = fetchSharePromptOptions(user.id);
  pendingSharePromptOptions = { userId: user.id, promise };

  try {
    const data = await promise;
    // A detail read can outlive its screen or a retry. Don't cancel a shared
    // request for other readers, but never let a late result replace their cache.
    if (!options.signal || (!options.signal.aborted && pendingSharePromptOptions?.promise === promise)) {
      cachedSharePromptOptions = { userId: user.id, fetchedAt: Date.now(), data };
    }
    return applyPartnerFallback(data, fallbackPartnerName);
  } finally {
    if (pendingSharePromptOptions?.promise === promise) {
      pendingSharePromptOptions = null;
    }
  }
}

// QT completion uses its own successful-result cache. It must not inherit an
// unresolved legacy pending request used by prayer or existing-record sharing.
let recoverableCache: { userId: string; fetchedAt: number; data: CachedSharePromptOptions } | null = null;
let recoverableGeneration = 0;

function shareOptionsAbortError(signal: AbortSignal): Error {
  if (signal.reason instanceof Error) return signal.reason;
  const error = new Error("Share options request cancelled");
  error.name = "AbortError";
  return error;
}

export class WriterShareAuthError extends Error {
  constructor(readonly reason: "signed-out" | "changed") {
    super("Could not verify the reflection owner");
  }
}

async function writerSession(signal: AbortSignal) {
  if (signal.aborted) throw shareOptionsAbortError(signal);
  const { data: { session }, error } = await createClient().auth.getSession();
  if (signal.aborted) throw shareOptionsAbortError(signal);
  if (isSignedOutAuthError(error)) throw new WriterShareAuthError("signed-out");
  if (error) throw error;
  if (!session?.access_token || !session.user?.id) throw new WriterShareAuthError("signed-out");
  return session;
}

// Same Auth endpoint as getUser(token), with the picker's abort signal.
// The shared client owns refresh. A slow /user read must not hold its lock or
// remove a newer session if a denial arrives late.
async function verifyWriter(ownerId: string, signal: AbortSignal, markDenied: () => void) {
  const session = await writerSession(signal);
  if (ownerId && session.user.id !== ownerId) throw new WriterShareAuthError("changed");

  const url = new URL("/auth/v1/user", process.env.NEXT_PUBLIC_SUPABASE_URL!);
  if (url.protocol !== "https:" && process.env.NODE_ENV === "production") throw new WriterShareAuthError("changed");
  const response = await fetch(url, {
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      Authorization: `Bearer ${session.access_token}`,
      "X-Supabase-Api-Version": "2024-01-01",
    },
    signal, cache: "no-store", credentials: "omit", redirect: "error",
  });
  if (signal.aborted) throw shareOptionsAbortError(signal);
  if (!response.ok) {
    if (response.status >= 500 || response.status === 408 || response.status === 429) {
      throw Object.assign(new Error("Share list verification unavailable"), { status: response.status });
    }
    // A gateway denial alone does not prove that the *current* session expired.
    markDenied();
    const body = await response.json().catch(() => null);
    if (!signal.aborted && isSignedOutAuthError({ code: body?.code ?? body?.error_code })) {
      const current = await writerSession(signal).catch(() => null);
      if (current?.access_token === session.access_token) throw new WriterShareAuthError("signed-out");
    }
    throw new WriterShareAuthError("changed");
  }
  const user = await response.json().catch(() => null);
  if (!user?.id || user.id !== session.user.id) throw new WriterShareAuthError("changed");
  return session.user.id;
}

/** Only the writer opts into isolated verification. Other callers keep their existing auth path. */
export function loadRecoverableSharePromptOptions(
  fallbackPartnerName: string,
  options: { signal: AbortSignal; force?: boolean; writerOwnerId?: string },
): Promise<SharePromptOptions> {
  const { signal } = options;
  const generation = ++recoverableGeneration;

  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(shareOptionsAbortError(signal)); return; }
    let denied = false;
    const abort = () => reject(denied ? new WriterShareAuthError("changed") : shareOptionsAbortError(signal));
    signal.addEventListener("abort", abort, { once: true });

    const run = async () => {
      let userId: string;
      if (options.writerOwnerId !== undefined) {
        userId = await verifyWriter(options.writerOwnerId, signal, () => { denied = true; });
      } else {
        const { data: { user }, error } = await createClient().auth.getUser();
        if (error) throw error;
        if (!user) {
          const missing = new Error("Share options require a signed-in user");
          missing.name = "AuthSessionMissingError";
          throw missing;
        }
        userId = user.id;
      }
      if (signal.aborted) throw shareOptionsAbortError(signal);

      const cached = !options.force && recoverableCache?.userId === userId
        && Date.now() - recoverableCache.fetchedAt < SHARE_PROMPT_OPTIONS_CACHE_MS
        ? recoverableCache.data : null;
      const data = cached ?? await fetchSharePromptOptions(userId, signal);
      // Also cover an account switch in another tab before its event arrives.
      if (options.writerOwnerId !== undefined && (await writerSession(signal)).user.id !== userId) {
        throw new WriterShareAuthError("changed");
      }
      if (signal.aborted) throw shareOptionsAbortError(signal);
      if (!cached && generation === recoverableGeneration) {
        recoverableCache = { userId, fetchedAt: Date.now(), data };
      }
      return applyPartnerFallback(data, fallbackPartnerName);
    };

    // Attach both handlers even after cancellation so late rejection is consumed.
    void run().then(
      data => { signal.removeEventListener("abort", abort); resolve(data); },
      error => { signal.removeEventListener("abort", abort); reject(error); },
    );
  });
}

export function clearSharePromptOptionsCache() {
  cachedSharePromptOptions = null;
  pendingSharePromptOptions = null;
  recoverableCache = null;
  recoverableGeneration += 1;
}
