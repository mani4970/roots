"use client";

import { useEffect, useRef } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Download } from "lucide-react";
import { useLang } from "@/lib/useLang";
import { getRequiredUpdateText } from "@/lib/requiredUpdateText";
import type { RequiredUpdatePlatform } from "@/lib/requiredUpdate";
import { ANDROID_224_UPDATE_CAMPAIGN_ID, IPHONE_222_UPDATE_CAMPAIGN_ID } from "@/lib/requiredUpdate";

type RequiredUpdatePopupProps = {
  platform: RequiredUpdatePlatform;
  mandatory: boolean;
  campaignId?: string;
  onUpdate: () => void;
  onClose: () => void;
};

export default function RequiredUpdatePopup({ platform, mandatory, campaignId, onUpdate, onClose }: RequiredUpdatePopupProps) {
  const lang = useLang();
  const copy = getRequiredUpdateText(lang, mandatory, campaignId);
  const updateRef = useRef<HTMLButtonElement | null>(null);
  const isVersionUpdateGate = campaignId === IPHONE_222_UPDATE_CAMPAIGN_ID
    || campaignId === ANDROID_224_UPDATE_CAMPAIGN_ID;
  const blocksAndroidBack = platform === "android" && mandatory
    && campaignId === ANDROID_224_UPDATE_CAMPAIGN_ID;

  useEffect(() => {
    if (!isVersionUpdateGate) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = requestAnimationFrame(() => updateRef.current?.focus({ preventScroll: true }));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab" && event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      updateRef.current?.focus({ preventScroll: true });
    };
    const onFocus = (event: FocusEvent) => {
      if (event.target !== updateRef.current) updateRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocus);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocus);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [campaignId, isVersionUpdateGate]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let listener: { remove: () => Promise<void> } | null = null;

    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
      void App.addListener("backButton", () => {
        if (!mandatory) onClose();
      }).then(handle => {
        if (cancelled) {
          void handle.remove();
          return;
        }
        listener = handle;
      });
    }

    return () => {
      cancelled = true;
      if (listener) void listener.remove();
    };
  }, [mandatory, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="required-update-title"
      data-required-update-platform={platform}
      data-required-update-blocking={blocksAndroidBack ? "true" : undefined}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: isVersionUpdateGate ? 30000 : 500,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "calc(18px + env(safe-area-inset-top)) 22px calc(18px + env(safe-area-inset-bottom))",
        background: "rgba(26,28,30,0.88)",
        backdropFilter: "blur(10px)",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 350,
          maxHeight: isVersionUpdateGate ? "100%" : undefined,
          overflowY: isVersionUpdateGate ? "auto" : undefined,
          borderRadius: 30,
          border: "1px solid rgba(122,157,122,0.32)",
          background: "var(--bg2)",
          padding: "30px 22px 22px",
          textAlign: "center",
          boxShadow: "0 20px 64px rgba(0,0,0,0.34)",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 82,
            height: 82,
            margin: "0 auto 16px",
            borderRadius: 27,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(180deg, rgba(232,197,71,0.2), rgba(122,157,122,0.12))",
            border: "1px solid rgba(232,197,71,0.3)",
            color: "var(--sage-dark)",
          }}
        >
          <Download size={36} strokeWidth={2.2} />
        </div>

        <h2
          id="required-update-title"
          style={{
            margin: "0 0 13px",
            color: "var(--text)",
            fontSize: 22,
            fontWeight: 950,
            lineHeight: 1.35,
          }}
        >
          {copy.title}
        </h2>

        <p
          style={{
            margin: "0 0 22px",
            color: "var(--text2)",
            fontSize: 14,
            fontWeight: 700,
            lineHeight: 1.75,
            whiteSpace: "pre-line",
          }}
        >
          {copy.body}
        </p>

        <button
          ref={updateRef}
          type="button"
          onClick={onUpdate}
          className="btn-sage"
          style={{ width: "100%", minHeight: 50, justifyContent: "center", fontSize: 14, fontWeight: 900 }}
        >
          {copy.updateNow}
        </button>

        {!mandatory && copy.later && (
          <button
            type="button"
            onClick={onClose}
            className="btn-outline"
            style={{ width: "100%", minHeight: 46, marginTop: 10, justifyContent: "center", fontSize: 13, fontWeight: 800 }}
          >
            {copy.later}
          </button>
        )}
      </div>
    </div>
  );
}
