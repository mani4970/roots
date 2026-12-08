"use client";

import { useEffect, useId, useRef } from "react";
import { Wrench, X } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { getMaintenanceAnnouncementContent } from "@/lib/maintenanceAnnouncement";

export default function MaintenanceAnnouncementPopup({ show, lang, onClose }: {
  show: boolean;
  lang: Lang;
  onClose: () => void;
}) {
  const id = useId();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!show) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => confirmButtonRef.current?.focus({ preventScroll: true }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const buttons = [closeButtonRef.current, confirmButtonRef.current]
        .filter((button): button is HTMLButtonElement => button !== null);
      if (!buttons.length) return;
      event.preventDefault();
      const index = buttons.findIndex(button => button === document.activeElement);
      const next = event.shiftKey
        ? (index <= 0 ? buttons.length - 1 : index - 1)
        : (index < 0 || index === buttons.length - 1 ? 0 : index + 1);
      buttons[next]?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [show]);

  if (!show) return null;
  const copy = getMaintenanceAnnouncementContent(lang);

  return (
    <div
      role="presentation"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      style={{
        position: "fixed", inset: 0, zIndex: 275, boxSizing: "border-box",
        display: "flex", alignItems: "center", justifyContent: "center",
        padding: "calc(16px + env(safe-area-inset-top, 0px)) 18px calc(16px + env(safe-area-inset-bottom, 0px))",
        background: "var(--overlay-modal)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-schedule ${id}-body`}
        className="roots-elevation-modal"
        style={{
          position: "relative", boxSizing: "border-box", width: "100%", maxWidth: 400,
          maxHeight: "100%", overflowY: "auto", overscrollBehavior: "contain",
          borderRadius: 28, border: "1px solid var(--border)",
          background: "var(--surface-card)", padding: "28px 22px 22px", textAlign: "center",
        }}
      >
        <button
          ref={closeButtonRef}
          type="button"
          aria-label={copy.close}
          onClick={onClose}
          style={{
            position: "absolute", top: 8, right: 8, width: 44, height: 44,
            display: "flex", alignItems: "center", justifyContent: "center",
            border: 0, borderRadius: 12, background: "transparent", color: "var(--text-muted-readable)",
            outlineOffset: 2,
          }}
        >
          <X size={23} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <div
          aria-hidden="true"
          style={{
            width: 72, height: 72, margin: "0 auto 18px", borderRadius: "50%",
            display: "flex", alignItems: "center", justifyContent: "center",
            background: "var(--surface-sage-selected)", color: "var(--sage-dark)",
          }}
        >
          <Wrench size={36} strokeWidth={1.9} />
        </div>

        <h2 id={`${id}-title`} style={{
          margin: "0 0 22px", fontSize: "clamp(20px, 5.5vw, 25px)", fontWeight: 900,
          lineHeight: 1.4, color: "var(--text)", wordBreak: "keep-all", overflowWrap: "anywhere",
        }}>
          {copy.title}
        </h2>

        <div id={`${id}-schedule`} style={{
          marginBottom: 22, padding: "16px 10px", borderRadius: 20,
          background: "var(--surface-sage-subtle)", color: "var(--sage-dark)",
        }}>
          <p style={{
            margin: "0 0 6px", fontSize: "clamp(15px, 4.5vw, 19px)", fontWeight: 700,
            lineHeight: 1.5, wordBreak: "keep-all", overflowWrap: "anywhere",
          }}>
            {copy.date}
          </p>
          <p style={{
            margin: 0, fontSize: "clamp(28px, 8.5vw, 38px)", fontWeight: 800,
            lineHeight: 1.25, letterSpacing: "-.025em", fontVariantNumeric: "tabular-nums",
          }}>
            {copy.time}
          </p>
        </div>

        <p id={`${id}-body`} style={{
          margin: "0 0 24px", color: "var(--text)", fontSize: 15, lineHeight: 1.65,
          wordBreak: "keep-all", overflowWrap: "anywhere",
        }}>
          {copy.body}
        </p>

        <button
          ref={confirmButtonRef}
          type="button"
          onClick={onClose}
          className="btn-sage"
          style={{
            width: "100%", minHeight: 48, borderRadius: 14, fontSize: 16,
            background: "var(--sage-action)", color: "var(--on-sage-action)", outlineOffset: 3,
          }}
        >
          {copy.confirm}
        </button>
      </div>
    </div>
  );
}
