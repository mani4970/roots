"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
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

function YearAccordion({ defaultYear, sections }: {
  defaultYear: number;
  sections: { year: number; heading: ReactNode; renderGrid: () => ReactNode }[];
}) {
  const [expandedYear, setExpandedYear] = useState<number | null>(defaultYear);
  const id = useId();
  return (
    <div>
      {sections.map(({ year, heading, renderGrid }) => {
        const expanded = expandedYear === year;
        const panelId = `${id}-${year}`;
        return (
          <section key={year} data-monthly-badge-year={year} className={styles.archive}>
            <button type="button" className={styles.toggle} aria-expanded={expanded} aria-controls={panelId}
              onClick={() => setExpandedYear(expanded ? null : year)}>
              {heading}
              <ChevronRight className={styles.chevron} size={17} aria-hidden="true" />
            </button>
            <div id={panelId} hidden={!expanded} className={styles.panel}>{expanded && renderGrid()}</div>
          </section>
        );
      })}
    </div>
  );
}

export default function MonthlyBadgeYears({ lang, now, records, loading, variant, textSize = size => size, onViewAll }: Props) {
  const copy = getMonthlyBadgeText(lang);
  const visible = getVisibleMonthlyBadges(now);
  const years = [...new Set(visible.map(badge => badge.year))].sort((a, b) => b - a);
  // Only the preview and initial open section switch on local Jan 11. All statuses use the real date.
  const showDecember = now.getFullYear() === 2027 && now.getMonth() === 0 && now.getDate() < 11;
  const previewYear = showDecember ? 2026 : years[0] ?? now.getFullYear();
  const multipleYears = years.length > 1;
  const gallery = variant === "gallery";
  const statusOf = (badge: MonthlyBadgeDefinition): MonthlyBadgeStatus => records
    ? getMonthlyBadgeStatus(badge, records, now) : "mystery";
  const count = (badges: readonly MonthlyBadgeDefinition[]) => badges.filter(badge => statusOf(badge) === "earned").length;
  const label = (year: number) => new Date(year, 0, 1).toLocaleDateString(LOCALES[lang], { year: "numeric" });

  function grid(badges: readonly MonthlyBadgeDefinition[]) {
    const monthFormat = new Intl.DateTimeFormat(LOCALES[lang], { month: "long" });
    const shortMonthFormat = multipleYears ? new Intl.DateTimeFormat(LOCALES[lang], { month: "short" }) : null;
    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", columnGap: gallery && multipleYears ? 4 : 8, rowGap: gallery ? 16 : 8 }}>
        {badges.map(badge => {
          const status = statusOf(badge);
          const month = new Date(badge.year, badge.month - 1, 1);
          const monthLabel = monthFormat.format(month);
          const mystery = status === "mystery";
          const missed = status === "missed";
          return (
            <div key={`${badge.year}-${badge.month}`} data-monthly-badge={`${badge.year}-${String(badge.month).padStart(2, "0")}`}
              data-monthly-badge-status={status}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", minWidth: 0 }}>
              <div style={{ width: gallery ? 68 : 62, maxWidth: multipleYears ? "100%" : undefined, height: gallery ? 68 : 62, marginBottom: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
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
              <div className={multipleYears ? styles.month : undefined} title={multipleYears ? monthLabel : undefined}
                style={{ width: "100%", fontSize: gallery ? 10 : textSize(10), fontWeight: 850,
                  color: status === "earned" ? "var(--profile-gold-text)" : "var(--text)", lineHeight: 1.25,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {shortMonthFormat ? <>
                  <span className={styles.fullMonth}>{monthLabel}</span>
                  <span className={styles.shortMonth} aria-hidden="true">{shortMonthFormat.format(month)}</span>
                </> : monthLabel}
              </div>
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

  if (gallery) {
    const sections = years.map(year => {
      const badges = visible.filter(badge => badge.year === year);
      const heading = <>
        <span>{label(year)}</span>
        <span className={styles.count}>{loading ? "…" : count(badges)} / {badges.length}</span>
      </>;
      return { year, heading, renderGrid: () => grid(badges) };
    });
    if (multipleYears) return <YearAccordion key={previewYear} defaultYear={previewYear} sections={sections} />;
    return (
      <div style={{ display: "grid", gap: 14 }}>
        {sections.map(({ year, heading, renderGrid }) => (
          <section key={year} data-monthly-badge-year={year}>
            <div className={`sec-label ${styles.heading}`} style={{ marginBottom: 12 }}>{heading}</div>
            {renderGrid()}
          </section>
        ))}
      </div>
    );
  }

  const current = visible.filter(badge => badge.year === previewYear);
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
      <div className="card" style={{ padding: "14px 10px" }}>
        {grid(getMonthlyBadgePreviewDefinitions(current, now, 4))}
      </div>
    </div>
  );
}
