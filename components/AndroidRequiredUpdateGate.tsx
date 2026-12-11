"use client";

import { useEffect, useState } from "react";
import { App } from "@capacitor/app";
import { usePathname } from "next/navigation";
import RequiredUpdatePopup from "@/components/RequiredUpdatePopup";
import {
  detectAndroid224RequiredUpdatePopup,
  openRequiredUpdateStore,
  shouldCheckAndroid224RequiredUpdate,
  type NativeUpdatePrompt,
} from "@/lib/requiredUpdate";

const keepUpdateOpen = () => {};
const openGooglePlay = () => openRequiredUpdateStore("android");

/** Home owns its popup queue. Other routes enforce only the Android campaign. */
export default function AndroidRequiredUpdateGate() {
  const pathname = usePathname();
  const [prompt, setPrompt] = useState<NativeUpdatePrompt | null>(null);

  useEffect(() => {
    if (pathname === "/") {
      setPrompt(null);
      return;
    }

    let cancelled = false;
    let listener: { remove: () => Promise<void> } | null = null;
    const checkVersion = async () => {
      const next = await detectAndroid224RequiredUpdatePopup();
      if (!cancelled) setPrompt(next);
    };
    void checkVersion();

    if (shouldCheckAndroid224RequiredUpdate()) {
      void App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) void checkVersion();
      }).then(handle => {
        if (cancelled) void handle.remove().catch(() => {});
        else listener = handle;
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
      if (listener) void listener.remove().catch(() => {});
    };
  }, [pathname]);

  if (pathname === "/" || !prompt) return null;

  return (
    <RequiredUpdatePopup
      platform={prompt.platform}
      mandatory={true}
      campaignId={prompt.campaignId}
      onUpdate={openGooglePlay}
      onClose={keepUpdateOpen}
    />
  );
}
