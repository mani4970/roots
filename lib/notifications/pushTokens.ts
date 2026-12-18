"use client";

import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import { PushNotifications, type PermissionStatus, type Token } from "@capacitor/push-notifications";
import { ensureDefaultPushNotificationPreferences } from "@/lib/notifications/preferences";
import { createClient } from "@/lib/supabase";

export type RootsPushTokenRegistrationStatus =
  | "registered"
  | "unavailable"
  | "disabled_by_user"
  | "permission_denied"
  | "registration_failed"
  | "missing_user";

export type RootsPushTokenRegistrationResult = {
  ok: boolean;
  status: RootsPushTokenRegistrationStatus;
  permission?: PermissionStatus["receive"];
  platform?: "ios" | "android";
  tokenProvider?: "apns" | "fcm";
  error?: string;
};

const PUSH_REGISTRATION_TIMEOUT_MS = 18000;

function getNativePushPlatform(): "ios" | "android" | null {
  if (typeof window === "undefined") return null;

  try {
    if (!Capacitor.isNativePlatform()) return null;
    const platform = Capacitor.getPlatform();
    if (platform === "ios" || platform === "android") return platform;
    return null;
  } catch {
    return null;
  }
}

export function isNativePushNotificationsAvailable() {
  const platform = getNativePushPlatform();
  if (!platform) return false;

  try {
    if (typeof Capacitor.isPluginAvailable === "function") {
      return Capacitor.isPluginAvailable("PushNotifications");
    }
    return true;
  } catch {
    return false;
  }
}

function tokenProviderForPlatform(platform: "ios" | "android"): "apns" | "fcm" {
  return platform === "ios" ? "apns" : "fcm";
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return "Unknown push notification error.";
  }
}

async function getCurrentUserId() {
  const supabase = createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  return data.user?.id ?? null;
}

async function ensurePushPermission(): Promise<PermissionStatus> {
  const current = await PushNotifications.checkPermissions();
  if (current.receive === "granted") return current;
  if (current.receive !== "prompt") return current;
  return PushNotifications.requestPermissions();
}

async function waitForRegistrationToken(timeout = PUSH_REGISTRATION_TIMEOUT_MS): Promise<string> {
  let registrationHandle: PluginListenerHandle | null = null;
  let errorHandle: PluginListenerHandle | null = null;
  let timeoutId: number | null = null;
  let done = false;

  const cleanup = () => {
    done = true;
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
      timeoutId = null;
    }
    void registrationHandle?.remove();
    void errorHandle?.remove();
  };

  return new Promise<string>(async (resolve, reject) => {
    timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error("Push registration timed out."));
    }, timeout);

    try {
      registrationHandle = await PushNotifications.addListener("registration", (token: Token) => {
        cleanup();
        if (token.value) {
          resolve(token.value);
        } else {
          reject(new Error("Push registration returned an empty token."));
        }
      });

      if (done) { void registrationHandle.remove(); return; }
      errorHandle = await PushNotifications.addListener("registrationError", (error) => {
        cleanup();
        reject(new Error(error?.error || "Push registration failed."));
      });

      if (done) { void errorHandle.remove(); return; }
      await PushNotifications.register();
    } catch (error) {
      cleanup();
      reject(error);
    }
  });
}

// A random installation key survives account switches. No account data or
// provider token is stored here. Reserve the revision BEFORE any async work.
type PushPlatform = "ios" | "android";
type PushOperation = { installation: string; revision: number; platform: PushPlatform };
let pushGeneration = 0;
let logoutDepth = 0;

function randomInstallKey() {
  const b = window.crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  return Array.from(b, (v, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + v.toString(16).padStart(2, "0")).join("");
}

function reserveOperation(platform: PushPlatform): PushOperation {
  const key = "roots:push-installation:v1:" + platform;
  const raw = window.localStorage.getItem(key);
  const old = raw ? JSON.parse(raw) : null;
  const installation = old?.installation ?? randomInstallKey();
  const revision = (old?.revision ?? 0) + 1;
  if (!Number.isSafeInteger(revision) || revision < 1 || typeof installation !== "string") {
    throw new Error("Invalid push installation state");
  }
  window.localStorage.setItem(key, JSON.stringify({ installation, revision }));
  return { installation, revision, platform };
}

async function syncDevice(op: PushOperation, userId: string, token: string | null, release = token === null) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), release ? 3500 : 10000);
  try {
    const { data, error } = await createClient().rpc("roots_sync_push_device", {
      p_user: userId,
      p_installation: op.installation,
      p_revision: op.revision,
      p_platform: op.platform,
      p_token: token,
      p_release: release,
    }).abortSignal(controller.signal);
    if (error) throw new Error("Push device sync failed");
    return data as string;
  } finally {
    window.clearTimeout(timeout);
  }
}

async function releasePushBinding(platform: PushPlatform, logout = false) {
  const generation = pushGeneration;
  const op = reserveOperation(platform);
  const { data, error } = await createClient().auth.getSession();
  if (error || !data.session) throw new Error("Missing push session");
  const userId = data.session.user.id;
  const result = await syncDevice(op, userId, null);
  if (!logout || result !== "unbound" || !isNativePushNotificationsAvailable()) return result;
  // First logout after migration, before the first registration linked this
  // installation. Use only a previously granted permission. Never ask here.
  if ((await PushNotifications.checkPermissions()).receive !== "granted") return result;
  if (generation !== pushGeneration) return "stale";
  const fallback = reserveOperation(platform);
  const token = await waitForRegistrationToken(1800);
  if (generation !== pushGeneration) return "stale";
  return syncDevice(fallback, userId, token, true);
}

// Invalidate callbacks immediately, including a registration pending at logout.
export function cancelPushRegistration() {
  pushGeneration++;
}

export async function detachPushForLogout() {
  logoutDepth++;
  cancelPushRegistration();
  const platform = getNativePushPlatform();
  if (!platform) return;
  try {
    const result = await releasePushBinding(platform, true);
    if (result === "released" || result === "stale") return;
  } catch {
    // Older, unlinked or offline device. Never fall back to disabling all devices.
    console.warn("Could not confirm push detachment on this installation");
  }
  if (isNativePushNotificationsAvailable()) {
    await PushNotifications.unregister();
  }
}

export function finishPushLogout() {
  logoutDepth = Math.max(0, logoutDepth - 1);
}

export async function registerCurrentDeviceForPushNotifications(): Promise<RootsPushTokenRegistrationResult> {
  const platform = getNativePushPlatform();
  if (!platform || !isNativePushNotificationsAvailable()) {
    return { ok: false, status: "unavailable" };
  }

  const generation = pushGeneration;
  const cancelled = () => generation !== pushGeneration || logoutDepth > 0;
  if (cancelled()) return { ok: false, status: "missing_user", platform };
  try {
    const op = reserveOperation(platform);
    const userId = await getCurrentUserId();
    if (!userId || cancelled()) return { ok: false, status: "missing_user", platform };

    const permission = await ensurePushPermission();
    if (cancelled()) return { ok: false, status: "missing_user", platform };
    if (permission.receive !== "granted") {
      await syncDevice(op, userId, null);
      return {
        ok: false,
        status: "permission_denied",
        permission: permission.receive,
        platform,
        tokenProvider: tokenProviderForPlatform(platform),
      };
    }

    const token = await waitForRegistrationToken();
    if (cancelled()) return { ok: false, status: "missing_user", platform };
    const current = await createClient().auth.getSession();
    if (cancelled() || current.error || current.data.session?.user.id !== userId) {
      return { ok: false, status: "missing_user", platform };
    }
    const result = await syncDevice(op, userId, token);
    if (result === "disabled") return { ok: false, status: "disabled_by_user", platform };
    if (result === "stale" || cancelled()) return { ok: false, status: "missing_user", platform };
    if (result !== "registered") throw new Error("Push registration not confirmed");
    const tokenProvider = tokenProviderForPlatform(platform);

    return {
      ok: true,
      status: "registered",
      permission: "granted",
      platform,
      tokenProvider,
    };
  } catch (error) {
    console.warn("Roots push token registration failed", error);
    return {
      ok: false,
      status: "registration_failed",
      platform,
      tokenProvider: tokenProviderForPlatform(platform),
      error: errorMessage(error),
    };
  }
}

export async function syncDefaultPushNotificationRegistration(): Promise<RootsPushTokenRegistrationResult> {
  try {
    const generation = pushGeneration;
    if (logoutDepth) return { ok: false, status: "missing_user" };
    const preferences = await ensureDefaultPushNotificationPreferences();
    if (generation !== pushGeneration || logoutDepth) return { ok: false, status: "missing_user" };
    if (!preferences) return { ok: false, status: "missing_user" };
    if (!preferences.pushEnabled) {
      const platform = getNativePushPlatform();
      if (platform && await releasePushBinding(platform) === "unbound"
        && generation === pushGeneration && isNativePushNotificationsAvailable()) {
        // A signed-in, opted-out account must not inherit a legacy subscription.
        await PushNotifications.unregister();
      }
      return { ok: false, status: "disabled_by_user" };
    }
    return registerCurrentDeviceForPushNotifications();
  } catch (error) {
    console.warn("Roots default push registration sync failed", error);
    return {
      ok: false,
      status: "registration_failed",
      error: errorMessage(error),
    };
  }
}

// Only the explicit account-wide news switch uses this path.
export async function disableCurrentUserPushTokens() {
  cancelPushRegistration();
  const supabase = createClient();
  const { data, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const userId = data.user?.id;
  if (!userId) return;

  const { error } = await supabase
    .from("notification_push_tokens")
    .update({ enabled: false, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("enabled", true);

  if (error) throw error;

  if (isNativePushNotificationsAvailable()) {
    try {
      await PushNotifications.unregister();
    } catch (error) {
      // Keep the saved preference even if the native platform cannot unregister
      // immediately. The DB token is already disabled and future sends will skip it.
      console.warn("Roots push unregister failed", error);
    }
  }
}
