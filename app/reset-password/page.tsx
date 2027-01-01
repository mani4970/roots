"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, ChevronLeft } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { createClient } from "@/lib/supabase";
import { useLang } from "@/lib/useLang";
import { isLang, t } from "@/lib/i18n";
import { authErrorNotice, isSignedOutAuthError } from "@/lib/authErrorCopy";
import PasswordField from "@/components/PasswordField";

type ResetCheck =
  | { kind: "ready"; userId: string }
  | { kind: "invalid" }
  | { kind: "unavailable"; status: number };

const invalid = { kind: "invalid" } as const;

// Keep failed links blocked across reloads without keeping credentials in the URL.
function cleanResetUrl(result: ResetCheck) {
  if (window.location.pathname !== "/reset-password") return;
  const clean = new URL("/reset-password", window.location.origin);
  const lang = new URLSearchParams(window.location.search).get("lang");
  if (isLang(lang)) clean.searchParams.set("lang", lang);
  if (result.kind === "invalid") clean.searchParams.set("error", "invalid_link");
  if (result.kind === "unavailable") clean.searchParams.set("error", "temporarily_unavailable");
  if (window.location.href === clean.href) return;
  try {
    window.history.replaceState(window.history.state, "", clean.pathname + clean.search);
  } catch { /* History restrictions must not change the result of authentication. */ }
}

async function prepareReset(): Promise<ResetCheck> {
  const url = new URL(window.location.href);
  const query = url.searchParams;
  const fragment = new URLSearchParams(url.hash.slice(1));
  const hasCode = query.has("code");
  const hasError = ["error", "error_code", "error_description"].some(key => query.has(key) || fragment.has(key));
  const hasFragment = !!url.hash;

  function finish(result: ResetCheck): ResetCheck {
    if (hasCode || hasFragment || hasError) cleanResetUrl(result);
    return result;
  }

  if (query.get("error") === "temporarily_unavailable") {
    return finish({ kind: "unavailable", status: 503 });
  }
  try {
    if (hasError || (hasCode && (hasFragment || query.getAll("code").length !== 1 || !query.get("code")))) {
      return finish(invalid);
    }
    const { auth } = createClient();
    if (hasCode) {
      // The browser client already exchanges this single-use code. Wait for its
      // existing initialization. A missing verifier leaves the code unconsumed.
      const { error } = await auth.initialize();
      if (error) throw error;
      if (new URL(window.location.href).searchParams.has("code")) return finish(invalid);
    } else if (hasFragment) {
      // Older emails supplied both tokens in the fragment instead of a code.
      const access = fragment.get("access_token");
      const refresh = fragment.get("refresh_token");
      if (!access || !refresh || fragment.getAll("access_token").length !== 1 ||
          fragment.getAll("refresh_token").length !== 1 ||
          (fragment.has("type") && fragment.get("type") !== "recovery")) {
        return finish(invalid);
      }
      const { data, error } = await auth.setSession({ access_token: access, refresh_token: refresh });
      if (error) throw error;
      if (!data.session?.user.id) return finish(invalid);
      return finish({ kind: "ready", userId: data.session.user.id });
    }

    // The native callback has already exchanged its code before navigation.
    const { data: { session }, error } = await auth.getSession();
    if (error) throw error;
    return finish(session?.user.id ? { kind: "ready", userId: session.user.id } : invalid);
  } catch (failure) {
    const { status, name } = (failure ?? {}) as { status?: number; name?: string };
    if (name === "AuthRetryableFetchError" || status === 0 || status === 429 || (status && status >= 500)) {
      return finish({ kind: "unavailable", status: status ?? 0 });
    }
    return finish(invalid);
  }
}

export default function ResetPasswordPage() {
  const router = useRouter();
  const lang = useLang();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const setup = useRef<Promise<ResetCheck> | null>(null);
  const submitting = useRef(false);
  const [check, setCheck] = useState<ResetCheck | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<"reset_password_short" | "reset_password_mismatch" | "reset_password_fail" | null>(null);

  useEffect(() => {
    let active = true;
    // Language changes and React effect replays must not consume the link again.
    setup.current ??= prepareReset();
    void setup.current.then(result => { if (active) setCheck(result); });
    return () => { active = false; };
  }, []);

  function expireForm() {
    setPassword("");
    setConfirmPassword("");
    cleanResetUrl(invalid);
    setCheck(invalid);
  }

  async function updatePassword() {
    if (check?.kind !== "ready" || submitting.current || done) return;
    if (password.length < 6) {
      setError("reset_password_short");
      return;
    }
    if (password !== confirmPassword) {
      setError("reset_password_mismatch");
      return;
    }

    submitting.current = true;
    setSaving(true);
    setError(null);
    try {
      const { auth } = createClient();
      const { data: { session }, error: sessionError } = await auth.getSession();
      if (sessionError) throw sessionError;
      if (session?.user.id !== check.userId) {
        expireForm();
        return;
      }
      const { error: updateError } = await auth.updateUser({ password });
      if (updateError) throw updateError;
      setPassword("");
      setConfirmPassword("");
      setDone(true);
      // A failed logout cannot undo a successful password update.
      await auth.signOut().catch(() => undefined);
      window.setTimeout(() => {
        const loginPath = `/login?lang=${encodeURIComponent(lang)}`;
        if (Capacitor.isNativePlatform()) {
          router.replace(loginPath);
          return;
        }
        const nativeLoginUrl = `roots://auth/callback?next=/login&lang=${encodeURIComponent(lang)}`;
        window.location.href = nativeLoginUrl;
        window.setTimeout(() => router.replace(loginPath), 900);
      }, 1400);
    } catch (e) {
      if (isSignedOutAuthError(e)) expireForm();
      else setError("reset_password_fail");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="roots-auth-phase2g" style={{ minHeight: "100vh", background: "var(--auth-page-surface)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", padding: "72px 24px 40px", position: "relative" }}>
      <Link href="/login" style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--text3)", marginBottom: 24, position: "absolute", top: 22, left: 22 }}>
        <ChevronLeft size={18} /><span style={{ fontSize: 13 }}>{t("reset_password_back_login", lang)}</span>
      </Link>

      <div style={{ textAlign: "center", marginBottom: 34 }}>
        <img src="/roots-logo-transparent-160.png" alt={t("auth_logo_alt", lang)} width={72} height={72} style={{ objectFit: "contain", marginBottom: 14 }} />
        <h1 style={{ fontSize: 28, fontWeight: 800, color: "var(--text)", letterSpacing: "-0.5px", marginBottom: 6 }}>{t("reset_password_title", lang)}</h1>
        {check?.kind === "ready" && !done && (
          <p style={{ color: "var(--text3)", fontSize: 13 }}>{t("reset_password_sub", lang)}</p>
        )}
      </div>

      <div style={{ width: "100%", maxWidth: 360 }}>
        {!check ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 32, color: "var(--text3)" }}>
            <Loader2 size={22} className="spin" />
          </div>
        ) : check.kind !== "ready" ? (
          <p role="alert" style={{ color: "var(--auth-danger-text)", fontSize: 13, textAlign: "center", lineHeight: 1.55 }}>
            {check.kind === "invalid" ? t("reset_password_session_error", lang) : authErrorNotice(check, lang).text}
          </p>
        ) : done ? (
          <p role="status" style={{ color: "var(--auth-success-text)", fontSize: 13, textAlign: "center", lineHeight: 1.55 }}>
            {t("reset_password_success", lang)}
          </p>
        ) : (
          <>
            <div style={{ marginBottom: 10 }}>
              <PasswordField lang={lang} label={t("reset_password_new_label", lang)} autoComplete="new-password"
                value={password} onChange={e => setPassword(e.target.value)}
                placeholder={t("auth_password_placeholder", lang)} style={{ fontSize: 16 }} disabled={saving} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <PasswordField lang={lang} label={t("reset_password_confirm_label", lang)} autoComplete="new-password"
                value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
                placeholder={t("auth_password_placeholder", lang)} style={{ fontSize: 16 }} disabled={saving}
                onKeyDown={e => e.key === "Enter" && updatePassword()} />
            </div>

            {error && <p role="alert" style={{ color: "var(--auth-danger-text)", fontSize: 12, textAlign: "center", lineHeight: 1.55, marginBottom: 12 }}>{t(error, lang)}</p>}

            <button onClick={updatePassword} disabled={saving || !password || !confirmPassword} className="btn-primary">
              {saving ? <><Loader2 size={18} className="spin" />{t("reset_password_btn", lang)}</> : t("reset_password_btn", lang)}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
