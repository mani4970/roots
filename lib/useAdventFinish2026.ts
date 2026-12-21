"use client";

import { useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { flushAdventCompletions } from "@/lib/adventCalendar";
import { getLocalDateString } from "@/lib/date";
import { createClient } from "@/lib/supabase";

function inWindow(day: string) {
  return day === "2026-12-25" || day === "2026-12-26";
}

// Payout must not depend on presentation, navigation, or opening the calendar.
export function useAdventFinish2026(userId: string | null, day: string, canPresent: boolean) {
  const owner = inWindow(day) ? userId : null;
  const [paidFor, setPaidFor] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState<string | null>(null);
  const ready = useRef(canPresent);
  ready.current = canPresent;
  const present = useRef<(() => void) | null>(null);

  useEffect(() => {
    setPaidFor(null);
    setShownFor(null);
    if (!owner) return;
    const client = createClient();
    let disposed = false;
    let signedIn = false;
    let nativeActive = true;
    let generation = 0;
    let checking = false;
    let pending = false;
    let reserved = false;
    let presented = false;
    let presenting = false;
    let listener: { remove(): Promise<void> } | undefined;
    let observer: MutationObserver | undefined;
    let retry: number | undefined;
    let retries = 0;

    const current = (id: number) => !disposed && signedIn && id === generation && inWindow(getLocalDateString());
    const foreground = () => nativeActive && document.visibilityState === "visible";
    const sync = async (display: boolean) => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 7_000);
      try {
        const { data, error } = await client.rpc("sync_advent_finish_2026", {
          p_expected_user_id: owner, p_utc_offset_minutes: new Date().getTimezoneOffset(),
          p_present: display,
        }).abortSignal(controller.signal);
        if (error || typeof data !== "boolean") throw new Error("Advent finish unavailable");
        return data;
      } finally { window.clearTimeout(timeout); }
    };

    function retryLater() {
      if (disposed || retries >= 2 || retry !== undefined) return;
      retry = window.setTimeout(() => { retry = undefined; void refresh(); }, ++retries * 5_000);
    }

    async function show() {
      const id = generation;
      if (!current(id) || !pending || presented || presenting || !foreground() || !ready.current) return;
      // The ordinary shop gift manages its own visibility outside the Home queue.
      if (document.querySelector('.home-received-gift-backdrop, [role="dialog"][aria-modal="true"]')) {
        if (!observer) {
          observer = new MutationObserver(() => { void show(); });
          observer.observe(document.body, { childList: true, subtree: true });
        }
        return;
      }
      observer?.disconnect();
      observer = undefined;
      if (!reserved) {
        presenting = true;
        try {
          const acquired = await sync(true);
          if (!current(id)) return;
          pending = reserved = acquired;
        } catch {
          if (current(id)) retryLater();
          return;
        } finally { if (id === generation) presenting = false; }
        // Another dialog or an app suspension may have arrived during the RPC.
        if (reserved) void show();
        return;
      }
      presented = true;
      setShownFor(owner);
    }

    async function refresh() {
      const id = generation;
      if (!current(id) || !foreground() || checking || presented) return;
      if (pending) { void show(); return; }
      checking = true;
      try {
        // Replay only existing on-time proofs with their original offsets.
        await flushAdventCompletions(client, owner!);
        if (!current(id)) return;
        const awarded = await sync(false);
        if (!current(id) || !awarded) return;
        pending = true;
        setPaidFor(owner);
        void show();
      } catch {
        if (current(id)) retryLater();
      } finally { if (id === generation) checking = false; }
    }

    present.current = show;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (disposed) return;
      const next = session?.user.id === owner;
      if (next === signedIn) return;
      signedIn = next;
      ++generation;
      if (signedIn) {
        // Do not call another Supabase method from within its auth callback.
        window.setTimeout(refresh, 0);
      } else {
        checking = pending = reserved = presented = presenting = false;
        observer?.disconnect();
        observer = undefined;
        setShownFor(null);
        setPaidFor(null);
      }
    });
    const resume = () => { void refresh(); };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => {
        nativeActive = isActive;
        if (isActive) resume();
      }).then(handle => { if (disposed) void handle.remove(); else listener = handle; }).catch(() => {});
    }
    return () => {
      disposed = true;
      present.current = null;
      observer?.disconnect();
      window.clearTimeout(retry);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      subscription.unsubscribe();
      if (listener) void listener.remove();
    };
  }, [owner]);

  useEffect(() => { if (canPresent) present.current?.(); }, [canPresent]);

  return {
    visible: !!owner && owner === shownFor && canPresent && inWindow(getLocalDateString()),
    credited: !!owner && owner === paidFor,
    dismiss: () => setShownFor(null),
  };
}
