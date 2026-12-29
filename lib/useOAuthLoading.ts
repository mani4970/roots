"use client";

import { useEffect, useRef, useState } from "react";
import { Browser } from "@capacitor/browser";
import { isCapacitorApp } from "@/lib/authRedirect";
import type { OAuthProvider } from "@/lib/nativeOAuth";

type Attempt = { busy: boolean; dispose: () => void };
let claimNative: (() => () => void) | undefined;

// The bridge takes over before it closes the browser. Only failure should
// release the buttons here. A successful redirect unmounts the screen.
export function claimOAuthCallback() {
  return claimNative?.();
}

export function useOAuthLoading() {
  const [oauthLoading, setLoading] = useState<OAuthProvider | null>(null);
  const current = useRef<Attempt | null>(null);
  useEffect(() => () => {
    current.current?.dispose();
    current.current = null;
  }, []);

  function beginOAuth(provider: OAuthProvider) {
    if (current.current?.busy) return;
    current.current?.dispose();

    let stopWatching: (() => void) | undefined;
    function dispose() {
      if (claimNative === claim) claimNative = undefined;
      stopWatching?.();
      stopWatching = undefined;
    }

    function release() {
      if (current.current !== attempt) return;
      dispose();
      current.current = null;
      setLoading(null);
    }

    function claim() {
      dispose();
      // A late deep link can arrive after dismissal. Lock again for the
      // exchange, without starting another request or changing the session.
      attempt.busy = true;
      setLoading(provider);
      return release;
    }

    const attempt = { busy: true, dispose };
    current.current = attempt;
    setLoading(provider);

    if (isCapacitorApp()) {
      claimNative = claim;
      let timer: number | undefined;
      let finished = false;
      function waitForCallback() {
        window.clearTimeout(timer);
        // Android can report dismissal before the app is visible or before
        // appUrlOpen. Only count the grace period while the screen is visible.
        if (document.hidden) return;
        timer = window.setTimeout(() => {
          if (claimNative !== claim || document.hidden) return;
          stopWatching?.();
          stopWatching = undefined;
          attempt.busy = false;
          setLoading(null);
        }, 500);
      }
      const listener = Browser.addListener("browserFinished", () => {
        if (claimNative !== claim || finished) return;
        finished = true;
        document.addEventListener("visibilitychange", waitForCallback);
        waitForCallback();
      }).catch(() => null);
      stopWatching = () => {
        window.clearTimeout(timer);
        document.removeEventListener("visibilitychange", waitForCallback);
        void listener.then(handle => handle?.remove()).catch(() => {});
      };
    } else {
      // A regular web redirect can return via Back with React state still cached.
      const onReturn = (event: PageTransitionEvent) => { if (event.persisted) release(); };
      window.addEventListener("pageshow", onReturn);
      stopWatching = () => window.removeEventListener("pageshow", onReturn);
    }
    return release;
  }

  return { oauthLoading, beginOAuth };
}
