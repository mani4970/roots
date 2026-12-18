"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { t, type Lang } from "@/lib/i18n";
import { GROUP_CHALLENGE_BADGE_BUCKET } from "@/lib/groupChallengeBadges";
import BottomNav from "./BottomNav";
import { useBottomNavSession } from "./BottomNavSessionProvider";
import TabLoadingScreen from "./TabLoadingScreen";
import tabStyles from "./TabLoadingScreen.module.css";

export const TAB_RETRY_MS = 10_000;
const WAIT_TEXT = {
  ko: "불러오는 데 시간이 걸리고 있어요.",
  en: "Loading is taking a little longer.",
  de: "Das Laden dauert etwas länger.",
  fr: "Le chargement prend un peu de temps.",
  es: "La carga está tardando un poco más.",
} as const;

export default function HomeProfileWait({ lang, since, failed, onRetry, children }: {
  lang: Lang; since: number; failed?: boolean; onRetry: () => void; children?: ReactNode;
}) {
  const { hasShownNavigation } = useBottomNavSession();
  const [slow, setSlow] = useState(false);
  const retrying = useRef(false);
  useEffect(() => {
    if (failed) return;
    const timer = window.setTimeout(() => setSlow(true), Math.max(0, since + TAB_RETRY_MS - performance.now()));
    return () => window.clearTimeout(timer);
  }, [since, failed]);
  if (!slow && !failed) return children ?? <TabLoadingScreen lang={lang} />;
  return (
    <>
      <div className={`${tabStyles.screen} roots-native-tablet-viewport roots-native-centered-loader`} data-with-nav={hasShownNavigation}>
        <img src="/roots-logo-transparent-160.png" width={82} height={82} alt="" draggable={false} />
        <div style={{ display: "grid", gap: 12, width: "min(86%, 300px)", textAlign: "center" }}>
          <p role={failed ? "alert" : "status"} style={{ fontSize: 14, color: "var(--text2)", lineHeight: 1.6 }}>
            {failed ? t("common_load_error", lang) : WAIT_TEXT[lang]}
          </p>
          <button type="button" className="btn-sage" onClick={() => {
            if (retrying.current) return;
            retrying.current = true;
            onRetry();
          }}>{t("common_retry", lang)}</button>
        </div>
      </div>
      {hasShownNavigation && <BottomNav lang={lang} />}
    </>
  );
}

// Only retry unfinished public artwork on an explicit tap. A fresh URL avoids
// joining the same stalled browser request. Preserve responsive image selection.
export function retryPendingImages(images: NodeListOf<HTMLImageElement>, attempt: number) {
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const badgeBase = project && project + "/storage/v1/object/public/" + GROUP_CHALLENGE_BADGE_BUCKET + "/";
  const fresh = (source: string) => {
    const url = new URL(source, document.baseURI);
    if (url.origin !== location.origin && !(badgeBase && url.href.startsWith(badgeBase))) return source;
    url.searchParams.set("rootsRetry", String(attempt));
    return url.href;
  };
  images.forEach(image => {
    if (image.complete) return;
    if (image.srcset) {
      image.srcset = image.srcset.replace(/\S+(?=\s+[\d.]+[wx]\b)/g, fresh);
    } else if (image.src) {
      image.src = fresh(image.src);
    }
  });
}
