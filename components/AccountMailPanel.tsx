"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, Loader2 } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase";
import { authErrorNotice } from "@/lib/authErrorCopy";
import { signupMailRedirect } from "@/lib/accountMail";
import { accountMailCopy } from "@/lib/accountMailCopy";
import AuthLanguageSwitcher from "./AuthLanguageSwitcher";
import css from "./AccountMail.module.css";

export function AccountMailPanel({ lang, title, children, actions, back, onLanguage }: {
  lang: Lang; title: string; children?: ReactNode; actions: ReactNode;
  back: () => void; onLanguage?: (lang: Lang) => void;
}) {
  return <div lang={lang} className={`roots-auth-phase2g roots-native-tablet-viewport ${css.page}`}>
    <div className={css.top}>
      <button type="button" className={css.back} onClick={back}><ChevronLeft size={18}/>{t("back",lang)}</button>
      {onLanguage && <AuthLanguageSwitcher value={lang} onChange={onLanguage} ariaLabel={t("auth_language_aria",lang)}/>}
    </div>
    <div className={css.content}>
      <div className={css.intro}>
        <img src="/roots-logo-transparent-160.png" width={76} height={76} alt={t("auth_logo_alt",lang)} />
        <h1>{title}</h1>
        {children}
      </div>
      <div className={css.actions}>{actions}</div>
    </div>
  </div>;
}

export function useEmailRequest(initialDeadline = 0) {
  const [due, setDue] = useState(initialDeadline);
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((initialDeadline - Date.now()) / 1000)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!due) return;
    function tick() {
      const left = Math.max(0, Math.ceil((due - Date.now()) / 1000));
      setRemaining(left);
      if (!left) setDue(0);
    }
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [due]);

  async function send(email: string, lang: Lang, type: "signup" | "recovery" = "signup") {
    const address = email.trim();
    if (inFlight.current || Date.now() < due || !address) return;
    inFlight.current = true;
    setBusy(true); setError(""); setSent(false);
    function cooldown() { setDue(Date.now() + 60000); setRemaining(60); }
    try {
      const auth = createClient().auth;
      const response = type === "signup"
        ? await auth.resend({ type: "signup", email: address, options: { emailRedirectTo: signupMailRedirect(lang) } })
        : await auth.resetPasswordForEmail(address, { redirectTo: `https://www.christian-roots.com/reset-password?lang=${lang}` });
      if (response.error) throw response.error;
      cooldown();
      setSent(true);
    } catch (e) {
      const notice = authErrorNotice(e, lang);
      if (notice.key === "auth_rate") cooldown();
      setError(notice.text);
    } finally { inFlight.current = false; setBusy(false); }
  }
  return { remaining, busy, error, sent, send };
}

export function SendButton({ lang, request, onClick, submit, label, compact }: {
  lang: Lang; request: ReturnType<typeof useEmailRequest>; onClick?: () => void;
  submit?: boolean; label?: string; compact?: boolean;
}) {
  return <button type={submit ? "submit" : "button"} onClick={onClick}
    disabled={request.busy || request.remaining > 0}
    className={compact ? css.secondary : `btn-primary ${css.primary}`}>
    {request.busy && <Loader2 className="spin" size={16}/>}
    {label ?? accountMailCopy[lang].resend}{request.remaining > 0 ? ` (${request.remaining})` : ""}
  </button>;
}

// Rendered only for Supabase's explicit email_not_confirmed response.
export function LoginResend({ lang, email }: { lang: Lang; email: string }) {
  const request = useEmailRequest();
  return <div style={{ textAlign:"center", marginBottom:14 }}>
    <SendButton lang={lang} request={request} compact onClick={() => void request.send(email, lang)}/>
    {request.sent && <p role="status">{accountMailCopy[lang].requested}</p>}
    {request.error && <p role="alert" style={{color:"var(--auth-danger-text)"}}>{request.error}</p>}
  </div>;
}
