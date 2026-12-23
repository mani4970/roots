"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { Lang } from "@/lib/i18n";
import styles from "./PersonalNoticeDialog.module.css";

type Props = {
  lang: Lang;
  notice: {
    id: string;
    kind: "notice" | "warning";
    warningLevel: 1 | 2 | 3 | null;
    title: string;
    body: string;
  };
  busy: boolean;
  error: boolean;
  onConfirm: () => void;
  cardRef: RefObject<HTMLDivElement>;
  buttonRef: RefObject<HTMLButtonElement>;
};

type Labels = {
  from: string;
  notice: string;
  warnings: Record<1 | 2 | 3, string>;
  confirm: string;
  saving: string;
  failed: string;
  retry: string;
};

const COPY: Record<Lang, Labels> = {
  ko: {
    from: "루츠 운영팀", notice: "일반 안내",
    warnings: { 1: "1차 경고", 2: "2차 경고", 3: "최종 경고" },
    confirm: "확인했습니다", saving: "저장 중…",
    failed: "확인 기록을 저장하지 못했어요.", retry: "다시 시도",
  },
  en: {
    from: "Roots Team", notice: "Notice",
    warnings: { 1: "First warning", 2: "Second warning", 3: "Final warning" },
    confirm: "I’ve read this", saving: "Saving…",
    failed: "We couldn’t save your confirmation.", retry: "Try again",
  },
  de: {
    from: "Roots-Team", notice: "Hinweis",
    warnings: { 1: "Erste Verwarnung", 2: "Zweite Verwarnung", 3: "Letzte Verwarnung" },
    confirm: "Zur Kenntnis genommen", saving: "Wird gespeichert…",
    failed: "Deine Bestätigung konnte nicht gespeichert werden.", retry: "Erneut versuchen",
  },
  fr: {
    from: "Équipe Roots", notice: "Information",
    warnings: { 1: "Premier avertissement", 2: "Deuxième avertissement", 3: "Dernier avertissement" },
    confirm: "J’ai lu ce message", saving: "Enregistrement…",
    failed: "Impossible d’enregistrer ta confirmation.", retry: "Réessayer",
  },
  es: {
    from: "Equipo de Roots", notice: "Aviso",
    warnings: { 1: "Primera advertencia", 2: "Segunda advertencia", 3: "Última advertencia" },
    confirm: "He leído el mensaje", saving: "Guardando…",
    failed: "No pudimos guardar tu confirmación.", retry: "Volver a intentar",
  },
};

function NoticeIcon({ warning }: { warning: boolean }) {
  return (
    <svg aria-hidden="true" focusable="false" className={styles.icon} width="92" height="80"
      viewBox="0 0 46 40" shapeRendering="crispEdges">
      {warning ? (
        <g>
          <path fill="#713A24" d="M21 1H25V2H28V3H30V4H33V5H37V6H41V20H40V23H39V25H38V27H37V28H36V30H34V31H33V32H31V33H30V34H28V35H27V36H25V37H24V38H22V37H21V36H19V35H18V34H16V33H15V32H13V31H12V30H10V28H9V27H8V25H7V23H6V20H5V6H9V5H13V4H16V3H18V2H21Z" />
          <path fill="#E48B37" d="M21 3H25V4H28V5H30V6H33V7H37V8H39V20H38V23H37V25H36V26H35V27H34V28H33V29H32V30H30V31H29V32H27V33H26V34H24V35H22V34H20V33H19V32H17V31H16V30H14V29H13V28H12V27H11V26H10V25H9V23H8V20H7V8H9V7H13V6H16V5H18V4H21Z" />
          <path fill="#FFD577" d="M21 3H25V4H28V5H30V6H33V7H37V8H39V10H36V9H32V8H30V7H27V6H25V5H22V10H11V18H8V20H7V8H9V7H13V6H16V5H18V4H21Z" />
          <path fill="#FFECB0" d="M8 9H11V8H14V7H17V6H19V5H22V4H25V5H23V6H20V7H18V8H15V9H12V10H9V15H8Z" />
          <path fill="#FFB747" d="M8 20H13V25H23V35H22V34H20V33H19V32H17V31H16V30H14V29H13V28H12V27H11V26H10V25H9V23H8Z" />
          <path fill="#AA502A" d="M21 6H25V7H28V8H30V9H33V10H37V20H36V22H35V24H34V25H33V26H32V27H31V28H29V29H28V30H26V31H25V32H21V31H20V30H18V29H17V28H15V27H14V26H13V25H12V24H11V22H10V20H9V10H13V9H16V8H18V7H21Z" />
          <path fill="#C55D32" d="M21 7H25V8H28V9H30V10H33V11H36V19H35V22H34V23H33V24H32V25H31V26H30V27H28V28H27V29H25V30H24V31H22V30H21V29H19V28H18V27H16V26H15V25H14V24H13V23H12V22H11V19H10V11H13V10H16V9H18V8H21Z" />
          <path fill="#EC8243" d="M21 7H23V31H22V30H21V29H19V28H18V27H16V26H15V25H14V24H13V23H12V22H11V19H10V11H13V10H16V9H18V8H21Z" />
          <path fill="#F89454" d="M21 8H23V10H21V11H19V12H17V13H15V14H13V15H12V19H11V12H14V11H17V10H19V9H21Z" />
          <path fill="#A34629" d="M20 12H21V11H26V12H27V17H26V22H21V18H20ZM21 24H26V28H21Z" />
          <path fill="#FFF7DF" d="M20 11H21V10H25V11H26V15H25V20H21V15H20ZM21 22H25V26H21Z" />
          <path fill="#FFE6AF" d="M24 11h1v8h-1Z" />
          <path fill="#FFE6AF" d="M21 25h4v1h-4Z" />
          <path fill="#FFE6AF" d="M24 22h1v3h-1Z" />
        </g>
      ) : (
        <g>
          <path fill="#614934" d="M10 1H29V2H31V4H33V6H35V8H37V10H38V36H37V38H35V39H10V38H8V36H7V4H8V2H10Z" />
          <path fill="#d9ab70" d="M10 3H28V5H30V7H32V9H34V11H36V36H35V37H10V36H9V4H10Z" />
          <path fill="#f3d9a5" d="M10 3H28V6H30V8H32V10H35V34H34V36H10V35H9V4H10Z" />
          <path fill="#fff7dc" d="M10 3H27V8H28V10H32V12H34V34H10Z" />
          <path fill="#fffdf2" d="M10 3H27V5H12V33H10Z" />
          <path fill="#fbeac2" d="M12 32H34V34H10V33H12ZM30 12H34V32H33V13H30Z" />
          <path fill="#eac68b" d="M25 4H28V9H34V13H28V12H26V11H25Z" />
          <path fill="#755435" d="M26 2H29V3H28V9H36V11H28V10H26Z" />
          <path fill="#ffda81" d="M28 3H29V5H31V7H33V9H28Z" />
          <path fill="#fff1bd" d="M28 4H29V6H30V8H28Z" />
          <path fill="#719062" d="M14 9H22V11H14ZM14 15H31V17H14ZM14 20H31V22H14ZM14 25H25V27H14Z" />
          <path fill="#526f4c" d="M14 10H22V11H14ZM14 16H31V17H14ZM14 21H31V22H14ZM14 26H25V27H14Z" />
          <path fill="#e8d7aa" d="M14 11H22V12H14ZM14 17H31V18H14ZM14 22H31V23H14ZM14 27H25V28H14Z" />
        </g>
      )}
    </svg>
  );
}

export default function PersonalNoticeDialog({
  lang, notice, busy, error, onConfirm, cardRef, buttonRef,
}: Props) {
  const copy = COPY[lang];
  const warning = notice.kind === "warning";
  const label = warning ? copy.warnings[notice.warningLevel ?? 1] : copy.notice;
  const messageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const card = cardRef.current;
    const message = messageRef.current;
    const button = buttonRef.current;
    if (!card || !message || !button) return;
    const previous = document.activeElement;
    const focusReading = () => message.focus({ preventScroll: true });
    const anotherModal = (target: EventTarget | null) =>
      target instanceof Element && !card.contains(target) && !!target.closest('[aria-modal="true"]');

    // Focus the message first. A key held from the previous popup must not
    // acknowledge this notice. Leave higher-priority system dialogs alone.
    message.scrollTop = 0;
    if (!anotherModal(previous)) focusReading();
    const onKey = (event: KeyboardEvent) => {
      if (anotherModal(event.target)) return;
      if (event.key === "Escape" || (event.repeat && (event.key === "Enter" || event.key === " "))) {
        event.preventDefault();
        event.stopImmediatePropagation();
      } else if (event.key === "Tab") {
        event.preventDefault();
        if (button.disabled || (document.activeElement === button && message.scrollHeight > message.clientHeight)) {
          focusReading();
        } else {
          button.focus({ preventScroll: true });
        }
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !card.contains(event.target) && !anotherModal(event.target)) {
        focusReading();
      }
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus);
      if (previous instanceof HTMLElement && previous.isConnected &&
        (document.activeElement === document.body || card.contains(document.activeElement))) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [notice.id, cardRef, buttonRef]);

  return (
    <div data-personal-notice="true" className={styles.overlay} lang={lang}>
      <div ref={cardRef} id="personal-notice-dialog" role="alertdialog" aria-modal="true"
        aria-labelledby="personal-notice-label personal-notice-title"
        aria-describedby="personal-notice-body"
        className={warning ? `${styles.card} ${styles.warning}` : styles.card}>
        <NoticeIcon warning={warning} />
        <div className={styles.message} tabIndex={-1} ref={messageRef}>
          <div className={styles.label} id="personal-notice-label">
            <span>{copy.from}</span><i aria-hidden="true" /><strong>{label}</strong>
          </div>
          <h2 id="personal-notice-title">{notice.title}</h2>
          <div className={styles.body} id="personal-notice-body">
            {notice.body.split(/\r?\n+/).map((line, index) => <p key={index}>{line}</p>)}
          </div>
        </div>
        <div className={styles.actions}>
          {error && !busy && <div role="alert" className={styles.error}>{copy.failed}</div>}
          <button ref={buttonRef} type="button" className={styles.confirm} disabled={busy}
            aria-busy={busy} onClick={onConfirm}>
            {busy ? copy.saving : error ? copy.retry : copy.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
