"use client";

import { useEffect, useRef, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import styles from "./TabLoadingScreen.module.css";

const slowMessage: Record<Lang, string> = {
  ko: "불러오는 데 시간이 걸리고 있어요.",
  de: "Das Laden dauert etwas länger.",
  en: "Loading is taking a little longer.",
  fr: "Le chargement prend un peu de temps.",
  es: "La carga está tardando un poco más.",
};

// Once the overview (or a direct entry) is visible, keep subsequent waits local.
export function useInitialOverviewWait(pending: boolean) {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (!pending) setOpened(true);
  }, [pending]);
  return !opened && pending;
}

// Both routes already own their navigation. QT's layout also reserves the sidebar.
export default function OverviewTabLoading({ lang, insideQTLayout, onRetry }: {
  lang: Lang;
  insideQTLayout?: boolean;
  onRetry?: () => void;
}) {
  const [delayed, setDelayed] = useState(false);
  const retrying = useRef(false);
  useEffect(() => {
    if (delayed) return;
    const timer = window.setTimeout(() => {
      retrying.current = false;
      setDelayed(true);
    }, 10_000);
    return () => window.clearTimeout(timer);
  }, [delayed]);

  return (
    <div className={`${styles.screen} roots-native-tablet-viewport roots-native-centered-loader`}
      data-with-nav="true" style={insideQTLayout ? { marginInline: "auto" } : undefined}>
      <img src="/roots-logo-transparent-160.png" width={82} height={82} alt="" draggable={false} />
      {delayed && onRetry ? (
        <div style={{ display: "grid", gap: 12, width: "min(86%, 300px)", textAlign: "center" }}>
          <p role="status" style={{ fontSize: 14, color: "var(--text2)", lineHeight: 1.6 }}>{slowMessage[lang]}</p>
          <button type="button" className="btn-sage" onClick={() => {
            if (retrying.current) return;
            retrying.current = true;
            setDelayed(false);
            onRetry();
          }}>{t("common_retry", lang)}</button>
        </div>
      ) : (
        <span className={styles.dots} role="status" aria-label={t("loading", lang)}><i /><i /><i /></span>
      )}
    </div>
  );
}
