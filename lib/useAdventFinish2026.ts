"use client";

import { useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { flushAdventCompletions } from "@/lib/adventCalendar";
import { storageGet, storageRemove, storageSet } from "@/lib/clientStorage";
import { getLocalDateString } from "@/lib/date";
import { createGiftRequestId } from "@/lib/heartShopGifts";
import { createClient } from "@/lib/supabase";
import { getUserCampaignLocalStorageKey } from "@/lib/userCampaignImpressions";

function inWindow(day: string) {
  return day === "2026-12-25" || day === "2026-12-26";
}

// Bound the wait even if a WebView is still refreshing its auth session at abort.
async function finishRpc(name: "sync_advent_finish_2026" | "advent_finish_notice_2026",
  owner: string, params: Record<string, string | boolean>) {
  const controller = new AbortController();
  let timeout: number | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timeout = window.setTimeout(() => {
      controller.abort();
      reject(new Error("Advent finish timed out"));
    }, 7_000);
  });
  try {
    const request = createClient().rpc(name, {
      p_expected_user_id: owner, p_utc_offset_minutes: new Date().getTimezoneOffset(),
      ...params,
    }).abortSignal(controller.signal);
    const { data, error } = await Promise.race([request, deadline]);
    if (error) throw error;
    return data;
  } finally { window.clearTimeout(timeout); }
}

// A reservation never consumes the notice. This RPC cannot grant any rewards.
async function notice(owner: string, token: string, ack: boolean) {
  const result = await finishRpc("advent_finish_notice_2026", owner, { p_token: token, p_ack: ack });
  if (typeof result !== "string") throw new Error("Advent notice unavailable");
  return result;
}

// Survive navigation to the profile, including when WebView storage is unavailable.
const outstanding = new Map<string, string>();
const sending = new Set<string>();
const keyFor = (owner: string) => getUserCampaignLocalStorageKey("advent_finish_ack_2026", owner);
const unsent = (owner: string) => outstanding.get(owner) ?? storageGet(keyFor(owner));

async function sendConfirmation(owner: string, retry = false) {
  const token = unsent(owner);
  if (!token || sending.has(owner)) return;
  sending.add(owner);
  try {
    const result = await notice(owner, token, true);
    if (result === "done" || result === "stale") {
      outstanding.delete(owner);
      if (storageGet(keyFor(owner)) === token) storageRemove(keyFor(owner));
      return;
    }
  } catch { /* Retry only the explicit action, never a reservation. */ }
  finally { sending.delete(owner); }
  if (retry) window.setTimeout(() => void sendConfirmation(owner), 1_500);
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

// A return to Home in this tab can resume its own lease without waiting for expiry.
let interrupted: { owner: string; token: string } | null = null;
type FinishNotice = { owner: string; reward: "badge" | "hearts" };

export function useAdventFinish2026(userId: string | null, day: string, canPresent: boolean) {
  const owner = inWindow(day) ? userId : null;
  // Read-only signal for a decorative Home animation. Never advance the notice
  // or infer that a check succeeded from an empty UI during a retry.
  const [settledFor, setSettledFor] = useState<string | null>(null);
  const [paidFor, setPaidFor] = useState<string | null>(null);
  const [shown, setShown] = useState<FinishNotice | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const painted = useRef<HTMLDivElement | null>(null);
  const ready = useRef(canPresent);
  ready.current = canPresent;
  const present = useRef<(() => void) | null>(null);
  const confirm = useRef<(() => boolean) | null>(null);
  const visible = !!owner && owner === shown?.owner && canPresent && inWindow(getLocalDateString());

  // Android Back can arrive after layout but before the portal's first paint.
  // Observing a visible frame only enables dismissal. It never writes a receipt.
  useEffect(() => {
    if (!visible) return;
    let previous: HTMLDivElement | null = null;
    function checkFrame() {
      const content = contentRef.current;
      if (content && document.visibilityState === "visible" && onScreen(content)) {
        if (previous === content) { painted.current = content; return; }
        previous = content;
      } else previous = null;
      frame = requestAnimationFrame(checkFrame);
    }
    let frame = requestAnimationFrame(checkFrame);
    return () => { cancelAnimationFrame(frame); painted.current = null; };
  }, [visible, owner]);

  // A tap just before midnight may need to finish syncing after the event ends.
  useEffect(() => {
    if (!userId || day < "2026-12-25" || (!owner && !unsent(userId))) return;
    const retry = () => { void sendConfirmation(userId); };
    retry();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [userId, owner, day]);

  useEffect(() => {
    setSettledFor(null);
    setPaidFor(null);
    setShown(null);
    if (!owner) return;
    const account = owner;
    const client = createClient();
    let disposed = false;
    let signedIn = false;
    let nativeActive = true;
    let generation = 0;
    let checking = false;
    let pending = false;
    let showing = false;
    let closed = false;
    let token: string | null = null;
    let observer: MutationObserver | undefined;
    let listener: { remove(): Promise<void> } | undefined;
    let timer: number | undefined;
    let expiry: number | undefined;
    let retries = 0;
    const current = (id: number) => !disposed && signedIn && !closed && id === generation && inWindow(getLocalDateString());
    const foreground = () => nativeActive && document.visibilityState === "visible";

    function hide() {
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      observer?.disconnect();
      observer = undefined;
      showing = false;
      setShown(null);
    }

    function later(ms: number) {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, ms);
    }

    function freeToShow() {
      if (!ready.current || !foreground()) return false;
      if (showing) return true;
      if (!document.querySelector('.home-received-gift-backdrop, [role="dialog"][aria-modal="true"]')) {
        observer?.disconnect();
        observer = undefined;
        return true;
      }
      if (!observer) {
        observer = new MutationObserver(() => { void refresh(); });
        observer.observe(document.body, { childList: true, subtree: true });
      }
      return false;
    }

    async function refresh() {
      const id = generation;
      if (!current(id) || checking || !foreground()) return;
      checking = true;
      try {
        if (!pending) {
          setSettledFor(null);
          // Both day-24 awards and on-time proof recovery are independent of the UI.
          await flushAdventCompletions(client, account);
          if (!current(id)) return;
          const paid = await finishRpc("sync_advent_finish_2026", account, { p_present: false });
          if (!current(id)) return;
          if (typeof paid !== "boolean") throw new Error("Advent finish unavailable");
          if (!paid) { setSettledFor(account); return; }
          pending = true;
          setPaidFor(account);
        }
        if (unsent(account)) { setSettledFor(account); void sendConfirmation(account); return; }
        if (!freeToShow()) return;
        if (!token) {
          token = interrupted?.owner === account ? interrupted.token : createGiftRequestId();
          interrupted = null;
        }
        const started = Date.now();
        const result = await notice(account, token, false);
        if (!current(id)) return;
        if (result !== "reserved_badge" && result !== "reserved_hearts") {
          hide();
          if (result === "busy") later(45_200);
          else {
            closed = true;
            if (result === "done") setSettledFor(account);
          }
          return;
        }
        if (!freeToShow()) return;
        // Renew while open. A suspended or unmounted client cannot hold the slot indefinitely.
        const remaining = 44_000 - (Date.now() - started);
        if (remaining <= 0) { hide(); later(1_000); return; }
        retries = 0;
        showing = true;
        // The server selects the variant from the single committed claim.
        const reward = result === "reserved_badge" ? "badge" : "hearts";
        setShown(previous => previous?.owner === account && previous.reward === reward
          ? previous : { owner: account, reward });
        window.clearTimeout(expiry);
        expiry = window.setTimeout(() => { hide(); void refresh(); }, remaining);
        later(Math.min(20_000, remaining));
      } catch {
        if (current(id) && retries < 2) later(++retries * 5_000);
      } finally { if (id === generation) checking = false; }
    }

    // Only the visible dialog's explicit close actions (including Android Back) reach here.
    confirm.current = () => {
      if (!current(generation) || !showing || !token || !ready.current || !foreground()
        || painted.current !== contentRef.current || !onScreen(contentRef.current)) return false;
      closed = true;
      setSettledFor(owner);
      hide();
      outstanding.set(owner, token);
      storageSet(keyFor(owner), token);
      void sendConfirmation(owner, true);
      return true;
    };
    const resume = () => {
      if (!foreground()) {
        if (!closed && !pending) setSettledFor(null);
        hide();
        return;
      }
      if (signedIn && unsent(account)) void sendConfirmation(account);
      retries = 0;
      void refresh();
    };
    present.current = () => {
      if (!pending) return; // A blocked screen must not cancel the payout sync or its retry.
      if (!ready.current) hide();
      else if (!showing) void refresh();
    };
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (disposed) return;
      const next = session?.user.id === owner;
      if (next === signedIn) return;
      signedIn = next;
      ++generation;
      if (signedIn) {
        // Do not call another Supabase method from within its auth callback.
        later(0);
      } else {
        checking = pending = closed = false;
        token = null;
        hide();
        setSettledFor(null);
        setPaidFor(null);
      }
    });
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => {
        nativeActive = isActive;
        if (isActive) resume();
        else {
          if (!closed && !pending) setSettledFor(null);
          hide();
        }
      }).then(handle => { if (disposed) void handle.remove(); else listener = handle; }).catch(() => {});
    }
    return () => {
      disposed = true;
      if (token && !closed && signedIn) interrupted = { owner, token };
      present.current = confirm.current = null;
      observer?.disconnect();
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      subscription.unsubscribe();
      if (listener) void listener.remove();
    };
  }, [owner]);

  useEffect(() => { present.current?.(); }, [canPresent]);

  return {
    visible,
    reward: visible ? shown.reward : null,
    settled: !!owner && owner === settledFor,
    credited: !!owner && owner === paidFor,
    contentRef,
    dismiss: () => !!owner && owner === shown?.owner && !!confirm.current?.(),
  };
}
