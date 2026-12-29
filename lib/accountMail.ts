import { storageGet, storageRemove, storageSet } from "@/lib/clientStorage";
import type { Lang } from "@/lib/i18n";

export const signupMailRedirect = (lang: Lang) => `https://www.christian-roots.com/auth/email?lang=${lang}`;

// A browser hint for continuing the originating signup, never proof of identity.
// Do not persist the typed address/password, confirmation link or mail session.
const key = "roots_pending_signup_v1";

function safeNext(raw: unknown) {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return "/";
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return "/";
    // Only the two supported invite destinations can survive a browser handoff.
    return ["/join", "/companions"].includes(url.pathname) ? url.pathname + url.search : "/";
  } catch { return "/"; }
}

export function rememberSignup(id: string, next: string) {
  storageSet(key, JSON.stringify({ id, next: safeNext(next), created: Date.now() }));
}

export function signupDestination(id: string): string | null {
  try {
    const hint = JSON.parse(storageGet(key) || "null");
    if (!hint) return null;
    const age = Date.now() - hint.created;
    if (!Number.isFinite(age) || age < 0 || age > 24 * 60 * 60 * 1000) {
      storageRemove(key);
      return null;
    }
    return id && hint.id === id ? safeNext(hint.next) : null;
  } catch { return null; }
}

export function forgetSignup(id: string) {
  if (signupDestination(id)) storageRemove(key);
}

export type MailLink = { type: "signup" | "recovery"; token_hash: string };

export function parseMailLink(fragment: string): MailLink | null {
  const values = Array.from(new URLSearchParams(fragment.replace(/^#/, "")).entries());
  if (values.length !== 1) return null;
  const [type, token_hash] = values[0];
  if (type !== "signup" && type !== "recovery") return null;
  if (!/^[A-Za-z0-9_-]{20,512}$/.test(token_hash)) return null;
  return { type, token_hash };
}
