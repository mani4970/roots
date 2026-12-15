import { isSelectableBibleTranslationId } from "@/lib/bibleData";
import { createClient } from "@/lib/supabase";

export type YearVerseClaim = {
  /** Permanent, one-based ID in the 2027 deck. */
  cardId: number;
  translationId: number;
  /** Local date of the original claim, even when opened in another time zone. */
  claimedOn: string;
};

export function isYearVerseOpen(localDate: string): boolean {
  return localDate === "2027-01-01" || localDate === "2027-01-02" || localDate === "2027-01-03";
}

function parseRow(value: unknown): YearVerseClaim {
  const row = value as Record<string, unknown> | null;
  if (!row || typeof row !== "object" || typeof row.card_id !== "number" || !Number.isInteger(row.card_id)
    || row.card_id < 1 || row.card_id > 50
    || typeof row.translation_id !== "number" || !isSelectableBibleTranslationId(row.translation_id)
    || typeof row.claimed_on !== "string" || !/^\d{4}-01-0[123]$/.test(row.claimed_on)
    || row.claimed_on < "2027-01-01") {
    throw new Error("Invalid year verse claim");
  }
  return { cardId: row.card_id, translationId: row.translation_id, claimedOn: row.claimed_on };
}

function parseClaim(response: unknown): YearVerseClaim | null {
  // Only an explicit { claim: null } means this account has not drawn a card.
  if (!response || typeof response !== "object" || !("claim" in response)) {
    throw new Error("Missing year verse response");
  }
  if (response.claim === null) return null;
  const claim = parseRow(response.claim);
  if (!isYearVerseOpen(claim.claimedOn)) throw new Error("Unexpected year for 2027 draw");
  return claim;
}

async function yearVerseRpc(
  name: "get_year_verse_2027" | "claim_year_verse_2027" | "list_year_verse_cards",
  params: Record<string, string | number>,
  signal?: AbortSignal,
): Promise<unknown> {
  if (!params.p_expected_user_id) throw new Error("Missing year verse account");
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, 7_000);
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    // Bound the auth wait as well as fetch. A timed-out claim is safe to retry.
    const interrupted = new Promise<never>((_, reject) => {
      controller.signal.onabort = () => reject(signal?.aborted
        ? new DOMException("Aborted", "AbortError")
        : new Error("Year verse request timed out"));
    });
    const request = createClient().rpc(name, params).abortSignal(controller.signal);
    const { data, error } = await Promise.race([request, interrupted]);
    if (error) throw error;
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    controller.signal.onabort = null;
  }
}

export async function loadYearVerse(userId: string, signal?: AbortSignal): Promise<YearVerseClaim | null> {
  return parseClaim(await yearVerseRpc("get_year_verse_2027", { p_expected_user_id: userId }, signal));
}

export async function loadYearVerseArchive(userId: string, signal?: AbortSignal): Promise<YearVerseClaim[]> {
  const data = await yearVerseRpc("list_year_verse_cards", { p_expected_user_id: userId }, signal);
  if (!data || typeof data !== "object" || !("claims" in data) || !Array.isArray(data.claims)) {
    throw new Error("Missing year verse archive");
  }
  const claims = data.claims.map(parseRow);
  // The original local date identifies the event even after a time zone change.
  if (new Set(claims.map(claim => claim.claimedOn.slice(0, 4))).size !== claims.length) {
    throw new Error("Duplicate year in verse archive");
  }
  return claims.sort((a, b) => b.claimedOn.localeCompare(a.claimedOn));
}

export async function claimYearVerse(
  userId: string,
  translationId: number,
  signal?: AbortSignal,
): Promise<YearVerseClaim> {
  if (!Number.isInteger(translationId) || !isSelectableBibleTranslationId(translationId)) {
    throw new Error("Invalid year verse translation");
  }
  const claim = parseClaim(await yearVerseRpc("claim_year_verse_2027", {
    p_expected_user_id: userId,
    p_translation_id: translationId,
    p_utc_offset_minutes: new Date().getTimezoneOffset(),
  }, signal));
  if (!claim) throw new Error("Missing year verse claim");
  return claim;
}
