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
};

export function useAdventGiftReminder({ userId, date, visit, hasUnopened, ready, blocked }: ReminderOptions) {
  const visitKey = userId && getAdventSeason(date) === "open" ? `${userId}:${date}:${visit}` : "";
  const skipped = useRef("");
  const [shown, setShown] = useState("");
  const visible = !!visitKey && shown === visitKey && hasUnopened && !blocked;

  useEffect(() => {
    if (!userId || !visitKey) {
      setShown("");
      return;
    }
    if (blocked) {
      // Do not follow another dialog with a second interruption on this visit.
      skipped.current = visitKey;
      setShown("");
      return;
    }
    if (!ready || !hasUnopened || visible || skipped.current === visitKey) return;
    const campaignKey = `advent_2026_unopened_${date}`;
    const localKey = getUserCampaignLocalStorageKey(campaignKey, userId);
    if (storageGet(localKey)) return;

    const controller = new AbortController();
    const canShow = () => !controller.signal.aborted && document.visibilityState === "visible"
      && getLocalDateString() === date && !document.querySelector('[role="dialog"][aria-modal="true"], .home-received-gift-backdrop');
    const timer = window.setTimeout(async () => {
      skipped.current = visitKey;
      if (!canShow() || storageGet(localKey)) return;
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      try {
        // Only the device inserting the unique account/day row gets a row back.
        // Never show on an ambiguous response, even if local storage is unavailable.
        const { data, error } = await createClient().from("user_campaign_impressions")
          .upsert({ user_id: userId, campaign_key: campaignKey },
            { onConflict: "user_id,campaign_key", ignoreDuplicates: true })
          .select("campaign_key").abortSignal(controller.signal);
        if (error || !Array.isArray(data) || controller.signal.aborted) return;
        const inserted = data.length === 1 && data[0]?.campaign_key === campaignKey;
        if (inserted || data.length === 0) storageSet(localKey, "true");
        if (inserted && canShow()) setShown(visitKey);
      } catch {
        // A later Home visit can retry. Calendar access never depends on this request.
      } finally {
        window.clearTimeout(timeout);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [userId, date, visitKey, hasUnopened, ready, blocked, visible]);

  return { visible, dismiss: () => setShown("") };
}
