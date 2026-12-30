"use client";
import { useState, useRef, useEffect } from "react";
import SignupEmailWait from "@/components/SignupEmailWait";
import PasswordField from "@/components/PasswordField";
import { rememberSignup, signupMailRedirect } from "@/lib/accountMail";
import { authErrorNotice } from "@/lib/authErrorCopy";
import { startAuthObservation, observeAuthRequest, observeOAuthRequest } from "@/lib/authObservation";
import type { ObservationFlow } from "@/lib/appObservation";
import ObservedAuthMessage from "@/components/ObservedAuthMessage";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import { getInviteAuthLang, saveLangLocally, setPreferredLang, translationForLanguageChoice, useLang } from "@/lib/useLang";
import { isInviteDestination } from "@/lib/inviteDestination";
import { t, type Lang } from "@/lib/i18n";
import { Loader2, ChevronLeft } from "lucide-react";
import AuthLanguageSwitcher from "@/components/AuthLanguageSwitcher";
import { signInWithOAuthProvider } from "@/lib/nativeOAuth";
import { useOAuthLoading } from "@/lib/useOAuthLoading";
import AuthOAuthButtons, { type AuthOAuthProvider } from "@/components/AuthOAuthButtons";
import { isCapacitorApp } from "@/lib/authRedirect";
import { copyCurrentPageUrl, inAppBrowserText, isInAppBrowser, openCurrentPageInNewWindow } from "@/lib/inAppBrowser";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";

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

export default function SignupPage() {
  const router = useRouter();
  const detectedLang = useLang();
  const [selectedLang, setSelectedLang] = useState<Lang | null>(null);
  const lang = selectedLang ?? detectedLang;
  useEffect(() => {
    const inviteLang = getInviteAuthLang(getSafeRedirectFromLocation());
    if (inviteLang) setSelectedLang(inviteLang);
  }, []);
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState<{ address: string; sentAt: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const passwordRequestBusy = useRef(false);
  const authFlows = useRef<Record<string, ObservationFlow | null>>({});
  const noticeFlow = useRef<ObservationFlow | null>(null);
  const noticeKey = useRef("signup_error");
  function startObservation(action: "login" | "signup" | "password_reset" | "oauth", key: string) {
    const flow = startAuthObservation(action, authFlows.current[action]);
    authFlows.current[action] = flow;
    noticeFlow.current = flow;
    noticeKey.current = key;
    return flow;
  }
  const { oauthLoading, beginOAuth } = useOAuthLoading();
  const [showBrowserGuide, setShowBrowserGuide] = useState(false);

  useAndroidBackHandler(() => {
    if (!showBrowserGuide) return false;
    setShowBrowserGuide(false);
    return true;
  });
  const [linkCopied, setLinkCopied] = useState(false);

  async function handleOAuth(provider: AuthOAuthProvider) {
    if (!isCapacitorApp() && isInAppBrowser()) {
      setShowBrowserGuide(true);
      setLinkCopied(false);
      return;
    }
    const release = beginOAuth(provider);
    if (!release) return;
    try {
      const observation = startObservation("oauth", "signup_error");
      setError("");
      const supabase = createClient();
      if (!isInviteDestination(getSafeRedirectFromLocation())) saveLangLocally(lang);
      await observeOAuthRequest(observation, () => signInWithOAuthProvider(supabase, provider, lang, getSafeRedirectFromLocation()));
    } catch (error) {
      release();
      console.error(`${provider} signup failed`, error);
      const notice = authErrorNotice(error, lang);
      noticeKey.current = notice.key;
      setError(notice.text);
    }
  }


  const browserGuide = inAppBrowserText(lang);

  async function handleCopyLink() {
    const copied = await copyCurrentPageUrl();
    if (copied) setLinkCopied(true);
  }

  async function handleSignup(nextAddress = email) {
    const address = nextAddress.trim();
    if (!nickname || !address || !password || passwordRequestBusy.current || oauthLoading !== null) return;
    const observation = startObservation("signup", password.length < 6 ? "signup_pw_error" : "signup_error");
    if (password.length < 6) { setError(t("signup_pw_error", lang)); return; }
    passwordRequestBusy.current = true;
    setLoading(true); setError("");
    try {
      const supabase = createClient();
      // An existing member might accidentally try to sign up from an invitation.
      // Avoid changing this device on a duplicate or failed registration.
      const viaInvite = isInviteDestination(getSafeRedirectFromLocation());
      const defaultTranslationId = viaInvite ? translationForLanguageChoice(lang) : saveLangLocally(lang);
      const { data, error } = await observeAuthRequest(observation, () => supabase.auth.signUp({
        email: address,
        password,
        options: {
          emailRedirectTo: signupMailRedirect(lang),
          data: { name: nickname, preferred_language: lang, preferred_translation: defaultTranslationId },
        },
      }));
      if (error) throw error;
      if (!data.session) {
        if (!data.user?.id) throw new Error("Missing signup response");
        // Supabase can mask duplicate signups with a placeholder identity.
        if (data.user.identities?.length === 0) {
          const notice = authErrorNotice({ code: "user_already_exists" }, lang);
          noticeKey.current = notice.key;
          setError(notice.text);
          return;
        }
        if (viaInvite) saveLangLocally(lang);
        rememberSignup(data.user.id, getSafeRedirectFromLocation());
        setEmail(address);
        setPending({ address, sentAt: Date.now() });
        return;
      }
      // Preserve the immediate-session path while Confirm email is still off.
      if (data.user) await setPreferredLang(lang);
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

  if (pending) return <SignupEmailWait key={pending.address} email={pending.address} sentAt={pending.sentAt}
    lang={lang} onLanguage={setSelectedLang} onBack={() => setPending(null)} onChange={handleSignup}
    loginPath={withRedirect("/login")} saving={loading} error={error} clearError={() => setError("")}/>;

  return (
    <div className="roots-auth-phase2g" style={{ minHeight: "100vh", background: "var(--auth-page-surface)", padding: "72px 24px 40px", position: "relative" }}>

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
      <Link href={withRedirect("/welcome")} style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--text3)", marginBottom: 32, position: "absolute", top: 22, left: 22 }}>
        <ChevronLeft size={18} /><span style={{ fontSize: 13 }}>{t("back", lang)}</span>
      </Link>
      <div style={{ textAlign: "center", marginBottom: 24 }}>
        <img
          src="/roots-logo-transparent-160.png"
          alt={t("auth_logo_alt", lang)}
          width={76}
          height={76}
          style={{ objectFit: "contain", marginBottom: 10 }}
        />
        <h1 style={{ fontSize: 26, fontWeight: 700, color: "var(--text)", marginBottom: 6 }}>{t("signup_title", lang)}</h1>
        <p style={{ color: "var(--text3)", fontSize: 13 }}>{t("signup_sub", lang)}</p>
      </div>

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

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <label style={{ color: "var(--text3)", fontSize: 12, display: "block", marginBottom: 6 }}>{t("signup_nickname", lang)}</label>
          <input type="text" value={nickname} onChange={e => setNickname(e.target.value)} placeholder={t("signup_nickname_ph", lang)} className="input-field" />
        </div>
        <div>
          <label style={{ color: "var(--text3)", fontSize: 12, display: "block", marginBottom: 6 }}>{t("login_email_label", lang)}</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={t("auth_email_placeholder", lang)} className="input-field" />
        </div>
        <PasswordField
          lang={lang} label={t("signup_password", lang)} autoComplete="new-password"
          value={password} onChange={e => setPassword(e.target.value)} placeholder={t("auth_password_placeholder", lang)}
          submitting={loading || oauthLoading !== null}
        />
        {error && <ObservedAuthMessage flow={noticeFlow.current} messageKey={noticeKey.current} style={{ color: "var(--auth-danger-text)", fontSize: 12 }}>{error}</ObservedAuthMessage>}
        <button onClick={() => void handleSignup()} disabled={loading || !nickname || !email || !password} className="btn-primary" style={{ marginTop: 8 }}>
          {loading ? <><Loader2 size={18} className="spin" />{t("signup_loading", lang)}</> : t("signup_btn", lang)}
        </button>
        <nav aria-label={t("profile_legal_links_aria", lang)} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 2 }}>
          <Link href="/terms" style={{ color: "var(--text3)", fontSize: 10.5, fontWeight: 500, textDecoration: "underline", textUnderlineOffset: 2 }}>
            {t("profile_terms", lang)}
          </Link>
          <span aria-hidden="true" style={{ color: "var(--auth-card-border)", fontSize: 10 }}>·</span>
          <Link href="/privacy" style={{ color: "var(--text3)", fontSize: 10.5, fontWeight: 500, textDecoration: "underline", textUnderlineOffset: 2 }}>
            {t("profile_privacy", lang)}
          </Link>
        </nav>
        <div style={{ marginTop: 14, textAlign: "center" }}>
          <p style={{ color: "var(--text3)", fontSize: 12, marginBottom: 8 }}>{t("signup_login_prompt", lang)}</p>
          <button onClick={() => router.push(withRedirect("/login"))} style={{ width: "100%", padding: "12px", borderRadius: 14, border: "1px solid var(--auth-card-border)", background: "var(--auth-card-surface)", color: "var(--text)", fontSize: 14, fontWeight: 700 }}>
            {t("signup_login_btn", lang)}
          </button>
        </div>
      </div>
    </div>
  );
}
