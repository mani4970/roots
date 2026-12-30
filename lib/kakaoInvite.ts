"use client";

import { Capacitor, registerPlugin } from "@capacitor/core";
import { kakaoInviteFeed, kakaoInvitePath, type KakaoInvite } from "@/lib/kakaoInviteLink";

const javascriptKey = process.env.NEXT_PUBLIC_KAKAO_JAVASCRIPT_KEY?.trim() || "";
const native = registerPlugin<{
  status(): Promise<{ scheme: string; installed: boolean }>;
}>("RootsKakaoInvite");

type Feed = NonNullable<ReturnType<typeof kakaoInviteFeed>>;
type KakaoSdk = {
  init(key: string): void;
  isInitialized(): boolean;
  Share: { sendDefault(feed: Feed): void | Promise<void> };
};
type ShareResult = "opened" | "failed" | "unavailable" | "cancelled";

function getSdk(): KakaoSdk | undefined {
  return (window as Window & { Kakao?: KakaoSdk }).Kakao;
}

function hasNativeBridge() {
  return Capacitor.isPluginAvailable("RootsKakaoInvite");
}

export function canShareKakaoInvite(): boolean {
  return typeof window !== "undefined" && /^[a-f0-9]{32}$/i.test(javascriptKey) &&
    (!Capacitor.isNativePlatform() || hasNativeBridge());
}

async function nativeStatus() {
  let timer: number | undefined;
  try {
    return await Promise.race([
      native.status(),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("Kakao bridge unavailable")), 4000);
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

// Inbound routing must also work during a staged rollout before the web SDK
// is enabled or if the sender's CDN is unavailable.
export async function resolveNativeKakaoInvite(raw: string) {
  if (!Capacitor.isNativePlatform() || !hasNativeBridge() || !/^kakao[a-f0-9]{32}:\/\/kakaolink[/?]/i.test(raw)) return null;
  try {
    const status = await nativeStatus();
    return kakaoInvitePath(raw, status.scheme);
  } catch {
    return null;
  }
}

let loading: Promise<KakaoSdk> | undefined;
function loadSdk(): Promise<KakaoSdk> {
  if (loading) return loading;
  loading = new Promise<KakaoSdk>((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = window.setTimeout(fail, 7500);
    function finish() {
      window.clearTimeout(timeout);
      script.onerror = null;
      script.onload = null;
    }
    function fail() {
      finish();
      script.remove();
      reject(new Error("Kakao Share unavailable"));
    }
    script.onload = () => {
      try {
        const sdk = getSdk();
        if (!sdk) return fail();
        if (!sdk.isInitialized()) sdk.init(javascriptKey);
        if (!sdk.isInitialized() || typeof sdk.Share?.sendDefault !== "function") return fail();
        finish();
        resolve(sdk);
      } catch {
        fail();
      }
    };
    script.onerror = fail;
    // Keep URL and SRI paired with the official Kakao JS share tutorial.
    script.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js";
    script.integrity = "sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj";
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "origin";
    script.async = true;
    document.head.appendChild(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

// Preload only on visible invite controls. A ready SDK can open a desktop
// popup in the original click, and blocking the CDN cannot block regular share.
export function prepareKakaoInvite(): void {
  if (canShareKakaoInvite()) void loadSdk().catch(() => undefined);
}

export async function shareKakaoInvite(input: KakaoInvite, signal?: AbortSignal): Promise<ShareResult> {
  if (signal?.aborted) return "cancelled";
  if (!canShareKakaoInvite()) return "unavailable";
  const feed = kakaoInviteFeed(input);
  if (!feed) return "failed";
  try {
    if (Capacitor.isNativePlatform()) {
      const { installed } = await nativeStatus();
      if (signal?.aborted) return "cancelled";
      if (!installed) return "unavailable";
    }
    const sdk = await loadSdk();
    if (signal?.aborted || document.visibilityState === "hidden") return "cancelled";
    // Avoid a delayed automatic popup after the user's gesture has expired.
    if (!Capacitor.isNativePlatform() && navigator.userActivation?.isActive === false) return "failed";
    await sdk.Share.sendDefault(feed);
    // Hand-off only. The SDK cannot confirm the user sent the message.
    return "opened";
  } catch {
    return signal?.aborted ? "cancelled" : "failed";
  }
}
