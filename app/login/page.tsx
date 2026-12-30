"use client";
import { useState, useEffect, useRef, useCallback, type ChangeEvent } from "react";
import { LoginResend } from "@/components/AccountMailPanel";
import PasswordField from "@/components/PasswordField";
import { authErrorNotice } from "@/lib/authErrorCopy";
import { startAuthObservation, observeAuthRequest, observeOAuthRequest } from "@/lib/authObservation";
import type { ObservationFlow } from "@/lib/appObservation";
import ObservedAuthMessage from "@/components/ObservedAuthMessage";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { getInviteAuthLang, saveLangLocally, setPreferredLang, useLang } from "@/lib/useLang";
import { isInviteDestination } from "@/lib/inviteDestination";
import { t, type Lang } from "@/lib/i18n";
import LanguagePicker from "@/components/LanguagePicker";
import AuthLanguageSwitcher from "@/components/AuthLanguageSwitcher";
import { Loader2, ChevronLeft } from "lucide-react";
import { storageGet } from "@/lib/clientStorage";
import { signInWithOAuthProvider } from "@/lib/nativeOAuth";
import { useOAuthLoading } from "@/lib/useOAuthLoading";
import AuthOAuthButtons, { type AuthOAuthProvider } from "@/components/AuthOAuthButtons";
import { isCapacitorApp } from "@/lib/authRedirect";
import { copyCurrentPageUrl, inAppBrowserText, isInAppBrowser, openCurrentPageInNewWindow } from "@/lib/inAppBrowser";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import { startMacInputCheck } from "@/lib/macInputCheck";

const ROOTS_WEB_ORIGIN = "https://www.christian-roots.com";

function getSafeRedirectFromLocation() {
  if (typeof window === "undefined") return "/";
  const redirect = new URLSearchParams(window.location.search).get("redirect");
  if (!redirect || !redirect.startsWith("/") || redirect.startsWith("//")) return "/";
  return redirect;
}

function withRedirect(path: string) {
  const redirect = getSafeRedirectFromLocation();
  if (redirect === "/") return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}redirect=${encodeURIComponent(redirect)}`;
}

export default function LoginPage() {
  const router = useRouter();
  const detectedLang = useLang();
  const [selectedLang, setSelectedLang] = useState<Lang | null>(null);
  const lang = selectedLang ?? detectedLang;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement>(null);
  // The layout bootstrap marks the installed Mac app before React hydrates.
  const [useMacFields] = useState(() => isCapacitorApp()
    && document.documentElement.getAttribute("data-roots-desktop-client") === "");
  const [macFieldsReady, setMacFieldsReady] = useState(false);
  const lastMacFieldsReady = useRef(false);
  const syncMacFieldsReady = useCallback(() => {
    const ready = Boolean(emailField.current?.value && passwordField.current?.value);
    if (ready === lastMacFieldsReady.current) return;
    lastMacFieldsReady.current = ready;
    setMacFieldsReady(ready);
  }, []);
  const macInputProps = useMacFields ? {
    defaultValue: "",
    onInput: syncMacFieldsReady,
    onChange: syncMacFieldsReady,
    onFocus: syncMacFieldsReady,
    onBlur: syncMacFieldsReady,
  } : null;
  const fieldsReady = useMacFields ? macFieldsReady : Boolean(email && password);
  const [loading, setLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const { oauthLoading, beginOAuth } = useOAuthLoading();
  const [error, setError] = useState("");
  const passwordRequestBusy = useRef(false);
  const authFlows = useRef<Record<string, ObservationFlow | null>>({});
  const noticeFlow = useRef<ObservationFlow | null>(null);
  const noticeKey = useRef("login_error");
  function startObservation(action: "login" | "signup" | "password_reset" | "oauth", key: string) {
    const flow = startAuthObservation(action, authFlows.current[action]);
    authFlows.current[action] = flow;
    noticeFlow.current = flow;
    noticeKey.current = key;
    return flow;
  }
  const [unconfirmed, setUnconfirmed] = useState("");
  const [resetMessage, setResetMessage] = useState("");
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showBrowserGuide, setShowBrowserGuide] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  useAndroidBackHandler(() => {
    if (showLangPicker) return true;
    if (showBrowserGuide) {
      setShowBrowserGuide(false);
      return true;
    }
    return false;
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const next = getSafeRedirectFromLocation();
    if (isInviteDestination(next)) {
      setSelectedLang(getInviteAuthLang(next));
      return;
    }
    if (!storageGet("roots_lang_selected")) {
      setShowLangPicker(true);
    }
  }, []);

  useEffect(() => {
    if (!useMacFields || showLangPicker) return;
    // Recheck values restored by WebKit when a login page becomes active.
    syncMacFieldsReady();
    window.addEventListener("pageshow", syncMacFieldsReady);
    window.addEventListener("focus", syncMacFieldsReady);
    return () => {
      window.removeEventListener("pageshow", syncMacFieldsReady);
      window.removeEventListener("focus", syncMacFieldsReady);
    };
  }, [useMacFields, showLangPicker, syncMacFieldsReady]);

  async function handleLogin() {
    const loginEmail = useMacFields ? emailField.current?.value : email;
    const loginPassword = useMacFields ? passwordField.current?.value : password;
    if (!loginEmail || !loginPassword || passwordRequestBusy.current || resetLoading || oauthLoading !== null) return;
    const observation = startObservation("login", "login_error");
    passwordRequestBusy.current = true;
    setLoading(true); setError(""); setResetMessage("");
    try {
    const supabase = createClient();
    const { error } = await observeAuthRequest(observation, () => supabase.auth.signInWithPassword({ email: loginEmail, password: loginPassword }));
    if (error) {
      const notice = authErrorNotice(error, lang);
      noticeKey.current = notice.key;
      if (error.code === "email_not_confirmed") setUnconfirmed(loginEmail.trim());
      setError(notice.text);
      return;
    }
    if (!isInviteDestination(getSafeRedirectFromLocation())) await setPreferredLang(lang);
    if (
      document.documentElement.dataset.nativePlatform === "ios" &&
      document.documentElement.dataset.nativeFormFactor === "phone"
    ) {
      // Release the login keyboard before the authenticated page takes over.
      const focused = document.activeElement;
      if (focused instanceof HTMLElement) focused.blur();
    }
    router.push(getSafeRedirectFromLocation()); router.refresh();
    } catch (failure) {
      const notice = authErrorNotice(failure, lang);
      noticeKey.current = notice.key;
      setError(notice.text);
    } finally {
      passwordRequestBusy.current = false;
      setLoading(false);
    }
  }

  async function handleOAuth(provider: AuthOAuthProvider) {
    if (!isCapacitorApp() && isInAppBrowser()) {
      setShowBrowserGuide(true);
      setLinkCopied(false);
      return;
    }
    const release = beginOAuth(provider);
    if (!release) return;
    try {
      const observation = startObservation("oauth", "login_error");
      setError("");
      setResetMessage("");
      const supabase = createClient();
      if (!isInviteDestination(getSafeRedirectFromLocation())) saveLangLocally(lang);
      await observeOAuthRequest(observation, () => signInWithOAuthProvider(supabase, provider, lang, getSafeRedirectFromLocation()));
    } catch (error) {
      release();
      console.error(`${provider} login failed`, error);
      const notice = authErrorNotice(error, lang);
      noticeKey.current = notice.key;
      setError(notice.text);
    }
  }

  async function handlePasswordReset() {
    const observation = startObservation("password_reset", "login_reset_fail");
    const resetEmail = (useMacFields ? emailField.current?.value ?? "" : email).trim();
    setError("");
    setResetMessage("");

    if (!resetEmail) {
      noticeKey.current = "login_reset_email_required";
      setError(t("login_reset_email_required", lang));
      return;
    }

    setResetLoading(true);
    try {
      const supabase = createClient();
      const redirectTo = isCapacitorApp()
        ? `roots://auth/callback?next=/reset-password&lang=${encodeURIComponent(lang)}`
        : `${ROOTS_WEB_ORIGIN}/reset-password?lang=${encodeURIComponent(lang)}`;
      const { error: resetError } = await observeAuthRequest(observation, () => supabase.auth.resetPasswordForEmail(resetEmail, { redirectTo }));
      if (resetError) throw resetError;
      noticeKey.current = "login_reset_sent";
      setResetMessage(t("login_reset_sent", lang));
    } catch (resetError) {
      console.error("password reset request failed", resetError);
      const notice = authErrorNotice(resetError, lang);
      noticeKey.current = notice.key;
      setError(notice.text);
    } finally {
      setResetLoading(false);
    }
  }


  const browserGuide = inAppBrowserText(lang);

  async function handleCopyLink() {
    const copied = await copyCurrentPageUrl();
    if (copied) setLinkCopied(true);
  }

  if (showLangPicker) {
    return <LanguagePicker initialLang={lang} onSelect={(nextLang) => { setSelectedLang(nextLang); setShowLangPicker(false); }} />;
  }

  return (
    <div className="roots-auth-phase2g" style={{ minHeight: "100vh", background: "var(--auth-page-surface)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-start", padding: "72px 24px 40px", position: "relative" }}>

      {showBrowserGuide && (
        <div onClick={() => setShowBrowserGuide(false)} style={{ position: "fixed", inset: 0, zIndex: 400, background: "var(--auth-overlay)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 360, background: "var(--auth-modal-surface)", border: "1px solid var(--auth-card-border)", borderRadius: 24, padding: "22px 20px 18px", boxShadow: "var(--shadow-modal)", textAlign: "center" }}>
            <div style={{ width: 46, height: 46, margin: "0 auto 10px", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img src="/roots-logo-transparent-96.png" alt="Roots" width={42} height={42} style={{ objectFit: "contain", imageRendering: "pixelated" }} />
            </div>
            <h3 style={{ fontSize: 18, fontWeight: 800, color: "var(--text)", marginBottom: 10 }}>{browserGuide.title}</h3>
            <p style={{ fontSize: 13, lineHeight: 1.65, color: "var(--text2)", marginBottom: 10 }}>{browserGuide.body}</p>
            <p style={{ fontSize: 12, lineHeight: 1.55, color: "var(--text3)", marginBottom: 16 }}>{browserGuide.hint}</p>
            <button onClick={async () => { openCurrentPageInNewWindow(); await handleCopyLink(); }} className="btn-primary" style={{ marginBottom: 10 }}>{browserGuide.open}</button>
            <button onClick={handleCopyLink} style={{ width: "100%", padding: "12px", borderRadius: 14, border: "1px solid var(--auth-card-border)", background: "var(--auth-card-muted-surface)", color: "var(--text)", fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
              {linkCopied ? browserGuide.copied : browserGuide.copy}
            </button>
            <button onClick={() => setShowBrowserGuide(false)} style={{ border: "none", background: "transparent", color: "var(--text3)", fontSize: 13, fontWeight: 700, padding: 8 }}>
              {browserGuide.close}
            </button>
          </div>
        </div>
      )}
      <AuthLanguageSwitcher value={lang} onChange={setSelectedLang} ariaLabel={t("auth_language_aria", lang)} />
      <Link href={withRedirect("/welcome")} style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--text3)", marginBottom: 24, position: "absolute", top: 22, left: 22 }}>
        <ChevronLeft size={18} /><span style={{ fontSize: 13 }}>{t("back", lang)}</span>
      </Link>
      <div style={{ textAlign: "center", marginBottom: 40 }}>
<img
          src="/roots-logo-transparent-160.png"
          alt={t("auth_logo_alt", lang)}
          width={72}
          height={72}
          style={{ objectFit: "contain", marginBottom: 14 }}
        />
        <h1 style={{ fontSize: 28, fontWeight: 800, color: "var(--text)", letterSpacing: "-0.5px", marginBottom: 6 }}>{t("login_title", lang)}</h1>
        <p style={{ color: "var(--text3)", fontSize: 13 }}>{t("login_sub", lang)}</p>
      </div>

      <div style={{ width: "100%", maxWidth: 360 }}>
        <AuthOAuthButtons
          googleLabel={t("login_google_btn", lang)}
          appleLabel={t("login_apple_btn", lang)}
          loadingProvider={oauthLoading}
          onProviderClick={handleOAuth}
        />

        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div style={{ flex: 1, height: 1, background: "var(--auth-card-border)" }} />
          <span style={{ color: "var(--text3)", fontSize: 12 }}>{t("login_or_email", lang)}</span>
          <div style={{ flex: 1, height: 1, background: "var(--auth-card-border)" }} />
        </div>

        <div style={{ marginBottom: 10 }}>
          <label style={{ color: "var(--text3)", fontSize: 12, display: "block", marginBottom: 6 }}>{t("login_email_label", lang)}</label>
          <input
            ref={emailField} type="email" onInputCapture={() => { if (unconfirmed) setUnconfirmed(""); }}
            {...(macInputProps ?? { value: email, onChange: (e: ChangeEvent<HTMLInputElement>) => setEmail(e.currentTarget.value) })}
            onClick={startMacInputCheck}
            placeholder={t("auth_email_placeholder", lang)} className="input-field" style={{ fontSize: 16 }}
          />
        </div>
        <div style={{ marginBottom: 16 }}>
          <PasswordField
            ref={passwordField} lang={lang} label={t("login_password_label", lang)}
            autoComplete="current-password" submitting={loading || resetLoading || oauthLoading !== null}
            {...(macInputProps ?? { value: password, onChange: (e: ChangeEvent<HTMLInputElement>) => setPassword(e.currentTarget.value) })}
            placeholder={t("auth_password_placeholder", lang)} style={{ fontSize: 16 }}
            onKeyDown={e => e.key === "Enter" && handleLogin()}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={resetLoading || loading || oauthLoading !== null}
              style={{
                minHeight: 32,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                border: "none",
                background: "transparent",
                color: "var(--auth-sage-text)",
                fontSize: 12,
                fontWeight: 700,
                padding: "5px 0",
                cursor: resetLoading ? "wait" : "pointer",
                opacity: resetLoading || loading || oauthLoading !== null ? 0.62 : 1,
              }}
            >
              {resetLoading && <Loader2 size={13} className="spin" />}
              {resetLoading ? t("login_reset_sending", lang) : t("login_forgot_password", lang)}
            </button>
          </div>
        </div>

        {error && <ObservedAuthMessage flow={noticeFlow.current} messageKey={noticeKey.current} role="alert" style={{ color: "var(--auth-danger-text)", fontSize: 12, textAlign: "center", lineHeight: 1.55, marginBottom: 12 }}>{error}</ObservedAuthMessage>}
        {error && noticeKey.current === "auth_email_pending" && unconfirmed &&
          <LoginResend key={unconfirmed} email={unconfirmed} lang={lang}/>}
        {resetMessage && <ObservedAuthMessage flow={noticeFlow.current} messageKey={noticeKey.current} role="status" aria-live="polite" style={{ color: "var(--auth-success-text)", fontSize: 12, textAlign: "center", lineHeight: 1.55, marginBottom: 12 }}>{resetMessage}</ObservedAuthMessage>}

        <button onClick={handleLogin} disabled={loading || resetLoading || !fieldsReady} className="btn-primary">
          {loading ? <><Loader2 size={18} className="spin" />{t("login_loading", lang)}</> : t("login_btn", lang)}
        </button>

        <div style={{ marginTop: 16, textAlign: "center" }}>
          <p style={{ color: "var(--text3)", fontSize: 12, marginBottom: 8 }}>{t("login_signup_prompt", lang)}</p>
          <button onClick={() => router.push(withRedirect("/signup"))} style={{ width: "100%", padding: "12px", borderRadius: 14, border: "1px solid var(--auth-card-border)", background: "var(--auth-card-surface)", color: "var(--text)", fontSize: 14, fontWeight: 700 }}>
            {t("login_signup_btn", lang)}
          </button>
        </div>

      </div>
    </div>
  );
}
