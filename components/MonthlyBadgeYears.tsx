"use client";

import { t, type Lang } from "@/lib/i18n";
import {
  getVisibleMonthlyBadges, getMonthlyBadgePreviewDefinitions, getMonthlyBadgeStatus,
  type MonthlyBadgeCompletionRecord, type MonthlyBadgeDefinition, type MonthlyBadgeStatus,
} from "@/lib/monthlyBadges";
import { getMonthlyBadgeText } from "@/lib/monthlyBadgeText";
import styles from "./MonthlyBadgeYears.module.css";

type Props = {
  lang: Lang;
  now: Date;
  records: readonly MonthlyBadgeCompletionRecord[] | null;
  loading: boolean;
  variant: "preview" | "gallery";
  textSize?: (size: number) => number;
  onViewAll?: () => void;
};

const LOCALES = { ko: "ko-KR", en: "en-US", de: "de-DE", fr: "fr-FR", es: "es-ES" } as const;
const MYSTERY_IMAGE = "/images/badges/spirit-fruit-locked-question.webp";

export default function MonthlyBadgeYears({ lang, now, records, loading, variant, textSize = size => size, onViewAll }: Props) {
  const copy = getMonthlyBadgeText(lang);
  const visible = getVisibleMonthlyBadges(now);
  const years = [...new Set(visible.map(badge => badge.year))].sort((a, b) => b - a);
  const currentYear = now.getFullYear();
  const multipleYears = years.length > 1;
  const gallery = variant === "gallery";
  const displayedYears = gallery ? years : years.filter(year => year === currentYear);
  const statusOf = (badge: MonthlyBadgeDefinition): MonthlyBadgeStatus => records
    ? getMonthlyBadgeStatus(badge, records, now) : "mystery";
  const count = (badges: readonly MonthlyBadgeDefinition[]) => badges.filter(badge => statusOf(badge) === "earned").length;
  const label = (year: number) => new Date(year, 0, 1).toLocaleDateString(LOCALES[lang], { year: "numeric" });

  function grid(badges: readonly MonthlyBadgeDefinition[]) {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", columnGap: 8, rowGap: gallery ? 16 : 8 }}>
        {badges.map(badge => {
          const status = statusOf(badge);
          const monthLabel = new Date(badge.year, badge.month - 1, 1).toLocaleDateString(LOCALES[lang], { month: "long" });
          const mystery = status === "mystery";
          const missed = status === "missed";
          return (
            <div key={`${badge.year}-${badge.month}`} data-monthly-badge={`${badge.year}-${String(badge.month).padStart(2, "0")}`}
              data-monthly-badge-status={status}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", minWidth: 0 }}>
              <div style={{ width: gallery ? 68 : 62, height: gallery ? 68 : 62, marginBottom: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <img src={mystery ? MYSTERY_IMAGE : badge.image} alt={mystery ? copy.mysteryAlt : monthLabel}
                  data-profile-badge-preview={gallery ? undefined : ""}
                  loading={gallery ? undefined : "eager"} decoding={gallery ? undefined : "async"}
                  onError={gallery ? undefined : event => {
                    // A missing file says nothing about whether this month was earned.
                    const fallback = "/roots-logo-transparent-96.png";
                    if (!event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback;
                  }}
                  style={{ width: "100%", height: "100%", objectFit: "contain", opacity: mystery ? .62 : missed ? .76 : 1,
                    filter: missed ? "grayscale(1) brightness(0.48) contrast(0.92)" : "none", imageRendering: mystery ? "pixelated" : "auto" }} />
              </div>
              <div style={{ width: "100%", fontSize: gallery ? 10 : textSize(10), fontWeight: 850,
                color: status === "earned" ? "var(--profile-gold-text)" : "var(--text)", lineHeight: 1.25,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{monthLabel}</div>
              {!mystery && <div style={{ fontSize: gallery ? 8.5 : textSize(8.5),
                color: status === "earned" ? "var(--profile-gold-text)" : "var(--profile-muted-text)", marginTop: 2, lineHeight: 1.2 }}>
                {status === "earned" ? copy.earned : copy.missed}
              </div>}
            </div>
          );
        })}
      </div>
    );
  }

  const contents = !gallery && !multipleYears ? (
    <div className="card" style={{ padding: "14px 10px" }}>
      {grid(getMonthlyBadgePreviewDefinitions(visible, now, 4))}
    </div>
  ) : (
    <div style={{ display: "grid", gap: 14 }}>
      {displayedYears.map(year => {
        const badges = visible.filter(badge => badge.year === year);
        const heading = <>
          <span>{label(year)}</span>
          <span style={{ marginLeft: "auto", fontSize: gallery ? 11 : textSize(11), color: "var(--sage-dark)", fontWeight: 700 }}>
            {loading ? "…" : count(badges)} / {badges.length}
          </span>
        </>;
        const shown = gallery ? badges : getMonthlyBadgePreviewDefinitions(badges, now, 4);
        const cards = gallery ? grid(shown) : <div className="card" style={{ padding: "14px 10px", marginBottom: 0 }}>{grid(shown)}</div>;
        return (
          <section key={year} data-monthly-badge-year={year}>
            {(gallery || multipleYears) && <div className={`sec-label ${styles.heading}`} style={{ marginBottom: 12 }}>{heading}</div>}
            {cards}
          </section>
        );
      })}
    </div>
  );

  if (gallery) return contents;
  const current = visible.filter(badge => badge.year === currentYear);
  return (
    <div className="profile-panel" id="monthly-badges" style={{ padding: "14px 16px 0", scrollMarginTop: 16 }}>
      <div className="sec-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span>{copy.title}
          {!multipleYears && <span style={{ marginLeft: 8, fontSize: textSize(11), color: "var(--sage-dark)", fontWeight: 600 }}>
            {loading ? "…" : count(current)} / {current.length}
          </span>}
        </span>
        <button type="button" onClick={onViewAll}
          style={{ border: "none", background: "transparent", color: "var(--sage-dark)", fontSize: textSize(11), fontWeight: 800, cursor: "pointer", padding: 0 }}>
          {t("profile_badges_view_all", lang)}
        </button>
      </div>
      {contents}
    </div>
  );
}
