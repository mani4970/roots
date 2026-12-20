"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { PushNotifications } from "@capacitor/push-notifications";
import { useLang } from "@/lib/useLang";
import { createClient } from "@/lib/supabase";
import {
  setupNotificationTapRouting,
  createReflectionReminderSync,
  type NotificationTarget,
} from "@/lib/localNotifications";
import { cancelPushRegistration, syncDefaultPushNotificationRegistration } from "@/lib/notifications/pushTokens";
import { COMMENT_NOTIFICATION_INTENT, commentNotificationLink, isCommentNotificationId, publishCommentNotificationChange } from "@/lib/notifications/commentNotifications";
import { clearGiftHomeIntent, markGiftHomeIntent, readGiftHomeLink } from "@/lib/giftHomeEntry";

function routeForTarget(target: NotificationTarget) {
  if (target === "prayer") return "/prayer";
  if (target === "reflection") return "/qt";
  return "/";
}

function safeInAppPath(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) return null;
  try {
    const url = new URL(trimmed, window.location.origin);
    return url.origin === window.location.origin && !url.pathname.startsWith("//") ? trimmed : null;
  } catch {
    return null;
  }
}

// A delivered notification can outlive the account that received it.
async function resolvePushTap(client: ReturnType<typeof createClient>, data: unknown) {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const deepLink = safeInAppPath(record.deepLink) || safeInAppPath(record.deep_link);
  const id = record.notificationId;
  if (!deepLink || !isCommentNotificationId(id)) return null;
  const url = new URL(deepLink, window.location.origin);
  const gift = readGiftHomeLink(deepLink);
  const commentId = url.searchParams.get("commentNotificationId");
  if (commentId !== null && (commentId !== id || deepLink !== commentNotificationLink(id))) return null;
  if (!gift && (url.searchParams.has("giftId") || url.searchParams.has("giftRecipient"))) return null;

  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return null;
  if (record.recipientId !== undefined && record.recipientId !== user.id) return null;
  if (gift) {
    if (gift.recipientId !== user.id || gift.giftId !== id) return null;
  } else if (record.recipientId === undefined) {
    // Older payloads lack recipientId. Verify the original row under the current user's RLS.
    const result = commentId
      ? await client.from("qt_comment_notifications").select("id")
          .eq("id", id).eq("recipient_id", user.id).maybeSingle()
      : await client.from("notifications").select("id")
          .eq("id", id).eq("recipient_id", user.id).eq("deep_link", deepLink).maybeSingle();
    if (result.error || result.data?.id !== id) return null;
  }
  const current = await client.auth.getSession();
  if (current.error || current.data.session?.user.id !== user.id) return null;
  return { deepLink, gift, commentId };
}

function isNativePushAvailable() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("PushNotifications");
  } catch {
    return false;
  }
}

export default function NotificationBridge() {
  const router = useRouter();
  const lang = useLang();

  useEffect(() => {
    const supabase = createClient();
    const reminders = createReflectionReminderSync(lang);
    let active = true;
    let syncInFlight = false;
    let syncPending: { joined?: Promise<void> } | null = null;
    let syncTimer: number | null = null;
    let lastPushUser: string | null = null;
    let appStateListener: { remove: () => Promise<void> } | undefined;

    const syncNotifications = (joined?: Promise<void>) => {
      if (!active) return;
      if (syncInFlight) {
        // Keep push registration serialized. A sign-in during the same
        // reminder lookup need not start a second lookup when push finishes.
        syncPending = { joined: reminders.current() };
        return;
      }
      syncInFlight = true;
      void (async () => {
        // Local reminders request the shared system notification permission first.
        // Push registration then reuses that result instead of racing a second prompt.
        await (joined ?? reminders.sync());
        if (!active) return;
        await syncDefaultPushNotificationRegistration();
      })().finally(() => {
        syncInFlight = false;
        if (syncPending) {
          const next = syncPending;
          syncPending = null;
          syncNotifications(next.joined);
        }
      });
    };

    syncNotifications();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const userId = event === "SIGNED_OUT" ? null : session?.user?.id ?? null;
      reminders.setUser(userId, event === "SIGNED_IN");
      if (event === "SIGNED_OUT" || (session?.user && lastPushUser && lastPushUser !== session.user.id)) {
        cancelPushRegistration();
      }
      lastPushUser = session?.user?.id ?? null;
      if (event !== "SIGNED_IN" || !session?.user || !active) return;
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      syncTimer = window.setTimeout(syncNotifications, 0);
    });

    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      CapacitorApp.addListener("appStateChange", ({ isActive }) => {
        if (active && isActive) void reminders.sync();
      }).then(handle => {
        if (!active) {
          void handle.remove();
          return;
        }
        appStateListener = handle;
      }).catch(error => {
        console.warn("Roots app-state notification sync unavailable", error);
      });
    }

    return () => {
      active = false;
      reminders.setUser(null);
      if (syncTimer !== null) window.clearTimeout(syncTimer);
      subscription.unsubscribe();
      void appStateListener?.remove();
    };
  }, [lang]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let mounted = true;

    setupNotificationTapRouting((target) => {
      router.push(routeForTarget(target));
    }).then((remove) => {
      if (!mounted) {
        remove();
        return;
      }
      cleanup = remove;
    });

    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [router]);

  useEffect(() => {
    if (!isNativePushAvailable()) return;

    let mounted = true;
    let listener: { remove: () => Promise<void> } | undefined;

    const client = createClient();
    let tapRevision = 0;
    let activeUser: string | null | undefined;
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      const next = session?.user?.id ?? null;
      if (event === "SIGNED_OUT" || (activeUser !== undefined && next !== activeUser)) tapRevision++;
      activeUser = next;
    });

    PushNotifications.addListener("pushNotificationActionPerformed", async (event) => {
      const revision = ++tapRevision;
      const target = await resolvePushTap(client, event.notification?.data).catch(() => null);
      if (!mounted || revision !== tapRevision || !target) return;
      const { deepLink, gift, commentId } = target;
      if (gift) {
        try { sessionStorage.removeItem(COMMENT_NOTIFICATION_INTENT); } catch {}
        markGiftHomeIntent(gift);
        router.push("/");
        return;
      }
      clearGiftHomeIntent();
      try {
        if (commentId) sessionStorage.setItem(COMMENT_NOTIFICATION_INTENT, commentId);
      } catch { /* Routing still works when session storage is unavailable. */ }
      router.push(deepLink);
    }).then((handle) => {
      if (!mounted) {
        void handle.remove();
        return;
      }
      listener = handle;
    }).catch((error) => {
      console.warn("Roots push notification tap listener failed", error);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      void listener?.remove();
    };
  }, [router]);

  useEffect(() => {
    if (!isNativePushAvailable()) return;
    let active = true;
    let listener: { remove: () => Promise<void> } | undefined;
    void PushNotifications.addListener("pushNotificationReceived", () => publishCommentNotificationChange()).then(handle => {
      if (active) listener = handle; else void handle.remove();
    }).catch(() => {});
    return () => { active = false; void listener?.remove(); };
  }, []);

  return null;
}
