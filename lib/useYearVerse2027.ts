"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { getLocalDateString } from "@/lib/date";
import type { Lang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase";
import { getPreferredTranslationForLang, getStoredLang } from "@/lib/useLang";
import { claimYearVerse, isYearVerseOpen, loadYearVerse, type YearVerseClaim } from "@/lib/yearVerse2027";

type Options = {
  userId: string | null;
  enabled: boolean;
  localDate: string;
  lang: Lang;
  preferredTranslation?: unknown;
  preferredLanguage?: unknown;
};

type Status = { owner: string } & (
  | { phase: "checking" | "unavailable" | "offered" | "dismissed" | "drawing" }
  | { phase: "result" | "claimed"; claim: YearVerseClaim }
);

export function useYearVerse2027({
  userId, enabled, localDate, lang, preferredTranslation, preferredLanguage,
}: Options) {
  const [status, setStatus] = useState<Status | null>(null);
  const current = useRef<Status | null>(null);
  const read = useRef<AbortController | null>(null);
  const draw = useRef<AbortController | null>(null);
  const publish = useCallback((next: Status | null) => {
    current.current = next;
    setStatus(next);
  }, []);
  const view = status?.owner === userId ? status : null;
  const active = view?.phase === "drawing" || view?.phase === "result";
  // A draw started in the event window keeps its result even across midnight.
  // Only an ordinary authenticated Home visit can start a new offer.
  const owner = active || (enabled && isYearVerseOpen(localDate)) ? userId : null;

  useEffect(() => {
    if (!owner) { publish(null); return; }
    let disposed = false;
    let validAccount = true;
    let nativeActive = true;
    let foreground = document.visibilityState !== "hidden";
    let listener: { remove(): Promise<void> } | undefined;

    async function refresh(newVisit = false) {
      if (disposed || !foreground || !validAccount || !owner || !isYearVerseOpen(getLocalDateString())) return;
      const previous = current.current?.owner === owner ? current.current.phase : null;
      if (previous === "drawing" || previous === "result" || previous === "claimed"
        || (previous === "dismissed" && !newVisit) || read.current) return;
      const request = new AbortController();
      read.current = request;
      publish({ owner, phase: "checking" });
      try {
        const claimed = await loadYearVerse(owner, request.signal);
        if (read.current === request) publish(claimed ? { owner, phase: "claimed", claim: claimed } : { owner, phase: "offered" });
      } catch {
        // Only an explicit unclaimed response may open the dialog.
        if (read.current === request) publish({ owner, phase: "unavailable" });
      } finally {
        if (read.current === request) read.current = null;
      }
    }

    const stopReading = () => {
      read.current?.abort();
      read.current = null;
    };
    const updateForeground = () => {
      const next = nativeActive && document.visibilityState !== "hidden";
      if (disposed || next === foreground) return;
      foreground = next;
      if (foreground) void refresh(true);
      else stopReading();
    };
    const retry = () => { void refresh(); };
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event, session) => {
      if (disposed) return;
      if (event === "SIGNED_OUT" || session?.user.id !== owner) {
        validAccount = false;
        stopReading();
        draw.current?.abort();
        draw.current = null;
        publish({ owner, phase: "unavailable" });
      } else if (!validAccount) {
        validAccount = true;
        // Do not call another Supabase method from inside the auth lock.
        window.setTimeout(() => { if (!disposed) void refresh(true); }, 0);
      }
    });
    void refresh();
    window.addEventListener("online", retry);
    window.addEventListener("focus", retry);
    document.addEventListener("visibilitychange", updateForeground);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => {
        nativeActive = isActive;
        updateForeground();
      }).then(handle => {
        if (disposed) void handle.remove();
        else listener = handle;
      }).catch(() => {});
    }
    return () => {
      disposed = true;
      stopReading();
      draw.current?.abort();
      draw.current = null;
      subscription.unsubscribe();
      window.removeEventListener("online", retry);
      window.removeEventListener("focus", retry);
      document.removeEventListener("visibilitychange", updateForeground);
      if (listener) void listener.remove();
    };
  }, [owner, publish]);

  const onClaim = useCallback(async () => {
    const state = current.current;
    if (!owner || state?.owner !== owner || state.phase !== "offered" || !isYearVerseOpen(getLocalDateString())) {
      throw new Error("Year verse unavailable");
    }
    const translationId = getPreferredTranslationForLang(getStoredLang() ?? lang, preferredTranslation, preferredLanguage);
    const request = new AbortController();
    draw.current = request;
    publish({ owner, phase: "drawing" });
    try {
      const claim = await claimYearVerse(owner, translationId, request.signal);
      if (draw.current !== request) throw new DOMException("Aborted", "AbortError");
      publish({ owner, phase: "result", claim });
      return claim;
    } catch (error) {
      if (draw.current === request) publish({ owner, phase: "offered" });
      throw error;
    } finally {
      if (draw.current === request) draw.current = null;
    }
  }, [owner, lang, preferredTranslation, preferredLanguage, publish]);

  const onClose = useCallback(() => {
    const state = current.current;
    if (!owner || state?.owner !== owner || state.phase === "drawing") return;
    if (state.phase === "result") publish({ owner, phase: "claimed", claim: state.claim });
    if (state.phase === "offered") publish({ owner, phase: "dismissed" });
  }, [owner, publish]);

  return {
    checking: !!owner && (!view || view.phase === "checking"),
    offered: !!owner && view?.phase === "offered",
    active,
    claim: view?.phase === "result" ? view.claim : null,
    // Reuse the verified receipt for Home without a second event lookup.
    savedClaim: view?.phase === "claimed" ? view.claim : null,
    onClaim,
    onClose,
  };
}
