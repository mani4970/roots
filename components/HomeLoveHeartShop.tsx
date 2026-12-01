"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { ChevronRight } from "lucide-react";
import { DAILY_REFLECTION_HEART_EVENT, flushPendingDailyReflectionHearts } from "@/lib/dailyReflectionHearts";
import { getHeartShopText } from "@/lib/heartShopText";
import { t, type Lang } from "@/lib/i18n";
import { getLoveHeartBalance } from "@/lib/loveHearts";
import { createClient } from "@/lib/supabase";
import styles from "./HomeLoveHeartShop.module.css";

type Props = {
  userId: string;
  lang: Lang;
  blocked: boolean;
  rewardVersion: string;
  onOpen: () => void;
  children: ReactNode;
};

// Home mounts one instance per signed-in account.
export default function HomeLoveHeartShop({
  userId, lang, blocked, rewardVersion, onOpen, children,
}: Props) {
  const text = getHeartShopText(lang);
  const [balance, setBalance] = useState<number | null>(null);
  const balanceRevision = useRef(0);
  const actionsViewport = useRef<HTMLSpanElement>(null);
  const actionsRow = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const viewport = actionsViewport.current;
    const row = actionsRow.current;
    if (!viewport || !row) return;
    const fitRow = () => {
      const availableWidth = viewport.clientWidth - 2;
      const contentWidth = row.scrollWidth;
      if (availableWidth > 0 && contentWidth > 0) {
        row.style.setProperty("--home-heart-row-scale", String(Math.min(1, availableWidth / contentWidth)));
      }
    };
    fitRow();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fitRow);
    observer?.observe(viewport);
    observer?.observe(row);
    window.addEventListener("resize", fitRow);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", fitRow);
    };
  }, [lang, balance]);

  const refreshBalance = useCallback(async () => {
    const revision = ++balanceRevision.current;
    try {
      const current = await getLoveHeartBalance(createClient(), userId);
      if (revision === balanceRevision.current) setBalance(current);
    } catch (error) {
      if (revision === balanceRevision.current) console.warn("홈 하트 잔액 조회 실패:", error);
    }
  }, [userId]);

  useEffect(() => {
    void refreshBalance();
    return () => { ++balanceRevision.current; };
  }, [refreshBalance, rewardVersion]);

  useEffect(() => {
    let disposed = false;
    let nativeListener: { remove: () => Promise<void> } | undefined;
    const retryPending = () => {
      void flushPendingDailyReflectionHearts(createClient(), userId).catch(error => {
        if (!disposed) console.warn("당일 묵상 하트 재확인 실패:", error);
      });
    };
    const resume = () => {
      if (disposed || document.visibilityState === "hidden") return;
      retryPending();
      void refreshBalance();
    };
    const onDailyHeart = (event: Event) => {
      if ((event as CustomEvent<{ userId: string }>).detail?.userId === userId) void refreshBalance();
    };
    window.addEventListener(DAILY_REFLECTION_HEART_EVENT, onDailyHeart);
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => { if (isActive) resume(); })
        .then(listener => { if (disposed) void listener.remove(); else nativeListener = listener; })
        .catch(() => {});
    }
    retryPending();
    return () => {
      disposed = true;
      window.removeEventListener(DAILY_REFLECTION_HEART_EVENT, onDailyHeart);
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      if (nativeListener) void nativeListener.remove();
    };
  }, [userId, refreshBalance]);

  return (
    <button type="button" className={styles.entry}
      aria-label={`${t("home_use_hearts", lang)}. ${text.balanceLabel} ${balance ?? "—"}`}
      aria-disabled={blocked}
      onClick={() => {
        if (blocked || document.querySelector(".home-received-gift-backdrop")) return;
        onOpen();
      }}>
      {children}
      <span ref={actionsViewport} className={styles.actionsViewport}>
        <span ref={actionsRow} className={styles.actions}>
          <span className={styles.balance}><span aria-hidden="true">💛</span> {balance ?? "—"}</span>
          <span className={styles.shop}>{t("home_use_hearts", lang)}<ChevronRight size={12} aria-hidden="true" /></span>
        </span>
      </span>
    </button>
  );
}
