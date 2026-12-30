"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Copy, Globe, Share2 } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import { INVITE_LANDING_LANG_OPTIONS } from "@/lib/inviteLandingText";
import { canShareKakaoInvite, prepareKakaoInvite, shareKakaoInvite } from "@/lib/kakaoInvite";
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

type Props = {
  id: string;
  name: string;
  lang: Lang;
  onShare: (language: Lang) => void;
  onCopy: (language: Lang) => void;
} & (
  | { kind: "companion"; desktopLink?: (language: Lang) => string }
  | { kind: "group"; open: boolean; close: () => void }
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
function useGroupMenuPosition(open: boolean, failed: boolean, language: Lang, lang: Lang) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    const anchor = panel?.parentElement;
    if (!open || !panel || !anchor) return;
    const column = panel.closest(".community-split-detail");
    const nav = document.querySelector(".bottom-nav");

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
      const height = panel.offsetHeight * scale;
      const below = rect.bottom + 6 * scale;
      const beside = below + height > bottom && rect.left - (bounds?.left ?? 0) >= (panel.offsetWidth + 8) * scale;
      const y = Math.max(top, Math.min(below, bottom - height));
      panel.style.right = beside ? "calc(100% + 6px)" : "0";
      panel.style.top = `${(y - rect.top) / scale}px`;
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
  }, [open, failed, language, lang]);
  return ref;
}

export default function InviteSendControls(props: Props) {
  const { kind, id, name, lang } = props;
  const visible = kind === "companion" || props.open;
  // Only the outgoing invitation uses this selection. Never write app settings.
  const [choice, setChoice] = useState<Lang | null>(null);
  const language = choice ?? lang;
  const copy = labels[lang];
  const pending = useRef<AbortController | null>(null);
  const [sharing, setSharing] = useState(false);
  const [failed, setFailed] = useState(false);
  const menuRef = useGroupMenuPosition(kind === "group" && visible, failed, language, lang);
  const kakao = visible && canShareKakaoInvite();
  useEffect(() => {
    if (kakao) prepareKakaoInvite();
  }, [kakao]);

  // Never let a delayed SDK load open KakaoTalk after the user chose another
  // destination, changed the invitation language, or left the menu/page.
  useLayoutEffect(() => {
    setSharing(false);
    setFailed(false);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [visible, id, language]);
  if (!visible) return null;

  function cancelPending() {
    pending.current?.abort();
    pending.current = null;
    setSharing(false);
    setFailed(false);
  }

  async function sendKakao() {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setSharing(true);
    setFailed(false);
    try {
      const result = await shareKakaoInvite({ kind, id, name, lang: language }, request.signal);
      if (request.signal.aborted || result === "cancelled") return;
      if (result === "opened") {
        if (props.kind === "group") props.close();
      } else {
        setFailed(true);
      }
    } catch {
      if (!request.signal.aborted) setFailed(true);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setSharing(false);
      }
    }
  }

  function sendExisting(method: "share" | "copy") {
    cancelPending();
    if (props.kind === "group") props.close();
    if (method === "share") props.onShare(language);
    else props.onCopy(language);
  }

  const copyLabel = t("community_copy_link", lang);
  const copyAction = (header: boolean) => (
    <button
      type="button" className={header ? styles.headerCopy : styles.copy}
      onClick={() => sendExisting("copy")}
      aria-label={copyLabel} title={copyLabel}
    >
      <Copy size={15} />{(header || kind === "group") && copyLabel}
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
        <button type="button" className={styles.talk} onClick={sendKakao} disabled={sharing} aria-busy={sharing}>
          <img src="/share/kakaotalk.svg" width={22} height={22} alt="" />
          <span>{copy.kakao}</span>
        </button>
      )}
      <button type="button" className={styles.share} onClick={() => sendExisting("share")} aria-label={copy.share}>
        <Share2 size={15} />{t("companions_invite_share", lang)}
        <ShareIcons />
      </button>
      {copyAction(false)}
    </>
  );
  const error = failed && <p className={styles.error} role="status">{copy.retry}</p>;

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
