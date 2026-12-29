"use client";

import type { MonthlyBadgeDefinition } from "@/lib/monthlyBadges";
import { getMonthlyBadgeText } from "@/lib/monthlyBadgeText";
import { useLang } from "@/lib/useLang";
import styles from "./MonthlyBadgeAwardPopup.module.css";

type MonthlyBadgeAwardPopupProps = {
  badge: MonthlyBadgeDefinition | null;
  show: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

const MONTH_LOCALE = {
  ko: "ko-KR",
  en: "en-US",
  de: "de-DE",
  fr: "fr-FR",
  es: "es-ES",
} as const;

export default function MonthlyBadgeAwardPopup({
  badge,
  show,
  onConfirm,
  onClose,
}: MonthlyBadgeAwardPopupProps) {
  const lang = useLang();
  if (!show || !badge) return null;

  const copy = getMonthlyBadgeText(lang);
  const monthLabel = new Date(badge.year, badge.month - 1, 1).toLocaleDateString(
    MONTH_LOCALE[lang],
    { month: "long" },
  );

  return (
    <div
      role="presentation"
      className={styles.overlay}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 274,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(26,28,30,.82)",
        backdropFilter: "blur(9px)",
        WebkitBackdropFilter: "blur(9px)",
      }}
    >
      <div
        role="dialog"
        className={styles.card}
        aria-modal="true"
        aria-label={copy.awardBadgeAlt(monthLabel)}
        aria-describedby="monthly-badge-award-body"
        style={{
          width: "100%",
          borderRadius: 28,
          border: "1px solid var(--border-gold-soft)",
          background: "var(--bg2)",
          boxShadow: "0 22px 68px rgba(0,0,0,.34)",
          textAlign: "center",
        }}
      >
        <div className={styles.art}>
          <img
            src={badge.image}
            alt={copy.awardBadgeAlt(monthLabel)}
            style={{ width: "100%", height: "100%", objectFit: "contain" }}
          />
        </div>

        <div
          className={styles.message}
          style={{
            borderRadius: 17,
            border: "1px solid var(--border-sage-soft)",
            background: "var(--surface-sage-subtle)",
          }}
        >
          <p
            id="monthly-badge-award-body"
            style={{
              margin: 0,
              textWrap: "balance",
              color: "var(--text2)",
              fontSize: 13.5,
              fontWeight: 700,
              wordBreak: "keep-all",
            }}
          >
            {copy.awardBody(monthLabel)}
          </p>
        </div>

        <div style={{ display: "flex", gap: 9 }}>
          <button
            type="button"
            onClick={onClose}
            className="btn-outline"
            style={{ flex: 1, minWidth: 0, minHeight: 46, fontSize: 13 }}
          >
            {copy.awardClose}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="btn-sage"
            style={{ flex: 1, minWidth: 0, minHeight: 46, fontSize: 13 }}
          >
            {copy.awardConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
