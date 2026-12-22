"use client";

import { useEffect, useRef, useState } from "react";
import { getAdventSeason } from "@/lib/adventCalendar";
import { storageGet, storageSet } from "@/lib/clientStorage";
import { getLocalDateString } from "@/lib/date";
import { createClient } from "@/lib/supabase";
import { getUserCampaignLocalStorageKey } from "@/lib/userCampaignImpressions";

type ReminderOptions = {
  userId: string | null;
  date: string;
  visit: number;
  hasUnopened: boolean;
  ready: boolean;
  blocked: boolean;
  welcomeBack: boolean;
};

// Retain actual presentations through remounts even in restricted WebViews.
const receipts = new Map<string, "pending" | "true">();
const writing = new Set<string>();
const receipt = (key: string) => receipts.get(key) ?? storageGet(key);

async function sendReceipt(userId: string, campaignKey: string, localKey: string, retryOnce = false) {
  if (receipt(localKey) !== "pending" || writing.has(localKey)) return;
  writing.add(localKey);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 5_000);
  try {
    // A close or a navigation after presentation must not cancel this write.
    const { error } = await createClient().from("user_campaign_impressions")
      .upsert({ user_id: userId, campaign_key: campaignKey },
        { onConflict: "user_id,campaign_key", ignoreDuplicates: true })
      .abortSignal(controller.signal);
    if (!error) {
      receipts.set(localKey, "true");
      storageSet(localKey, "true");
    }
  } catch {
    // Retry a confirmed presentation on reconnect or the next Home visit.
  } finally {
    window.clearTimeout(timeout);
    writing.delete(localKey);
    if (retryOnce && receipt(localKey) === "pending") {
      window.setTimeout(() => sendReceipt(userId, campaignKey, localKey), 750);
    }
  }
}

function onScreen(content: HTMLDivElement | null) {
  const dialog = content?.closest<HTMLElement>('[role="dialog"][aria-modal="true"]');
  if (!content?.isConnected || !dialog || !content.getClientRects().length) return false;
  if (content.checkVisibility) {
    if (!content.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  } else {
    for (let node: HTMLElement | null = content; node; node = node.parentElement) {
      const style = window.getComputedStyle(node);
      if (style.visibility !== "visible" || style.opacity === "0") return false;
    }
  }
  const rect = dialog.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0
    && dialog.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
}

export function useAdventGiftReminder({ userId, date, visit, hasUnopened, ready, blocked, welcomeBack }: ReminderOptions) {
  const visitKey = userId && getAdventSeason(date) === "open" ? `${userId}:${date}:${visit}` : "";
  const campaignKey = `advent_2026_unopened_${date}`;
  const localKey = userId && visitKey ? getUserCampaignLocalStorageKey(campaignKey, userId) : "";
  const reminderRef = useRef<HTMLDivElement>(null);
  const skipped = useRef("");
  const afterWelcome = useRef("");
  const [shown, setShown] = useState<{ visit: string; deadline: number } | null>(null);
  const visible = !!visitKey && shown?.visit === visitKey && ready && hasUnopened && !blocked && !welcomeBack;

  useEffect(() => {
    if (!userId || !localKey) return;
    const retry = () => { void sendReceipt(userId, campaignKey, localKey); };
    retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [userId, campaignKey, localKey, visit]);

  useEffect(() => {
    if (visible) return;
    setShown(null);
    if (!userId || !visitKey) return;
    if (welcomeBack) {
      // The welcome and any higher-priority rewards finish before the reminder.
      afterWelcome.current = visitKey;
      skipped.current = "";
      return;
    }
    if (blocked) {
      if (afterWelcome.current !== visitKey) skipped.current = visitKey;
      return;
    }
    if (!ready || !hasUnopened || skipped.current === visitKey || receipt(localKey)) return;

    const controller = new AbortController();
    const available = () => !controller.signal.aborted && document.visibilityState === "visible"
      && getLocalDateString() === date && !receipt(localKey);
    const occupied = () => document.querySelector('[role="dialog"][aria-modal="true"], .home-received-gift-backdrop');
    let timer: number;
    let observer: MutationObserver | undefined;
    function waitForDialog() {
      if (afterWelcome.current !== visitKey || observer) return;
      observer = new MutationObserver(() => {
        if (occupied()) return;
        observer?.disconnect();
        observer = undefined;
        timer = window.setTimeout(() => reserve(false), 350);
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
    async function reserve(retried: boolean) {
      if (!available()) return;
      if (occupied()) { waitForDialog(); return; }
      // SQL 200 holds a short, expiring slot across devices. No seen record yet.
      const started = Date.now();
      const timeout = window.setTimeout(() => controller.abort(), 5_000);
      try {
        const { data, error } = await createClient().rpc("reserve_advent_reminder_2026", {
          p_expected_user_id: userId, p_local_date: date, p_utc_offset_minutes: new Date().getTimezoneOffset(),
        }).abortSignal(controller.signal);
        if (error || !available()) return;
        if (data === "seen") {
          receipts.set(localKey, "true");
          storageSet(localKey, "true");
        } else if (data === "busy" && !retried) {
          timer = window.setTimeout(() => reserve(true), 12_100);
        } else if (data === "reserved" && Date.now() - started < 5_000) {
          if (occupied()) { waitForDialog(); return; }
          setShown({ visit: visitKey, deadline: started + 6_000 });
        }
      } catch {
        // An unavailable or ambiguous reservation must not consume the day.
      } finally {
        window.clearTimeout(timeout);
      }
    }
    timer = window.setTimeout(() => reserve(false), 350);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      controller.abort();
    };
  }, [userId, date, visitKey, localKey, hasUnopened, ready, blocked, welcomeBack, visible]);

  useEffect(() => {
    if (!visible || !shown || !userId) return;
    const { deadline } = shown;
    const owner = userId;
    // The portal must be in front for a painted frame, not just queued in React.
    let wasVisible = false;
    function checkFrame() {
      if (document.visibilityState !== "visible" || getLocalDateString() !== date
        || Date.now() >= deadline || receipt(localKey)) {
        skipped.current = visitKey;
        setShown(null);
        return;
      }
      const nowVisible = onScreen(reminderRef.current);
      if (wasVisible && nowVisible) { recordPresentation(owner, campaignKey, localKey); return; }
      wasVisible = nowVisible;
      frame = requestAnimationFrame(checkFrame);
    }
    let frame = requestAnimationFrame(checkFrame);
    return () => cancelAnimationFrame(frame);
  }, [visible, shown, userId, date, campaignKey, localKey, visitKey]);

  function dismiss() {
    // Also cover an immediate tap on a displayed button before the second frame.
    if (userId && visible && document.visibilityState === "visible" && getLocalDateString() === date
      && !receipt(localKey) && onScreen(reminderRef.current)) recordPresentation(userId, campaignKey, localKey);
    setShown(null);
  }
  return { visible, dismiss, reminderRef };
}

function recordPresentation(userId: string, campaignKey: string, localKey: string) {
  receipts.set(localKey, "pending");
  storageSet(localKey, "pending");
  void sendReceipt(userId, campaignKey, localKey, true);
}
