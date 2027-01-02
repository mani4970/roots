"use client";

import { useEffect, useId, useRef } from "react";
import { Loader2 } from "lucide-react";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import { t, type Lang } from "@/lib/i18n";
import { qtFlowCopy } from "@/lib/qtFlowCopy";

export default function QTDraftRestartConfirm({ lang, deleting, onCancel, onConfirm }: {
  lang: Lang;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const id = useId();
  useAndroidBackHandler(() => {
    if (!deleting) onCancel();
    return true;
  });

  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!deleting) cancelRef.current?.focus({ preventScroll: true });
  }, [deleting]);

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby={id} aria-describedby={id + "-warning"}
      aria-busy={deleting} style={{ textAlign: "center" }}
      onKeyDown={event => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (!deleting) onCancel();
        }
        if (event.key === "Tab") {
          event.preventDefault();
          const buttons = event.currentTarget.querySelectorAll("button");
          buttons[event.target === buttons[0] ? 1 : 0]?.focus();
        }
      }}>
      <h2 id={id} style={{ color: "var(--text)", fontSize: 17, fontWeight: 800, lineHeight: 1.4 }}>
        {qtFlowCopy("restartDraftTitle", lang)}
      </h2>
      <p id={id + "-warning"} style={{ color: "var(--text-muted-readable)", fontSize: 14, lineHeight: 1.55, margin: "8px 0 20px" }}>
        {qtFlowCopy("restartDraftWarning", lang)}
      </p>
      {/* Keep Cancel under the original restart button so a repeated tap is safe. */}
      <div style={{ display: "grid", gap: 16 }}>
        <button type="button" className="btn-outline" disabled={deleting} onClick={onConfirm}
          aria-label={qtFlowCopy("restartDraftAction", lang)} style={{ minHeight: 48, padding: "10px 6px" }}>
          {deleting ? <Loader2 className="spin" size={18} aria-hidden="true" />
            : qtFlowCopy("restartDraftAction", lang)}
        </button>
        <button ref={cancelRef} type="button" className="btn-sage" disabled={deleting} onClick={onCancel}
          style={{ minHeight: 48, padding: "10px 6px" }}>{t("cancel", lang)}</button>
      </div>
    </div>
  );
}
