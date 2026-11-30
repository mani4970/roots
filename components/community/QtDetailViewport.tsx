"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

function preserveStyles(element: HTMLElement, properties: string[]) {
  const saved = properties.map(property => [
    property, element.style.getPropertyValue(property), element.style.getPropertyPriority(property),
  ]);
  return () => saved.forEach(([property, value, priority]) => {
    if (value) element.style.setProperty(property, value, priority);
    else element.style.removeProperty(property);
  });
}

export function isIosPhone() {
  if (typeof document === "undefined") return false;
  const { nativePlatform, nativeFormFactor } = document.documentElement.dataset;
  if (nativePlatform) return nativePlatform === "ios" && nativeFormFactor === "phone";
  return /iPhone|iPod/i.test(navigator.userAgent);
}

/** Keep the iPhone backdrop and reader in the same fixed scene from their first paint. */
export default function QtDetailViewport({ rootRef, children }: {
  rootRef: RefObject<HTMLDivElement>;
  children: ReactNode;
}) {
  const backdropRef = useRef<HTMLDivElement>(null);

  // The notification dialog releases its body overflow lock in a passive cleanup.
  // Capture the restored value even when its replacement mounts in the same commit.
  useEffect(() => {
    const body = document.body;
    const restore = preserveStyles(body, ["overflow"]);
    body.style.overflow = "hidden";
    return restore;
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const backdrop = backdropRef.current;
    if (!root || !backdrop) return;

    const body = document.body;
    const html = document.documentElement;
    const viewport = window.visualViewport;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const restoreHtml = preserveStyles(html, ["overflow", "scroll-behavior"]);
    const restoreRoot = preserveStyles(root, [
      "--qt-modal-viewport-top", "--qt-modal-viewport-height", "--qt-modal-viewport-bottom",
    ]);
    let frame = 0;
    let revealFocusedComposer = false;
    let activeComposerInput: HTMLTextAreaElement | null = null;
    let previousHeight = viewport?.height ?? window.innerHeight;
    let sceneHeight = Math.max(previousHeight, window.innerHeight, html.clientHeight);
    let restoreInputLock: (() => void) | undefined;

    // Reading locks background scrolling without translating the document.
    html.style.overflow = "hidden";
    html.style.scrollBehavior = "auto";

    function restorePagePosition() {
      if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
        window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      }
    }

    function lockForInput() {
      if (restoreInputLock) return;
      restoreInputLock = preserveStyles(body, ["position", "top", "left", "right", "width"]);
      body.style.position = "fixed";
      body.style.top = `${-scrollY}px`;
      body.style.left = `${-scrollX}px`;
      body.style.right = "0";
      body.style.width = "100%";
    }

    function getFocusedComposer() {
      const input = document.activeElement;
      if (!(input instanceof HTMLTextAreaElement) || !root!.contains(input)
        || input.disabled || input.readOnly) return null;
      const composer = input.closest<HTMLElement>("[data-qt-comment-composer]");
      return composer && root!.contains(composer) ? { input, composer } : null;
    }

    function updateViewport() {
      frame = 0;
      const focusedComposer = getFocusedComposer();
      activeComposerInput = focusedComposer?.input ?? null;

      // Reading uses the dialog's normal full-viewport CSS. A stale reduced
      // visualViewport must not clip a reflection opened without an editor.
      if (!focusedComposer) {
        root!.style.removeProperty("--qt-modal-viewport-top");
        root!.style.removeProperty("--qt-modal-viewport-height");
        root!.style.removeProperty("--qt-modal-viewport-bottom");
        if (restoreInputLock) {
          restoreInputLock();
          restoreInputLock = undefined;
          restorePagePosition();
        }
        // The layout viewport sizes the scene while reading, including after rotation.
        // Keep the solid backdrop under the accessory bar until its dismissal finishes.
        const height = viewport?.height ?? window.innerHeight;
        const top = viewport?.offsetTop ?? 0;
        if (height >= window.innerHeight - 1 && top <= 1) {
          backdrop!.style.removeProperty("--qt-modal-backdrop-top");
          backdrop!.style.removeProperty("--qt-modal-backdrop-height");
          sceneHeight = Math.max(window.innerHeight, html.clientHeight);
        }
        previousHeight = height;
        revealFocusedComposer = false;
        return;
      }

      lockForInput();
      const height = viewport?.height ?? window.innerHeight;
      const top = viewport?.offsetTop ?? 0;
      if (!Number.isFinite(height) || height <= 0) return;

      // iOS's accessory bar can expose space beyond visualViewport.height.
      // Keep a full scene behind it through resize, pan, blur and cancellation.
      sceneHeight = Math.max(sceneHeight, height, window.innerHeight, html.clientHeight);
      backdrop!.style.setProperty("--qt-modal-backdrop-top", `${Math.max(0, top)}px`);
      backdrop!.style.setProperty("--qt-modal-backdrop-height", `${sceneHeight}px`);
      root!.style.setProperty("--qt-modal-viewport-top", `${top}px`);
      root!.style.setProperty("--qt-modal-viewport-height", `${height}px`);
      root!.style.setProperty("--qt-modal-viewport-bottom", "auto");

      const reveal = revealFocusedComposer || Math.abs(height - previousHeight) > 1;
      revealFocusedComposer = false;
      previousHeight = height;
      if (!reveal) return;
      const { input, composer } = focusedComposer;

      const bounds = root!.getBoundingClientRect();
      const whole = composer.getBoundingClientRect();
      // A manually enlarged editor can exceed the visible area. Keep its input
      // usable then, rather than oscillating between its top and bottom edges.
      const target = whole.height <= bounds.height - 24 ? whole : input.getBoundingClientRect();
      if (target.bottom > bounds.bottom - 12) root!.scrollTop += target.bottom - bounds.bottom + 12;
      else if (target.top < bounds.top + 12) root!.scrollTop -= bounds.top + 12 - target.top;
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(updateViewport);
    }
    function onFocus(event: FocusEvent) {
      if (event.target instanceof HTMLTextAreaElement && getFocusedComposer()) {
        lockForInput();
        revealFocusedComposer = true;
      }
      schedule();
    }
    function onVisibilityChange() {
      if (document.visibilityState === "visible") schedule();
    }

    // Cancelling an inline reply/edit can remove its focused textarea without
    // a bubbling focusout event. Restore reading geometry in that case too.
    const composerObserver = new MutationObserver(() => {
      if (activeComposerInput && (!root.contains(activeComposerInput)
        || activeComposerInput.disabled || activeComposerInput.readOnly)) schedule();
    });
    composerObserver.observe(root, {
      childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "readonly"],
    });

    updateViewport();
    root.addEventListener("focusin", onFocus);
    // Re-read activeElement on the next frame, after focus has moved. Moving
    // between two composers must not briefly reset the input viewport.
    root.addEventListener("focusout", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("pageshow", schedule);
    document.addEventListener("visibilitychange", onVisibilityChange);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      composerObserver.disconnect();
      root.removeEventListener("focusin", onFocus);
      root.removeEventListener("focusout", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("pageshow", schedule);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      restoreRoot();
      restoreInputLock?.();
      restoreHtml();
      restorePagePosition();
    };
  }, [rootRef]);

  return createPortal(
    <div className="roots-community-phase2d" style={{ position: "fixed", inset: 0, zIndex: 100 }}>
      <div
        ref={backdropRef}
        data-qt-detail-backdrop
        aria-hidden="true"
        onPointerDown={event => event.preventDefault()}
        style={{
          position: "absolute", top: 0, left: 0, right: 0,
          height: "calc(var(--qt-modal-backdrop-height, 100%) + var(--qt-modal-backdrop-top, 0px))",
          minHeight: "100lvh",
          background: "linear-gradient(var(--community-detail-overlay), var(--community-detail-overlay)), var(--bg)",
        }}
      />
      {children}
    </div>,
    document.body,
  );
}
