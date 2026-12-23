"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";
import type { Lang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase";
import {
  fetchPersonalNotice, flushNoticeReceipts, recordNoticeClick, recordNoticeShown, type PersonalNotice,
} from "@/lib/personalNotices";
import PersonalNoticeDialog from "./PersonalNoticeDialog";

type Props = { owner: string; lang: Lang; eligible: boolean; queueReady: boolean };

// A pending check must never stall Home. Give the usual queues first choice,
// but a failed optional request must not suppress a personal notice forever.
export default function HomePersonalNotice({ owner, lang, eligible, queueReady }: Props) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!eligible) { setReady(false); return; }
    if (ready) return;
    const timer = window.setTimeout(() => setReady(true), queueReady ? 450 : 6500);
    return () => window.clearTimeout(timer);
  }, [eligible, queueReady, ready]);

  return eligible && ready ? <Inbox key={owner + ":" + lang} owner={owner} lang={lang} /> : null;
}

// Gift and native update dialogs can mount outside the Home page's own queue.
function occupied() {
  return !!document.querySelector(
    '.home-received-gift-backdrop, [data-required-update-blocking="true"], [role="dialog"][aria-modal="true"], ' +
    '[role="alertdialog"]:not(#personal-notice-dialog), [data-reward-map-actor]:not([data-phase="done"])',
  );
}

function onScreen(card: HTMLDivElement | null, button: HTMLButtonElement | null, settled: boolean) {
  if (!card?.isConnected || !button?.isConnected || document.visibilityState !== "visible" || occupied()) return false;
  const rect = card.getBoundingClientRect();
  const action = button.getBoundingClientRect();
  if (!rect.width || !rect.height || !card.querySelector("#personal-notice-title")?.parentElement?.clientHeight
    || !action.width || !action.height || rect.left < -1 || rect.top < -1
    || rect.right > window.innerWidth + 1 || rect.bottom > window.innerHeight + 1) return false;
  for (let node: HTMLElement | null = card; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    if (style.visibility !== "visible" || style.display === "none"
      || Number(style.opacity) < (settled ? .99 : .1)) return false;
  }
  // Check overlaid content as well as layout. A hidden tab, a covered card
  // or a mounted dialog behind another layer is not a presentation.
  const x = rect.left + rect.width / 2;
  return card.contains(document.elementFromPoint(x, rect.top + rect.height / 2))
    && button.contains(document.elementFromPoint(action.left + action.width / 2, action.top + action.height / 2));
}

type InboxProps = Pick<Props, "owner" | "lang">;
function Inbox({ owner, lang }: InboxProps) {
  const [notice, setNotice] = useState<PersonalNotice | null>(null);
  const [blocked, setBlocked] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = useRef<PersonalNotice | null>(null);
  const presented = useRef<PersonalNotice | null>(null);
  const confirm = useRef<((row: PersonalNotice) => void) | null>(null);
  const refresh = useRef<(() => void) | null>(null);
  const visible = !!notice && !blocked;

  useAndroidBackHandler(() => !!card.current && !occupied());

  useEffect(() => {
    const client = createClient();
    let disposed = false;
    let active = true;
    let signedIn = false;
    let generation = 0;
    let confirming = false;
    let timer: number | undefined;
    let retries = 0;
    const live = () => !disposed && active && signedIn && document.visibilityState === "visible";
    const valid = (ticket: number) => generation === ticket && live();

    function reset() {
      ++generation;
      window.clearTimeout(timer);
      current.current = presented.current = null;
      confirming = false;
      setNotice(null);
      setError(false);
      setBusy(false);
    }
    function schedule(delay: number) {
      window.clearTimeout(timer);
      if (live()) timer = window.setTimeout(check, delay);
    }
    async function check() {
      if (!live() || confirming) return;
      const ticket = ++generation;
      try {
        await flushNoticeReceipts(owner);
        if (!valid(ticket)) return;
        const next = await fetchPersonalNotice(owner, lang);
        if (!valid(ticket)) return;
        retries = 0;
        if (current.current?.id !== next?.id) {
          current.current = next;
          presented.current = null;
          setError(false);
          setNotice(next);
        }
        // Only a pending notice polls for cancellation / other-device confirmation.
        if (next) schedule(15_000);
      } catch {
        if (!valid(ticket)) return;
        if (retries < 2) schedule(++retries * 3000);
        else if (current.current) schedule(30_000);
      }
    }

    refresh.current = () => schedule(0);
    confirm.current = row => {
      if (row !== current.current || confirming || !live() || !onScreen(card.current, button.current, false)) return;
      const ticket = ++generation;
      window.clearTimeout(timer);
      confirming = true;
      setBusy(true);
      setError(false);
      // A real tap can arrive before the second painted frame. The visible
      // button is itself evidence of presentation; queue it before the click.
      if (presented.current !== row) {
        presented.current = row;
        void recordNoticeShown(owner, row.id).catch(() => {});
      }
      // Persist the explicit action before awaiting any network response.
      void recordNoticeClick(owner, row.id).then(() => {
        if (!valid(ticket)) return;
        reset();
        schedule(400);
      }).catch(() => {
        if (!valid(ticket)) return;
        confirming = false;
        setBusy(false);
        setError(true);
        schedule(15_000);
      });
    };
    const resume = () => {
      reset();
      retries = 0;
      schedule(0);
    };
    const online = () => { if (!confirming) schedule(0); };
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      if (disposed) return;
      const matches = session?.user.id === owner;
      if (signedIn === matches) return;
      signedIn = matches;
      resume(); // RPCs run on the next task, outside the auth lock.
    });
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", online);
    window.addEventListener("pageshow", resume);
    window.addEventListener("pagehide", reset);
    let listener: { remove(): Promise<void> } | undefined;
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => {
        if (disposed || active === isActive) return;
        active = isActive;
        resume();
      }).then(handle => { if (disposed) void handle.remove(); else listener = handle; }).catch(() => {});
    }
    return () => {
      disposed = true;
      current.current = presented.current = null;
      confirm.current = refresh.current = null;
      window.clearTimeout(timer);
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", online);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("pagehide", reset);
      if (listener) void listener.remove();
    };
  }, [owner, lang]);

  // Watch only while a notice is pending. Never write a receipt for a blocked
  // dialog. Remove a stale layer before the next paint if a global modal wins.
  useEffect(() => {
    if (!notice) { setBlocked(true); return; }
    let taken = occupied();
    setBlocked(taken);
    const observer = new MutationObserver(() => {
      const next = occupied();
      if (taken === next) return;
      taken = next;
      // This callback runs after the originating React commit and before paint.
      flushSync(() => setBlocked(next));
    });
    observer.observe(document.body, {
      subtree: true, childList: true, attributeFilter: ["aria-modal", "role", "data-phase", "data-required-update-blocking"],
    });
    return () => observer.disconnect();
  }, [notice]);

  useEffect(() => {
    if (!visible || !notice) return;
    let last: HTMLDivElement | null = null;
    let frame: number;
    let retry: number | undefined;
    const row = notice;
    const scan = () => {
      if (current.current !== row || presented.current === row) return;
      const rendered = onScreen(card.current, button.current, true) ? card.current : null;
      if (rendered && rendered === last) {
        presented.current = row;
        void recordNoticeShown(owner, row.id).then(status => {
          if (current.current === row && (status === "unavailable" || status === "confirmed")) refresh.current?.();
        }).catch(() => { /* The scoped queue retries on reconnect or the next check. */ });
        return;
      }
      last = rendered;
      if (rendered) frame = requestAnimationFrame(scan);
      else retry = window.setTimeout(() => { frame = requestAnimationFrame(scan); }, 80);
    };
    frame = requestAnimationFrame(scan);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(retry); };
  }, [visible, notice, owner]);

  if (!visible || !notice) return null;
  return <PersonalNoticeDialog key={notice.id} lang={lang} notice={notice}
    cardRef={card} buttonRef={button} busy={busy} error={error} onConfirm={() => confirm.current?.(notice)} />;
}
