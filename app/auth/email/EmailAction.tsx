"use client";

import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { createClient as createIsolatedClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AccountMailPanel, SendButton, useEmailRequest } from "@/components/AccountMailPanel";
import css from "@/components/AccountMail.module.css";
import PasswordField from "@/components/PasswordField";
import { forgetSignup, parseMailLink, signupDestination, type MailLink } from "@/lib/accountMail";
import { accountMailCopy } from "@/lib/accountMailCopy";
import { authErrorNotice } from "@/lib/authErrorCopy";
import { isLang, t, type Lang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase";
import { saveLangLocally, setPreferredLang } from "@/lib/useLang";

type Step = "checking" | "verified" | "login" | "different" | "reset" | "done" | "expired" | "retry";

// Never let an emailed link silently replace a signed-in account. The SDK
// stores only this link's session in memory, separate from the SSR cookies.
function linkClient() {
  return createIsolatedClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { storageKey: "roots-mail-once", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function RequestAnother({ lang, recovery, login }: { lang: Lang; recovery: boolean; login: () => void }) {
  const copy = accountMailCopy[lang];
  const [email, setEmail] = useState("");
  const request = useEmailRequest();
  return <AccountMailPanel lang={lang} back={login} title={recovery ? copy.resetExpired : copy.expired}
    actions={<form onSubmit={event => {
      event.preventDefault();
      void request.send(email, lang, recovery ? "recovery" : "signup");
    }}>
      <label>{t("login_email_label", lang)}
        <input required type="email" autoComplete="email" autoCapitalize="none" className="input-field"
          disabled={request.busy} value={email} onChange={event => setEmail(event.target.value)} />
      </label>
      {request.sent && <p className={css.hint} role="status">{recovery ? t("login_reset_sent",lang) : copy.requested}</p>}
      {request.error && <p className={css.error} role="alert">{request.error}</p>}
      <SendButton lang={lang} request={request} submit label={recovery ? copy.again : copy.resend}/>
      <button type="button" className={css.secondary} onClick={login}>{t("login_btn", lang)}</button>
    </form>}>
    <p>{recovery ? copy.resetHint : copy.retry}</p>
  </AccountMailPanel>;
}

export default function EmailAction() {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("en");
  const [step, setStep] = useState<Step>("checking");
  const [hasPriorSession, setHasPriorSession] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const inFlight = useRef(false);
  const link = useRef<MailLink | null>(null);
  const isolated = useRef<SupabaseClient | null>(null);
  const signupSession = useRef<Session | null>(null);
  const copy = accountMailCopy[lang];

  async function check(request: MailLink, language: Lang) {
    if (inFlight.current) return;
    inFlight.current = true;
    setStep("checking"); setError("");
    try {
      const client = isolated.current ??= linkClient();
      const { data, error: failure } = await client.auth.verifyOtp(request);
      if (failure) throw failure;
      link.current = null;
      if (!data.session?.user.id) { setStep("expired"); return; }
      if (request.type === "recovery") {
        // Only used to choose the exit label, never to authorize a password update.
        const active = await createClient().auth.getSession();
        setHasPriorSession(Boolean(active.data.session));
        setStep("reset");
        return;
      }
      const userId = data.session.user.id;
      const current = await createClient().auth.getSession();
      if (current.error || (current.data.session && current.data.session.user.id !== userId)) {
        setStep("different");
      } else if (current.data.session || signupDestination(userId)) {
        signupSession.current = data.session;
        setStep("verified");
      } else {
        // A mail app may have opened a different browser. Never move a token
        // through a deep link or log that browser in on somebody else's behalf.
        setStep("login");
      }
    } catch (failure) {
      const notice = authErrorNotice(failure, language);
      const code = (failure as { code?: string })?.code;
      if (code === "otp_expired" || code === "otp_disabled" || code === "validation_failed" || code === "invalid_token") {
        link.current = null;
        setStep("expired");
      } else {
        setError(notice.text);
        setStep(link.current ? "retry" : "login");
      }
    } finally { inFlight.current = false; }
  }

  useLayoutEffect(() => {
    if (!started.current) {
      started.current = true;
      const url = new URL(window.location.href);
      const requested = url.searchParams.get("lang");
      const language = isLang(requested) ? requested : "en";
      const source = window as Window & { __rootsMailOnce?: () => string };
      const fragment = source.__rootsMailOnce?.() || url.hash;
      const request = parseMailLink(fragment);
      const recoveryLink = request ? request.type === "recovery" :
        fragment.startsWith("#recovery=") || url.searchParams.get("flow") === "recovery";
      // Strip the one-time fragment before analytics mounts. Preserve Next history state.
      window.history.replaceState(window.history.state, "", `/auth/email?lang=${language}&flow=${recoveryLink ? "recovery" : "signup"}`);
      setLang(language);
      setRecovery(recoveryLink);
      link.current = request;
      if (!request) setStep("expired");
    }
    const begin = () => {
      const request = link.current;
      if (document.visibilityState !== "visible" || !request) return;
      document.removeEventListener("visibilitychange", begin);
      const language = new URLSearchParams(window.location.search).get("lang");
      void check(request, isLang(language) ? language : "en");
    };
    document.addEventListener("visibilitychange", begin);
    begin();
    return () => document.removeEventListener("visibilitychange", begin);
  }, []);

  async function login() {
    if (busy) return;
    try {
      const { data, error } = await createClient().auth.getSession();
      if (data.session) { router.replace("/"); return; }
      if (!error) saveLangLocally(lang);
    } catch { /* Leave all existing preferences untouched. */ }
    router.replace("/login");
  }

  async function start() {
    const session = signupSession.current;
    if (!session || inFlight.current) return;
    setBusy(true); inFlight.current = true; setError("");
    try {
      const auth = createClient().auth;
      const current = await auth.getSession();
      if (current.error) throw current.error;
      const activeId = current.data.session?.user.id;
      const dest = signupDestination(session.user.id);
      if (activeId && activeId !== session.user.id) { setStep("different"); return; }
      if (!activeId) {
        if (!dest) { setStep("login"); return; }
        const { data, error: failure } = await auth.setSession({
          access_token: session.access_token, refresh_token: session.refresh_token,
        });
        if (failure || data.session?.user.id !== session.user.id) { setStep("login"); return; }
        await setPreferredLang(lang);
      }
      signupSession.current = null;
      forgetSignup(session.user.id);
      router.replace(dest ?? "/");
      router.refresh();
    } catch (e) {
      setError(authErrorNotice(e, lang).text);
    } finally { inFlight.current = false; setBusy(false); }
  }

  async function update(event: FormEvent) {
    event.preventDefault();
    const client = isolated.current;
    if (!client || !recovery || step !== "reset" || inFlight.current) return;
    if (password.length < 6) { setError(t("reset_password_short",lang)); return; }
    if (password !== confirm) { setError(t("reset_password_mismatch",lang)); return; }
    inFlight.current = true;
    setBusy(true); setError("");
    try {
      const { error: failure } = await client.auth.updateUser({ password });
      if (failure) throw failure;
      isolated.current = null;
      setPassword(""); setConfirm("");
      setStep("done");
      // Revoke only the isolated recovery session, never another signed-in device.
      void client.auth.signOut({ scope: "local" }).catch(() => undefined);
    } catch (e) {
      const notice = authErrorNotice(e,lang);
      if (notice.key === "auth_credentials" || (e as Error)?.name === "AuthSessionMissingError") setStep("expired");
      else setError(notice.key === "auth_generic" ? t("reset_password_fail",lang) : notice.text);
    } finally { inFlight.current = false; setBusy(false); }
  }

  if (step === "checking") return <div className={`roots-native-tablet-viewport ${css.page}`}>
    <Loader2 className="spin" size={26} style={{ margin:"auto" }} role="status" aria-label="Roots"/>
  </div>;

  if (step === "expired") return <RequestAnother lang={lang} recovery={recovery} login={login}/>;
  const primary = `btn-primary ${css.primary}`;
  const message = error && <p className={css.error} role="alert">{error}</p>;
  if (step === "retry") return <AccountMailPanel lang={lang} title={error} back={login}
    actions={<>
      <button className={primary} onClick={() => link.current && void check(link.current, lang)}>{t("common_retry",lang)}</button>
      <button className={css.secondary} onClick={() => setStep("expired")}>{recovery ? copy.again : copy.resend}</button>
    </>}/>;

  if (step === "reset") return <AccountMailPanel lang={lang} title={t("reset_password_title",lang)} back={login}
    actions={<form onSubmit={update}>
      <PasswordField lang={lang} label={t("reset_password_new_label",lang)} className={css.resetField}
        autoComplete="new-password" value={password} required disabled={busy} onChange={e => setPassword(e.target.value)}/>
      <PasswordField lang={lang} label={t("reset_password_confirm_label",lang)} className={css.resetField}
        autoComplete="new-password" value={confirm} required disabled={busy} onChange={e => setConfirm(e.target.value)}/>
      {message}
      <button className={primary} disabled={busy || !password || !confirm} type="submit">
        {busy && <Loader2 className="spin" size={16}/>}{t("reset_password_btn",lang)}
      </button>
    </form>}>
    <p>{t("reset_password_sub",lang)}</p>
  </AccountMailPanel>;

  return <AccountMailPanel lang={lang} title={step === "done" ? copy.resetDone : copy.verified} back={login}
    actions={<>
      {message}
      <button className={primary} disabled={busy} onClick={step === "verified" ? start : login}>
        {busy && <Loader2 className="spin" size={16}/>}
        {step === "verified" ? copy.start : step === "different" || (step === "done" && hasPriorSession) ? copy.home : t("login_btn",lang)}
      </button>
    </>}>
    <p>{step === "done" ? (hasPriorSession ? "" : copy.resetNext) : step === "login" ? copy.otherDevice :
      step === "different" ? copy.different : copy.welcome}</p>
  </AccountMailPanel>;
}
