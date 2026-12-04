import Link from "next/link";

/** Home map day marker linking to the existing Reflection tab. */
export default function RewardMapDayBadge({ value, label }: { value: number | string; label?: string }) {
  return (
    <Link href="/qt" prefetch={false} data-reward-map-day-badge="" aria-label={label} style={{
      display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0,
      minHeight: 24, padding: "3px 7px", borderRadius: 999,
      border: "1px solid var(--border, #dce4d5)", background: "var(--bg2, #fff)",
      color: "var(--text2, #61705f)", fontSize: 12, fontWeight: 700,
      lineHeight: 1, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums",
      textDecoration: "none", cursor: "pointer", outlineOffset: 3,
    }}>
      <span aria-hidden="true" style={{ fontSize: 15, lineHeight: 1 }}>📖</span>
      <span>{value}</span>
    </Link>
  );
}
