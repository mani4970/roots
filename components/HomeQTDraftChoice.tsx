"use client";

import { useRef, useState } from "react";
import { ChevronRight } from "lucide-react";
import QTDraftRestartConfirm from "./QTDraftRestartConfirm";

import { t, type Lang } from "@/lib/i18n";
import { usePrayerModalViewport } from "@/lib/usePrayerModalViewport";

export default function HomeQTDraftChoice({
  lang,
  deleting,
  onContinue,
  onStartNew,
  onClose,
}: {
  lang: Lang;
  deleting: boolean;
  onContinue: () => void;
  onStartNew: () => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [restart, setRestart] = useState(false);
  const backdropTapStart = useRef<{ x: number; y: number } | null>(null);
  // Home mounts this component only while the draft-choice popup is visible.
  usePrayerModalViewport(rootRef, true);

  return (
    <div
      ref={rootRef}
      className="home-qt-choice-backdrop"
      role={restart ? undefined : "dialog"}
      aria-modal={restart ? undefined : true}
      aria-labelledby={restart ? undefined : "home-qt-draft-choice-title"}
      aria-describedby={restart ? undefined : "home-qt-draft-choice-description"}
      onTouchMove={event => event.stopPropagation()}
      onPointerDown={(event) => {
        backdropTapStart.current = event.isPrimary && event.button === 0 && event.target === event.currentTarget
          ? { x: event.clientX, y: event.clientY }
          : null;
      }}
      onPointerCancel={() => { backdropTapStart.current = null; }}
      onClick={(event) => {
        const start = backdropTapStart.current;
        backdropTapStart.current = null;
        if (
          deleting ||
          !start ||
          event.target !== event.currentTarget ||
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10 ||
          document.elementFromPoint(event.clientX, event.clientY) !== event.currentTarget
        ) return;
        if (restart) setRestart(false);
        else onClose();
      }}
      style={{
        position: "fixed",
        insetInline: 0,
        top: "var(--prayer-visible-top, 0px)",
        height: "var(--prayer-visible-height, 100vh)",
        boxSizing: "border-box",
        zIndex: 120,
        background: "var(--overlay-sheet)",
        backdropFilter: "blur(6px)",
        WebkitBackdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "flex-end",
        justifyContent: "center",
        padding: 16,
        overscrollBehavior: "none",
      }}
    >
      <div
        className="roots-elevation-sheet"
        style={{
          width: "100%",
          maxWidth: 420,
          maxHeight: "100%",
          boxSizing: "border-box",
          overflowY: "auto",
          overscrollBehavior: "contain",
          touchAction: "pan-y",
          background: "var(--surface-card)",
          border: "1px solid var(--border)",
          borderRadius: 24,
          padding: 18,
          position: "relative",
        }}
      >
        {restart ? (
          <QTDraftRestartConfirm lang={lang} deleting={deleting}
            onCancel={() => setRestart(false)} onConfirm={onStartNew} />
        ) : (
          <>
            <div style={{ marginBottom: 10, paddingRight: 42 }}>
              <h2
                id="home-qt-draft-choice-title"
                style={{ fontSize: 18, fontWeight: 800, color: "var(--text)", lineHeight: 1.35, marginBottom: 6 }}
              >
                {t("qt_draft_title", lang)}
              </h2>
              <p
                id="home-qt-draft-choice-description"
                style={{ fontSize: 13, color: "var(--text3)", lineHeight: 1.6, whiteSpace: "pre-line" }}
              >
                {t("qt_draft_sub", lang)}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={deleting}
              aria-label={t("home_qt_choice_close", lang)}
              style={{
                position: "absolute",
                top: 14,
                right: 14,
                width: 28,
                height: 28,
                border: "none",
                background: "none",
                color: "var(--text3)",
                fontSize: 20,
                cursor: deleting ? "default" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                opacity: deleting ? 0.45 : 1,
              }}
            >
              ×
            </button>

            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
              <button
                type="button"
                onClick={onContinue}
                disabled={deleting}
                autoFocus
                className="btn-sage"
                style={{ width: "100%", minHeight: 48, opacity: deleting ? 0.55 : 1 }}
              >
                {t("qt_draft_continue", lang)}
                <ChevronRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => setRestart(true)}
                disabled={deleting}
                className="btn-outline"
                style={{ width: "100%", minHeight: 48, opacity: deleting ? 0.65 : 1 }}
              >
                {t("qt_draft_new", lang)}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
