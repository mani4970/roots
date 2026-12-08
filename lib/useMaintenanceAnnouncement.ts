"use client";

import { useEffect, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { createClient } from "@/lib/supabase";
import { getUserCampaignLocalStorageKey } from "@/lib/userCampaignImpressions";
import {
  MAINTENANCE_ANNOUNCEMENT_KEY,
  MAINTENANCE_NOTICE_START_AT,
  MAINTENANCE_END_AT,
  isMaintenanceAnnouncementActive,
  hasMaintenanceAnnouncementReceipt,
  readMaintenanceAnnouncementSeen,
  acknowledgeMaintenanceAnnouncement,
  retryMaintenanceAnnouncementAcknowledgement,
} from "@/lib/maintenanceAnnouncement";

export function useMaintenanceAnnouncement(userId: string | null | undefined) {
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  // Re-render when the announcement window ends even if Home stays mounted.
  const [, setClockRevision] = useState(0);

  useEffect(() => {
    setPendingUserId(null);
    if (!userId) return;
    const ownerId = userId;
    const seenKey = getUserCampaignLocalStorageKey(MAINTENANCE_ANNOUNCEMENT_KEY, ownerId);
    let cancelled = false;
    let generation = 0;
    let boundaryTimer: ReturnType<typeof setTimeout> | null = null;
    let appListener: { remove(): Promise<void> } | null = null;

    function scheduleBoundary() {
      if (boundaryTimer !== null) clearTimeout(boundaryTimer);
      const now = Date.now();
      const next = [Date.parse(MAINTENANCE_NOTICE_START_AT), Date.parse(MAINTENANCE_END_AT)].find(boundary => boundary > now);
      boundaryTimer = next === undefined ? null : setTimeout(() => { void refresh(); }, Math.min(next - now + 1, 2_147_483_647));
    }

    async function refresh() {
      if (cancelled) return;
      setClockRevision(revision => revision + 1);
      scheduleBoundary();
      const ticket = ++generation;
      if (!isMaintenanceAnnouncementActive()) {
        setPendingUserId(null);
        // A failed confirmation is independent of whether the notice has expired.
        void retryMaintenanceAnnouncementAcknowledgement(createClient(), ownerId);
        return;
      }
      if (document.visibilityState === "hidden") return;
      const seen = await readMaintenanceAnnouncementSeen(createClient(), ownerId);
      if (cancelled || ticket !== generation) return;
      setPendingUserId(isMaintenanceAnnouncementActive() && seen === false && !hasMaintenanceAnnouncementReceipt(ownerId) ? ownerId : null);
    }

    function onStorage(event: StorageEvent) {
      if (event.key === seenKey || event.key === null) void refresh();
    }
    void refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", refresh);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) void refresh();
      }).then(handle => {
        if (cancelled) void handle.remove();
        else appListener = handle;
      }).catch(() => {});
    }
    return () => {
      cancelled = true;
      generation += 1;
      if (boundaryTimer !== null) clearTimeout(boundaryTimer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", refresh);
      if (appListener) void appListener.remove();
    };
  }, [userId]);

  const pending = !!userId && pendingUserId === userId && isMaintenanceAnnouncementActive() && !hasMaintenanceAnnouncementReceipt(userId);
  function acknowledge() {
    if (!pending || !userId) return;
    setPendingUserId(null);
    void acknowledgeMaintenanceAnnouncement(createClient(), userId);
  }
  return { pending, acknowledge };
}
