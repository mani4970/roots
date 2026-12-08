import type { Lang } from "@/lib/i18n";
import type { createClient } from "@/lib/supabase";
import { storageGet, storageRemove, storageSet } from "@/lib/clientStorage";
import { withQtDraftTimeout } from "@/lib/qtDraftSync";
import { getUserCampaignLocalStorageKey, loadUserCampaignSeen, markUserCampaignSeen } from "@/lib/userCampaignImpressions";

export const MAINTENANCE_ANNOUNCEMENT_KEY = "maintenance_20261209_0900_utc";
export const MAINTENANCE_NOTICE_START_AT = "2026-12-08T00:00:00Z";
// December 9, 10:00–11:00 in Europe/Berlin. Store one instant, not country-specific hours.
export const MAINTENANCE_START_AT = "2026-12-09T09:00:00Z";
export const MAINTENANCE_END_AT = "2026-12-09T10:00:00Z";

const NOTICE_START_MS = Date.parse(MAINTENANCE_NOTICE_START_AT);
const NOTICE_END_MS = Date.parse(MAINTENANCE_END_AT);
const RECEIPT_TIMEOUT_MS = 6_000;
type Client = ReturnType<typeof createClient>;

const COPY: Record<Lang, { title: string; body: string; confirm: string; close: string }> = {
  ko: { title: "서비스 점검 안내", body: "점검 중 앱 사용이 중단됩니다.", confirm: "확인", close: "닫기" },
  en: { title: "Service maintenance", body: "The app will be unavailable during maintenance.", confirm: "OK", close: "Close" },
  de: { title: "Wartungsankündigung", body: "Während der Wartung ist die App nicht verfügbar.", confirm: "OK", close: "Schließen" },
  fr: { title: "Maintenance du service", body: "L’application sera indisponible pendant la maintenance.", confirm: "OK", close: "Fermer" },
  es: { title: "Mantenimiento del servicio", body: "La aplicación no estará disponible durante el mantenimiento.", confirm: "Aceptar", close: "Cerrar" },
};
const LOCALES: Record<Lang, string> = { ko: "ko-KR", en: "en-US", de: "de-DE", fr: "fr-FR", es: "es-ES" };

export function isMaintenanceAnnouncementActive(now = Date.now()): boolean {
  return Number.isFinite(now) && now >= NOTICE_START_MS && now < NOTICE_END_MS;
}

export function getMaintenanceAnnouncementContent(lang: Lang, timeZone?: string) {
  const locale = LOCALES[lang];
  // Omitting timeZone deliberately uses the device's own setting, independently of app language.
  const dateFormatter = new Intl.DateTimeFormat(locale, { year: "numeric", month: "long", day: "numeric", timeZone });
  const timeFormatter = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  const start = new Date(MAINTENANCE_START_AT);
  const end = new Date(MAINTENANCE_END_AT);
  const startDate = dateFormatter.format(start);
  const endDate = dateFormatter.format(end);
  return {
    ...COPY[lang],
    date: startDate === endDate ? startDate : `${startDate} – ${endDate}`,
    time: `${timeFormatter.format(start)}-${timeFormatter.format(end)}`,
  };
}

// true means an acknowledgement still needs server confirmation; false is a confirmed receipt.
// Both suppress the popup when device storage is unavailable.
const localReceipts = new Map<string, boolean>();
const pendingWrites = new Map<string, Promise<void>>();

function receiptKeys(userId: string) {
  const seen = getUserCampaignLocalStorageKey(MAINTENANCE_ANNOUNCEMENT_KEY, userId);
  return { seen, pending: `${seen}_pending` };
}

export function hasMaintenanceAnnouncementReceipt(userId: string): boolean {
  const key = receiptKeys(userId);
  return localReceipts.has(userId) || !!storageGet(key.seen) || !!storageGet(key.pending);
}

export async function retryMaintenanceAnnouncementAcknowledgement(supabase: Client, userId: string): Promise<void> {
  if (!userId) return;
  const key = receiptKeys(userId);
  if (!localReceipts.get(userId) && !storageGet(key.pending)) return;
  const existing = pendingWrites.get(userId);
  if (existing) return existing;
  const request = (async () => {
    try {
      await withQtDraftTimeout(markUserCampaignSeen(supabase, userId, MAINTENANCE_ANNOUNCEMENT_KEY), RECEIPT_TIMEOUT_MS, "maintenance announcement confirmation");
      localReceipts.set(userId, false);
      storageRemove(key.pending);
    } catch { /* Keep the receipt and retry on the next visit, reconnect or native resume. */ }
  })();
  pendingWrites.set(userId, request);
  try { await request; }
  finally { if (pendingWrites.get(userId) === request) pendingWrites.delete(userId); }
}

/** Displaying or reading this optional notice never acknowledges it. */
export async function readMaintenanceAnnouncementSeen(supabase: Client, userId: string): Promise<boolean | null> {
  if (!userId) return null;
  if (hasMaintenanceAnnouncementReceipt(userId)) {
    void retryMaintenanceAnnouncementAcknowledgement(supabase, userId);
    return true;
  }
  let seen: boolean | null = null;
  try {
    seen = await withQtDraftTimeout(loadUserCampaignSeen(supabase, userId, MAINTENANCE_ANNOUNCEMENT_KEY), RECEIPT_TIMEOUT_MS, "maintenance announcement state");
  } catch { /* A notice lookup cannot hold Home or any reward open. */ }
  // Confirm/Close may have happened while the earlier request was in flight.
  if (hasMaintenanceAnnouncementReceipt(userId)) return true;
  if (seen === true) {
    const key = receiptKeys(userId);
    localReceipts.set(userId, false);
    storageSet(key.seen, "true");
    storageRemove(key.pending);
  }
  return seen;
}

/** Call only for Confirm or an explicit dismissal. Suppression is synchronous. */
export function acknowledgeMaintenanceAnnouncement(supabase: Client, userId: string): Promise<void> {
  if (!userId) return Promise.resolve();
  const key = receiptKeys(userId);
  localReceipts.set(userId, true);
  storageSet(key.seen, "true");
  storageSet(key.pending, "true");
  return retryMaintenanceAnnouncementAcknowledgement(supabase, userId);
}
