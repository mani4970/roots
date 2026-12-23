"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import { CHRISTMAS_GREETING_MS as duration, playChristmasFireworks } from "./christmasFireworks";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { storageGet, storageSet } from "@/lib/clientStorage";
import { CHRISTMAS_DAY } from "@/lib/christmasLoading";
import { getLocalDateString } from "@/lib/date";
import type { Lang } from "@/lib/i18n";
import { getUserCampaignLocalStorageKey } from "@/lib/userCampaignImpressions";
import styles from "./ChristmasGreeting.module.css";

const greetings: Record<Lang, [string, string, string]> = {
  ko: ["기쁜 성탄절", "예수님,", "생일 축하드려요!"],
  en: ["Merry Christmas", "Happy birthday,", "Jesus!"],
  de: ["Frohe Weihnachten", "Alles Gute zum", "Geburtstag, Jesus!"],
  fr: ["Joyeux Noël", "Joyeux anniversaire,", "Jésus !"],
  es: ["Feliz Navidad", "¡Feliz cumpleaños,", "Jesús!"],
};

const seen = new Set<string>();

// Read the device receipt once per eligible account. The same render that
// removes the greeting releases queued dialogs, even if storage is unavailable.
export function useChristmasGreeting(owner: string | null) {
  const [released, setReleased] = useState<string | null>(null);
  const key = useMemo(() => {
    if (!owner) return null;
    const id = getUserCampaignLocalStorageKey("christmas_greeting_2026", owner);
    return seen.has(id) || storageGet(id) === "1" ? null : id;
  }, [owner]);
  const finish = useCallback((completed: boolean) => {
    if (!key) return;
    if (completed) {
      seen.add(key);
      storageSet(key, "1");
    }
    setReleased(key);
  }, [key]);
  return { pending: !!key && released !== key, finish };
}

function Lights() {
  return (
    <>
      <div className={styles.glow} />
      <div className={styles.sky} />
      <svg className={styles.town} viewBox="0 0 124 30" preserveAspectRatio="none" shapeRendering="crispEdges">
        <path fill="#3454a3" d="M0 26h11v-3h10v-3h8v-2h10v-2h12v-2h11v2h9v2h17v-2h10v-2h12v-3h14v19H0z"/>
        <path fill="#1e3579" d="M0 30v-6h17v-2h8v-3h7v-2h3v-6h4V9h5v2h4v5h7v4h10v3h15v-3h6v-8h3v-2h2V8h5v2h2v2h3v5h6v-6h3V6h1V4h1V3h3v1h1v2h1v7h7v17z"/>
        <path fill="#121f54" d="M0 30v-2h17v-2h18v-3h6v-5h7v-2h3v-2h5v2h2v2h4v6h6v-3h8v-3h1v-1h5v1h1v7h8v-6h12v-4h3v-2h5v2h3v5h4v-3h6v13z"/>
        <path fill="#ffcc72" d="M39 13h2v3h-2zm7 7h2v3h-2zm7-1h2v4h-2zm17 4h2v2h-2zm8-3h2v3h-2zm12-7h2v3h-2zm6 1h2v2h-2zm-1 8h2v3h-2zm10-5h2v3h-2zm5 0h1v2h-1zm3-10h1v3h-1zm6 13h2v3h-2z"/>
      </svg>
    </>
  );
}

export default function ChristmasGreeting({ lang, onFinish }: {
  lang: Lang; onFinish: (completed: boolean) => void;
}) {
  const [image, setImage] = useState<"loading" | "ready" | "missing">("loading");
  const [playing, setPlaying] = useState(false);
  const layer = useRef<HTMLDivElement>(null);
  const gold = useRef<HTMLCanvasElement>(null);
  const available = useRef<() => boolean>(() => false);

  // A stalled optional image must not stall the queue. The text, town
  // and fireworks still get the full duration in the existing no-art layout.
  useEffect(() => {
    if (image !== "loading") return;
    const timeout = window.setTimeout(() => setImage("missing"), 1500);
    return () => window.clearTimeout(timeout);
  }, [image]);

  // Start the clock only after React commits the visible layer. The same
  // duration applies with reduced motion or when canvas isn't available.
  useEffect(() => {
    const node = layer.current;
    if (!playing || !node) return;
    const stop = gold.current && playChristmasFireworks(gold.current, node);
    let timer: number | undefined;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        if (node.isConnected && available.current()) onFinish(true);
      }, duration);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      stop?.();
    };
  }, [playing, onFinish]);

  useEffect(() => {
    const node = layer.current;
    if (!node?.parentElement || image === "loading") return;
    let active = true;
    let inView = false;
    let disposed = false;
    let offscreen: number | undefined;
    let listener: { remove(): Promise<void> } | undefined;
    const foreground = () => active && document.visibilityState === "visible"
      && getLocalDateString() === CHRISTMAS_DAY;
    available.current = () => foreground() && inView &&
      !document.querySelector('[role="dialog"][aria-modal="true"],.home-received-gift-backdrop');
    function check() {
      if (disposed) return;
      setPlaying(available.current());
      // An intentionally scrolled-away map cannot hold notices forever.
      // Leave it unseen so the next ordinary visit can play the greeting.
      if (inView || !foreground()) {
        window.clearTimeout(offscreen);
        offscreen = undefined;
      } else if (offscreen === undefined) {
        offscreen = window.setTimeout(() => {
          if (!disposed && !inView && foreground()) onFinish(false);
        }, duration);
      }
    }

    // A landscape phone has very little map space between the header
    // and bottom tabs. Fit the greeting, without resizing or scrolling Home.
    const rail = node.parentElement;
    const section = rail.parentElement;
    const bottomNav = document.querySelector<HTMLElement>(".bottom-nav");
    const fit = () => {
      const area = rail.getBoundingClientRect();
      const nav = bottomNav?.getBoundingClientRect();
      const bottom = nav && nav.width > nav.height && nav.height > 0 ? nav.top : window.innerHeight;
      const zoom = area.width / (rail.offsetWidth || area.width || 1) || 1;
      const space = (bottom - area.top - 4) / zoom;
      // If the return reminder adds a row, keep even the shortest banner
      // between the Home header and the tabs without moving either one.
      const above = section ? Math.max(0, (area.top - section.getBoundingClientRect().top) / zoom) : 0;
      const lift = Math.min(above, Math.max(0, 76 - space));
      node.style.setProperty("--greeting-top", -lift + "px");
      node.style.setProperty("--greeting-height", Math.max(68, space + lift) + "px");
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(rail);
    if (section) resize.observe(section);
    if (bottomNav) resize.observe(bottomNav);
    window.addEventListener("resize", fit);

    // Manual dialogs and a backgrounded app interrupt playback without a receipt.
    const dialogs = new MutationObserver(check);
    dialogs.observe(document.body, { childList: true, subtree: true });
    const map = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting && entry.intersectionRatio >= .5;
      check();
    }, { threshold: .5 });
    map.observe(node);
    document.addEventListener("visibilitychange", check);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => {
        active = isActive;
        check();
      }).then(handle => {
        if (disposed) void handle.remove();
        else listener = handle;
      }).catch(() => {});
    }
    check();
    return () => {
      disposed = true;
      available.current = () => false;
      window.clearTimeout(offscreen);
      if (listener) void listener.remove();
      resize.disconnect();
      window.removeEventListener("resize", fit);
      dialogs.disconnect();
      map.disconnect();
      document.removeEventListener("visibilitychange", check);
    };
  }, [image, onFinish]);

  const [caption, first, second] = greetings[lang];
  return (
    <div ref={layer} className={styles.greeting} lang={lang} data-playing={playing || undefined}
      data-no-art={image === "missing" || undefined} aria-hidden={!playing}
      style={{ "--duration": duration + "ms" } as CSSProperties}>
      {image !== "missing" && (
        <Image src="/images/seasonal/advent-2026/calendar.webp" className={styles.nativity}
          alt="" width={1296} height={1536} sizes="(min-width: 960px) 360px, 210px"
          draggable={false} loading="eager" onLoad={() => setImage(state => state === "loading" ? "ready" : state)} onError={() => setImage("missing")} />
      )}
      <div aria-hidden="true"><Lights /></div>
      {playing && createPortal(
        <canvas aria-hidden="true" ref={gold} className={styles.fireworks} />,
        document.body,
      )}
      <div className={styles.message}>
        <span>{caption}</span>
        <strong>{first}<br />{second}</strong>
      </div>
    </div>
  );
}
