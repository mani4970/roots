import { storageGet, storageRemove, storageSet } from "@/lib/clientStorage";
import { SUPPORTED_LANGS, type Lang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase";
import { getUserCampaignLocalStorageKey } from "@/lib/userCampaignImpressions";

type Message = { title: string; body: string };
export type PersonalNotice = Message & {
  id: string;
  kind: "notice" | "warning";
  warningLevel: 1 | 2 | 3 | null;
};
type Receipt = "shown" | "confirmed";
type Status = Receipt | "unavailable" | "not_shown";
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && !!value && !Array.isArray(value);
}

// The server checks auth.uid(). Reject mismatched or malformed results on the
// client too, including a response that belonged to a previous Home account.
export function readPersonalNotice(value: unknown, owner: string, lang: Lang): PersonalNotice | null {
  if (!isObject(value) || !uuid.test(owner) || value.user_id !== owner
    || typeof value.id !== "string" || !uuid.test(value.id) || !isObject(value.translations)) return null;
  const { id, kind, translations, warning_level: warningLevel } = value;
  if (kind !== "notice" && kind !== "warning") return null;
  if (warningLevel !== 1 && warningLevel !== 2 && warningLevel !== 3 && warningLevel !== null) return null;
  if ((kind === "warning") !== (warningLevel !== null)) return null;
  for (const locale of [lang, "ko", ...SUPPORTED_LANGS]) {
    const copy = translations[locale];
    if (!isObject(copy) || typeof copy.title !== "string" || !copy.title.trim()
      || typeof copy.body !== "string" || !copy.body.trim()) continue;
    return { id, kind, warningLevel, title: copy.title.trim(), body: copy.body.trim() };
  }
  return null;
}

async function request(name: "get_my_personal_notice" | "record_my_personal_notice",
  owner: string, args: Record<string, string> = {}): Promise<unknown> {
  const controller = new AbortController();
  let timer: number | undefined;
  try {
    const deadline = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => {
        controller.abort();
        reject(new Error("Notice timed out"));
      }, 7000);
    });
    const client = createClient();
    const query = client.rpc(name, { p_expected_user_id: owner, ...args }).abortSignal(controller.signal);
    const { data, error } = await Promise.race([query, deadline]);
    if (error) throw new Error("Notice request failed");
    if (isObject(data) && data.status === "unavailable") {
      // A session change can also return unavailable. Keep this owner's
      // pending receipt until we can distinguish that from a cancellation.
      const session = await Promise.race([client.auth.getSession(), deadline]);
      if (session.data.session?.user.id !== owner) throw new Error("Notice session changed");
    }
    return data;
  } finally { window.clearTimeout(timer); }
}

export async function fetchPersonalNotice(owner: string, lang: Lang) {
  return readPersonalNotice(await request("get_my_personal_notice", owner), owner, lang);
}

// Only the head of the account's FIFO can be open. Keep the two event IDs
// separately, never message text, until the corresponding write succeeds.
function key(owner: string, event: Receipt) {
  return getUserCampaignLocalStorageKey("personal_notice_v1_" + event, owner);
}
const pending = new Map<string, string>();
const sending = new Map<string, Promise<Status>>();
function queued(owner: string, event: Receipt) {
  const k = key(owner, event);
  const id = pending.get(k) ?? storageGet(k);
  return id && uuid.test(id) ? id : null;
}

async function write(owner: string, id: string, event: Receipt): Promise<Status> {
  const k = key(owner, event);
  const token = k + ":" + id;
  const current = sending.get(token);
  if (current) return current;
  const task = (async () => {
    const result = await request("record_my_personal_notice", owner, { p_notice_id: id, p_event: event });
    const status = isObject(result) ? result.status : null;
    if (status !== "shown" && status !== "confirmed" && status !== "unavailable" && status !== "not_shown") {
      throw new Error("Unexpected notice receipt");
    }
    if (status === "confirmed" || status === "unavailable" || (event === "shown" && status === "shown")) {
      if (pending.get(k) === id) pending.delete(k);
      if (storageGet(k) === id) storageRemove(k);
    }
    return status;
  })();
  sending.set(token, task);
  try { return await task; } finally { sending.delete(token); }
}

export function recordNoticeShown(owner: string, id: string) {
  const k = key(owner, "shown");
  pending.set(k, id);
  storageSet(k, id);
  return write(owner, id, "shown");
}

async function finishConfirmation(owner: string, id: string) {
  // A fast click can race the first presentation or an interrupted write.
  if (queued(owner, "shown") === id) await write(owner, id, "shown");
  let status = await write(owner, id, "confirmed");
  if (status === "not_shown") {
    await recordNoticeShown(owner, id);
    status = await write(owner, id, "confirmed");
  }
  if (status !== "confirmed" && status !== "unavailable") throw new Error("Confirmation pending");
}

// Only an explicit, visible button press creates a confirmation to retry.
export function recordNoticeClick(owner: string, id: string) {
  const k = key(owner, "confirmed");
  pending.set(k, id);
  storageSet(k, id);
  return finishConfirmation(owner, id);
}

export async function flushNoticeReceipts(owner: string) {
  const shown = queued(owner, "shown");
  if (shown) await write(owner, shown, "shown");
  const clicked = queued(owner, "confirmed");
  if (clicked) await finishConfirmation(owner, clicked);
}
