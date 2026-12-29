"use client";
import { useState } from "react";
import Link from "next/link";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import { t, type Lang } from "@/lib/i18n";
import { accountMailCopy } from "@/lib/accountMailCopy";
import { AccountMailPanel, SendButton, useEmailRequest } from "./AccountMailPanel";
import css from "./AccountMail.module.css";

export default function SignupEmailWait({ email, sentAt, lang, onLanguage, onBack, onChange,
  loginPath, saving, error, clearError }: {
  email: string; sentAt: number; lang: Lang; onLanguage: (lang: Lang) => void; onBack: () => void;
  onChange: (address: string) => Promise<void>; loginPath: string; saving: boolean; error: string;
  clearError: () => void;
}) {
  const copy = accountMailCopy[lang];
  const [editing, setEditing] = useState(false);
  const [address, setAddress] = useState(email);
  const request = useEmailRequest(sentAt + 60000);
  const busy = saving || request.busy;
  function back() {
    if (busy) return;
    clearError();
    if (editing) { setAddress(email); setEditing(false); }
    else onBack();
  }
  useAndroidBackHandler(() => { back(); return true; });

  if (editing) return <AccountMailPanel lang={lang} onLanguage={onLanguage} back={back} title={copy.edit}
    actions={<form onSubmit={e => {
      e.preventDefault();
      if (!busy && address.trim().toLowerCase() !== email.toLowerCase()) void onChange(address.trim());
    }}>
      <label>{t("login_email_label",lang)}
        <input type="email" autoComplete="email" autoCapitalize="none" required className="input-field"
          value={address} disabled={busy} onChange={e => { setAddress(e.target.value); clearError(); }}/>
      </label>
      <p className={css.hint}>{copy.changeNote}</p>
      {error && <p role="alert" className={css.error}>{error}</p>}
      <button className={`btn-primary ${css.primary}`} type="submit"
        disabled={busy || !address.trim() || email.toLowerCase() === address.trim().toLowerCase()}>
        {saving ? t("signup_loading",lang) : copy.send}
      </button>
      <button type="button" className={css.secondary} onClick={back} disabled={busy}>{copy.cancel}</button>
    </form>}>
    <p>{copy.editHint}</p>
  </AccountMailPanel>;

  return <AccountMailPanel lang={lang} onLanguage={onLanguage} back={back} title={copy.check}
    actions={<>
      <p className={css.hint}>{copy.spam}</p>
      {request.error && <p role="alert" className={css.error}>{request.error}</p>}
      <SendButton lang={lang} request={request} onClick={() => void request.send(email, lang)}/>
      <div className={css.alternate}>
        <button type="button" className={css.secondary} onClick={() => setEditing(true)} disabled={busy}>{copy.edit}</button>
        <Link className={css.secondary} href={loginPath}>{t("login_btn",lang)}</Link>
      </div>
    </>}>
    <p dir="ltr" className={css.address}>{email}</p>
    <p role="status" className={request.sent ? css.sent : undefined}>{request.sent ? copy.resent : copy.sent}</p>
    <p>{copy.action}</p>
  </AccountMailPanel>;
}
