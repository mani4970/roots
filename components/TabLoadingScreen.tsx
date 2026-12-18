"use client";

import { useEffect, useState } from "react";
import { t, type Lang } from "@/lib/i18n";
import BottomNav from "./BottomNav";
import { useBottomNavSession } from "./BottomNavSessionProvider";
import styles from "./TabLoadingScreen.module.css";

// Only the first reveal can wait. Background refreshes and month changes
// must never cover an interactive page, and no data request waits for the UI.
export function useTabReveal(loaded: boolean, pending: boolean) {
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (!loaded || revealed) return;
    if (!pending) {
      setRevealed(true);
      return;
    }
    const timer = window.setTimeout(() => setRevealed(true), 700);
    return () => window.clearTimeout(timer);
  }, [loaded, pending, revealed]);
  return loaded && pending && !revealed;
}

// Keep the real components mounted so layout measurements, images and
// independent effects start at the same time as before.
export const preparingTabClass = styles.preparing;
export const tabBodyClass = styles.body;

export default function TabLoadingScreen({ lang }: { lang: Lang }) {
  const { hasShownNavigation } = useBottomNavSession();
  return (
    <>
      <div role="status" aria-label={t("loading", lang)} data-with-nav={hasShownNavigation}
        className={`${styles.screen} roots-native-tablet-viewport roots-native-centered-loader`}>
        <img src="/roots-logo-transparent-160.png" width={82} height={82} alt="" draggable={false} />
        <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
      </div>
      {hasShownNavigation && <BottomNav lang={lang} />}
    </>
  );
}
