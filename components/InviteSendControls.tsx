"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Copy, Globe, Share2 } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { INVITE_LANDING_LANG_OPTIONS } from "@/lib/inviteLandingText";
import { canShareKakaoInvite, prepareKakaoInvite, shareKakaoInvite } from "@/lib/kakaoInvite";
import type { shareInvite } from "@/lib/nativeShare";
import styles from "./InviteSendControls.module.css";

const labels = {
  ko: {
    language: "초대장 언어", kakao: "카카오톡으로 초대",
    share: "초대하기 · WhatsApp, 문자 등으로 공유",
    retry: "카카오톡을 열 수 없어요. ‘초대하기’나 ‘링크 복사’를 이용해 주세요.",
  },
  en: {
    language: "Invite language", kakao: "Invite via KakaoTalk",
    share: "Invite via WhatsApp, text message or another app",
    retry: "Couldn’t open KakaoTalk. Use Invite or Copy link.",
  },
  de: {
    language: "Einladungssprache", kakao: "Per KakaoTalk einladen",
    share: "Über WhatsApp, SMS oder andere Apps einladen",
    retry: "KakaoTalk konnte nicht geöffnet werden. Nutze „Einladen“ oder „Link kopieren“.",
  },
  fr: {
    language: "Langue de l’invitation", kakao: "Inviter via KakaoTalk",
    share: "Inviter via WhatsApp, SMS ou une autre application",
    retry: "Impossible d’ouvrir KakaoTalk. Utilisez « Inviter » ou « Copier le lien ».",
  },
  es: {
    language: "Idioma de invitación", kakao: "Invitar por KakaoTalk",
    share: "Invitar por WhatsApp, SMS u otra aplicación",
    retry: "No se pudo abrir KakaoTalk. Usa «Invitar» o «Copiar enlace».",
  },
} satisfies Record<Lang, Record<"language" | "kakao" | "share" | "retry", string>>;

const appLabels = {
  ko: ["다른 앱으로 공유", "카카오톡을 열 수 없어요. 다른 앱으로 공유하거나 링크를 복사해 주세요.", "링크를 복사하지 못했어요. 다른 앱으로 공유해 주세요."],
  en: ["Share via another app", "Couldn’t open KakaoTalk. Share via another app or copy the link.", "Couldn’t copy the link. Try sharing via another app."],
  de: ["Über andere Apps teilen", "KakaoTalk konnte nicht geöffnet werden. Teile die Einladung über eine andere App oder kopiere den Link.", "Link nicht kopiert. Teile die Einladung über eine andere App."],
  fr: ["Partager via une autre appli", "Impossible d’ouvrir KakaoTalk. Utilisez une autre appli ou copiez le lien.", "Impossible de copier le lien. Utilisez une autre appli."],
  es: ["Compartir con otra app", "No se pudo abrir KakaoTalk. Usa otra app o copia el enlace.", "No se pudo copiar el enlace. Usa otra app."],
} as const satisfies Record<Lang, readonly [string, string, string]>;

type Action = "kakao" | "share" | "copy";

type Props = {
  lang: Lang;
  onShare: (language: Lang) => ReturnType<typeof shareInvite>;
  onCopy: (language: Lang) => Promise<boolean>;
  onCopiedChange: (copied: boolean, source?: "copy" | "share") => void;
} & (
  | { kind: "app"; close: () => void }
  | { kind: "companion"; id: string; name: string; desktopLink?: (language: Lang) => string }
  | { kind: "group"; id: string; name: string; open: boolean; close: () => void }
);

function ShareIcons() {
  return (
    <span className={styles.icons} aria-hidden="true">
      <img src="/share/whatsapp.svg" width={20} height={20} alt="" />
      <span className={styles.sms}>
        <svg viewBox="0 0 40 40" width={15} height={15}>
          <path fill="white" d="M20 3.8C9.4 3.8 2 10.1 2 18.9c0 5 2.8 9 7.6 12.1l-2.1 5.2c-.3.8.4 1.2 1.2.9l8.4-3.5c1 .1 2 .2 3 .2 10.3 0 17.9-6.2 17.9-14.9S30.4 3.8 20 3.8Z" />
          <g fill="#307ffa">
            <circle cx="12" cy="19" r="2" /><circle cx="20" cy="19" r="2" /><circle cx="28" cy="19" r="2" />
          </g>
        </svg>
      </span>
    </span>
  );
}

// Short landscape screens and zoomed iPad windows may not fit the menu below
// the trigger. Keep the menu in the existing outside-press / Android back scope.
function useGroupMenuPosition(open: boolean, failure: Action | null, language: Lang, lang: Lang) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    const anchor = panel?.parentElement;
    if (!open || !panel || !anchor) return;
    const column = panel.closest(".community-split-detail");
    const nav = document.querySelector(".bottom-nav");
    let lastHeight = 0;

    function place() {
      if (!panel || !anchor) return;
      const rect = anchor.getBoundingClientRect();
      const bounds = column?.getBoundingClientRect();
      const navRect = nav?.getBoundingClientRect();
      const bottomBar = navRect && navRect.width > navRect.height && navRect.height > 0;
      const top = Math.max(bounds?.top ?? 0, 0) + 6;
      const bottom = Math.min(window.innerHeight, bounds?.bottom ?? Infinity, bottomBar ? navRect.top : Infinity) - 6;
      const scale = rect.width / anchor.offsetWidth || 1;
      const space = Math.max(100, (bottom - top) / scale);
      panel.style.maxHeight = `${space}px`;
      const menuHeight = panel.offsetHeight;
      const height = menuHeight * scale;
      const below = rect.bottom + 6 * scale;
      const beside = below + height > bottom && rect.left - (bounds?.left ?? 0) >= (panel.offsetWidth + 8) * scale;
      const y = Math.max(top, Math.min(below, bottom - height));
      panel.style.right = beside ? "calc(100% + 6px)" : "0";
      panel.style.top = `${(y - rect.top) / scale}px`;
      // Reveal the notice on failure or rotation, without fighting manual scrolling.
      if (failure && lastHeight !== menuHeight) panel.scrollTop = panel.scrollHeight;
      lastHeight = menuHeight;
    }

    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(panel);
    observer?.observe(anchor);
    if (nav) observer?.observe(nav);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [open, failure, language, lang]);
  return ref;
}

export default function InviteSendControls(props: Props) {
  const { kind, lang } = props;
  const id = props.kind === "app" ? null : props.id;
  const visible = props.kind !== "group" || props.open;
  // Only the outgoing invitation uses this selection. Never write app settings.
  const [choice, setChoice] = useState<Lang | null>(null);
  const language = choice ?? lang;
  const copy = labels[lang];
  const pending = useRef<{ action: Action; controller: AbortController } | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [failure, setFailure] = useState<Action | null>(null);
  const menuRef = useGroupMenuPosition(kind === "group" && visible, failure, language, lang);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    // On a short phone screen the fixed bottom bar can cover the entire notice.
    const notice = noticeRef.current;
    if (kind === "app" && failure && notice) {
      // Short landscape windows may need to reveal a multi-line fallback inside the dialog.
      notice.scrollIntoView({ block: "nearest" });
      return;
    }
    if (kind !== "companion" || !failure || !notice) return;
    const revealNotice = () => {
      const nav = document.querySelector(".bottom-nav")?.getBoundingClientRect();
      if (nav && nav.width > nav.height && nav.height > 0) {
        const overlap = notice.getBoundingClientRect().bottom - nav.top;
        if (overlap > 0) window.scrollBy(0, overlap + 8);
      } else {
        notice.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    };
    const onResize = () => {
      // Do not jump back to an invitation the user has scrolled past.
      const card = notice.parentElement?.getBoundingClientRect();
      if (card && card.bottom > 0 && card.top < window.innerHeight) revealNotice();
    };
    revealNotice();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [failure, kind]);
  const kakao = visible && canShareKakaoInvite();
  useEffect(() => {
    if (kakao) prepareKakaoInvite();
  }, [kakao]);

  // Ignore late results after switching invitations or leaving the menu.
  useLayoutEffect(() => {
    setBusy(null);
    setFailure(null);
    return () => {
      pending.current?.controller.abort();
      pending.current = null;
    };
  }, [visible, id, language]);
  if (!visible) return null;

  function cancelPending() {
    pending.current?.controller.abort();
    pending.current = null;
    setBusy(null);
    setFailure(null);
  }

  async function send(action: Action) {
    if (pending.current?.action === action) return;
    pending.current?.controller.abort();
    const request = { action, controller: new AbortController() };
    const { signal } = request.controller;
    pending.current = request;
    setBusy(action);
    setFailure(null);
    props.onCopiedChange(false);
    try {
      if (action === "kakao") {
        const result = await shareKakaoInvite(props.kind === "app"
          ? { kind: "app", lang: language }
          : { kind: props.kind, id: props.id, name: props.name, lang: language }, signal);
        if (signal.aborted || result === "cancelled") return;
        if (result !== "opened") {
          setFailure(action);
          return;
        }
      } else {
        // Call synchronously from the click so the clipboard keeps the user gesture.
        const result = action === "copy"
          ? (await props.onCopy(language) ? "copied" : "failed")
          : await props.onShare(language);
        if (signal.aborted) return;
        if (result === "failed") {
          setFailure(action);
          return;
        }
        if (result === "cancelled" && kind === "app") return;
        if (result === "copied") props.onCopiedChange(true, action);
      }
      if (props.kind === "group" || props.kind === "app") props.close();
    } catch {
      if (!signal.aborted) setFailure(action);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(null);
      }
    }
  }

  const copyLabel = t("community_copy_link", lang);
  const copyAction = (header: boolean) => (
    <button
      type="button" className={header ? styles.headerCopy : styles.copy}
      onClick={() => send("copy")} disabled={busy === "copy"} aria-busy={busy === "copy"}
      aria-label={copyLabel} title={copyLabel}
    >
      <Copy size={15} />{(header || kind !== "companion") && copyLabel}
    </button>
  );

  const languagePicker = (
    <label className={styles.language}>
      <span>{copy.language}</span>
      <span className={styles.chip}>
        <Globe size={14} />
        {INVITE_LANDING_LANG_OPTIONS.find(option => option.value === language)?.label}
        <ChevronDown size={12} />
        <select
          aria-label={copy.language} value={language}
          onChange={event => {
            cancelPending();
            setChoice(event.currentTarget.value as Lang);
          }}
        >
          {INVITE_LANDING_LANG_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </span>
    </label>
  );

  const actions = (
    <>
      {kakao && (
        <button type="button" className={styles.talk} onClick={() => send("kakao")} disabled={busy === "kakao"} aria-busy={busy === "kakao"}>
          <img src="/share/kakaotalk.svg" width={22} height={22} alt="" />
          <span>{copy.kakao}</span>
        </button>
      )}
      <button type="button" className={styles.share} onClick={() => send("share")} aria-label={kind === "app" ? appLabels[lang][0] : copy.share}
        disabled={busy === "share"} aria-busy={busy === "share"}>
        <Share2 size={15} />{kind === "app" ? <span>{appLabels[lang][0]}</span> : t("companions_invite_share", lang)}
        <ShareIcons />
      </button>
      {copyAction(false)}
    </>
  );
  const error = failure && (
    <p ref={noticeRef} className={styles.error} role="status">
      {kind === "app" && failure !== "share"
        ? appLabels[lang][failure === "kakao" ? 1 : 2]
        : failure === "kakao" ? copy.retry : t(failure === "copy" ? "invite_copy_failed" : "invite_share_failed", lang)}
    </p>
  );

  if (props.kind === "app") {
    return (
      <div className={styles.profile} lang={lang}>
        {languagePicker}
        {actions}
        {error}
      </div>
    );
  }
  if (props.kind === "group") {
    return (
      <div
        ref={menuRef} className={styles.menu} lang={lang} role="group" aria-label={t("community_invite", lang)}
        onKeyDown={event => { if (event.key === "Escape") props.close(); }}
      >
        {languagePicker}
        {actions}
        {error}
      </div>
    );
  }
  return (
    <div className={`card ${styles.card}`} data-kakao={kakao} lang={lang}>
      <div className={styles.heading}>
        <h3>{t("companions_invite_title", lang)}</h3>
        {copyAction(true)}
      </div>
      {languagePicker}
      {props.desktopLink && (
        <input
          className={styles.link} aria-label={t("companions_invite_title", lang)}
          readOnly value={props.desktopLink(language)} onFocus={event => event.currentTarget.select()}
        />
      )}
      <div className={styles.buttons}>{actions}</div>
      {error}
    </div>
  );
}
