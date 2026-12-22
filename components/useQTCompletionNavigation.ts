"use client";

import { useLayoutEffect } from "react";
import { useAndroidBackHandler } from "@/lib/androidBackNavigation";

/** Navigation is locked for the whole mounted sequence, including the final CTA. */
export function useQTCompletionNavigation() {
  // The writer and photo page also consume Back. This covers /qt/complete
  // and keeps the normal Capacitor bridge (including native sharing) intact.
  useAndroidBackHandler(() => true);

  useLayoutEffect(() => {
    const stopSidebar = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".roots-qt-shell .bottom-nav a")) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const stopBack = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      if ((event.repeat && (event.key === "Enter" || event.key === " "))
          || event.key === "Escape" || event.key === "BrowserBack" || event.key === "GoBack"
          || event.key === "Backspace" || (event.altKey && event.key === "ArrowLeft")
          || (event.metaKey && event.key === "[")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("click", stopSidebar, true);
    window.addEventListener("auxclick", stopSidebar, true);
    window.addEventListener("keydown", stopBack, true);
    return () => {
      window.removeEventListener("click", stopSidebar, true);
      window.removeEventListener("auxclick", stopSidebar, true);
      window.removeEventListener("keydown", stopBack, true);
    };
  }, []);
}
