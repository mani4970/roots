"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, House, Loader2, Sprout } from "lucide-react";
import { t, type Lang } from "@/lib/i18n";
import styles from "./QTRewardView.module.css";

/** Each scene must have painted its own illustration (or final count) first.
 * Start the short entrance and the asset load in parallel, never on a tap. */
export function useRewardActions(identity: string) {
  const [entered, setEntered] = useState<string | null>(null);
  const [painted, setPainted] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const onReady = useCallback(() => setContent(identity), [identity]);
  useEffect(() => {
    const timer = window.setTimeout(() => setEntered(identity), 420);
    return () => window.clearTimeout(timer);
  }, [identity]);
  useEffect(() => {
    if (content !== identity) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setPainted(identity));
    });
    return () => cancelAnimationFrame(frame);
  }, [identity, content]);
  return { onReady, visible: entered === identity && painted === identity };
}

/** A broken asset must not trap the user behind the navigation lock. */
export function RewardImage({ src, alt, className, onReady }: {
  src: string; alt: string; className: string; onReady: () => void;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const image = ref.current;
    if (!image) return;
    let active = true;
    const finish = (ok: boolean) => {
      if (!active) return;
      active = false;
      window.clearTimeout(timer);
      if (!ok) setFailed(true);
      onReady();
    };
    const loaded = () => {
      if (!image.naturalWidth) return finish(false);
      if (!image.decode) return finish(true);
      void image.decode().then(() => finish(true), () => finish(image.naturalWidth > 0));
    };
    const error = () => finish(false);
    const timer = window.setTimeout(error, 7000);
    if (image.complete) loaded();
    else {
      image.addEventListener("load", loaded);
      image.addEventListener("error", error);
    }
    return () => {
      active = false;
      window.clearTimeout(timer);
      image.removeEventListener("load", loaded);
      image.removeEventListener("error", error);
    };
  }, [src, onReady]);
  if (failed) return <Sprout className={styles.fallback} aria-hidden="true" />;
  return <img ref={ref} className={className} src={src} alt={alt} decoding="sync" fetchPriority="high" />;
}

type RewardNextProps = {
  lang: Lang;
  visible: boolean;
  home?: boolean;
  busy?: boolean;
  disabled?: boolean;
  challenge?: boolean;
  className?: string;
  onNext: () => void;
  onRetry?: () => void;
};

/** Reserve the final row without a spinner while the current scene enters.
 * Once the user taps, leave the same button in place until the transition. */
export function RewardNext({
  lang, visible, home, busy, disabled, challenge, className = "", onNext, onRetry,
}: RewardNextProps) {
  const button = `${styles.next} ${className}`;
  if (!visible) return <div aria-hidden="true" className={`${button} ${styles.reserved}`} />;
  const retry = !!onRetry && !busy;
  return (
    <button type="button" className={button} disabled={busy || disabled}
      data-challenge-next={challenge ? "" : undefined}
      data-qt-reward-next={retry ? undefined : ""} data-qt-reward-retry={retry ? "" : undefined}
      aria-busy={busy || undefined} aria-label={busy ? t("loading", lang) : undefined}
      onClick={retry ? onRetry : onNext}>
      {busy ? <Loader2 className={styles.spinner} aria-hidden="true" data-qt-reward-loading="" />
        : retry ? t("common_retry", lang)
        : home ? <><House aria-hidden="true" />{lang === "ko" ? "홈으로 가기" : t("qt_complete_go_home", lang)}</>
        : <>{t("onboarding_next", lang)}<ArrowRight aria-hidden="true" className={styles.arrow} /></>}
    </button>
  );
}
