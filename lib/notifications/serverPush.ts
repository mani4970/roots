import { connect } from "node:http2";
import { createSign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

type PushTokenProvider = "apns" | "fcm";

type PendingNotificationRow = {
  id: string;
  recipient_id: string;
  type: string;
  scope: string;
  title: string;
  body: string;
  deep_link: string;
  push_status: string;
  collapseKey?: string;
};

type PushTokenRow = {
  id: string;
  user_id: string;
  token: string;
  token_provider: PushTokenProvider;
  enabled: boolean;
};

type DirectPushTokenRow = PushTokenRow & {
  device_id: string | null;
  updated_at: string;
};

type ProviderSendResult = {
  ok: boolean;
  provider: PushTokenProvider;
  error?: string;
  shouldDisableToken?: boolean;
};

type PushDispatchSummary = {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  skipped: number;
  pending: number;
};

type ApnsConfig = {
  teamId: string;
  keyId: string;
  privateKey: string;
  bundleId: string;
  environment: "sandbox" | "production";
};

type FcmConfig = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

const MAX_DISPATCH_NOTIFICATIONS = 80;
const PUSH_TIMEOUT_MS = 10000;

let apnsJwtCache: { token: string; expiresAt: number; cacheKey: string } | null = null;
let fcmAccessTokenCache: { token: string; expiresAt: number; cacheKey: string } | null = null;

function env(name: string) {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function normalizePrivateKey(value: string) {
  return value.replace(/\\n/g, "\n").trim();
}

function base64url(input: string | Buffer) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function signJwt(header: Record<string, unknown>, payload: Record<string, unknown>, privateKey: string, algorithm: "ES256" | "RS256") {
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signer = createSign(algorithm === "ES256" ? "SHA256" : "RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = algorithm === "ES256"
    ? signer.sign({ key: normalizePrivateKey(privateKey), dsaEncoding: "ieee-p1363" })
    : signer.sign(normalizePrivateKey(privateKey));
  return `${signingInput}.${base64url(signature)}`;
}

function getApnsConfig(): ApnsConfig | null {
  const teamId = env("APNS_TEAM_ID");
  const keyId = env("APNS_KEY_ID");
  const privateKey = env("APNS_PRIVATE_KEY");
  const bundleId = env("APNS_BUNDLE_ID") || "com.rootspuce.app";
  const environment = env("APNS_ENVIRONMENT") === "sandbox" ? "sandbox" : "production";

  if (!teamId || !keyId || !privateKey || !bundleId) return null;
  return { teamId, keyId, privateKey, bundleId, environment };
}

function getApnsJwt(config: ApnsConfig) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const cacheKey = `${config.teamId}:${config.keyId}:${config.environment}`;
  if (apnsJwtCache && apnsJwtCache.cacheKey === cacheKey && apnsJwtCache.expiresAt > nowSeconds + 60) {
    return apnsJwtCache.token;
  }

  const token = signJwt(
    { alg: "ES256", kid: config.keyId },
    { iss: config.teamId, iat: nowSeconds },
    config.privateKey,
    "ES256"
  );

  // APNs provider tokens are valid for up to 60 minutes. Keep a shorter cache.
  apnsJwtCache = { token, expiresAt: nowSeconds + 45 * 60, cacheKey };
  return token;
}

function parseFirebaseServiceAccountJson(): Partial<FcmConfig> | null {
  const json = env("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!json) return null;

  try {
    const parsed = JSON.parse(json) as Record<string, string>;
    return {
      projectId: parsed.project_id,
      clientEmail: parsed.client_email,
      privateKey: parsed.private_key,
    };
  } catch {
    return null;
  }
}

function getFcmConfig(): FcmConfig | null {
  const jsonConfig = parseFirebaseServiceAccountJson();
  const projectId = env("FIREBASE_PROJECT_ID") || env("FCM_PROJECT_ID") || jsonConfig?.projectId || "";
  const clientEmail = env("FIREBASE_CLIENT_EMAIL") || env("FCM_CLIENT_EMAIL") || jsonConfig?.clientEmail || "";
  const privateKey = env("FIREBASE_PRIVATE_KEY") || env("FCM_PRIVATE_KEY") || jsonConfig?.privateKey || "";

  if (!projectId || !clientEmail || !privateKey) return null;
  return { projectId, clientEmail, privateKey };
}

function notificationPayload(row: PendingNotificationRow) {
  return {
    notificationId: row.id,
    recipientId: row.recipient_id,
    deepLink: row.deep_link,
    type: row.type,
    scope: row.scope,
  };
}

async function sendApnsPush(token: string, row: PendingNotificationRow, config: ApnsConfig): Promise<ProviderSendResult> {
  const host = config.environment === "sandbox" ? "api.sandbox.push.apple.com" : "api.push.apple.com";
  const jwt = getApnsJwt(config);
  const payload = JSON.stringify({
    aps: {
      alert: {
        title: row.title,
        body: row.body,
      },
      sound: "default",
    },
    ...notificationPayload(row),
  });

  return new Promise((resolve) => {
    let finished = false;
    const finish = (result: ProviderSendResult) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeoutId);
      try {
        client.close();
      } catch {
        // ignore close errors
      }
      resolve(result);
    };

    const client = connect(`https://${host}`);
    const timeoutId = setTimeout(() => {
      finish({ ok: false, provider: "apns", error: "APNs request timed out." });
    }, PUSH_TIMEOUT_MS);

    client.on("error", (error) => {
      finish({ ok: false, provider: "apns", error: error.message });
    });

    const request = client.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      authorization: `bearer ${jwt}`,
      "apns-topic": config.bundleId,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
      ...(row.collapseKey ? { "apns-collapse-id": row.collapseKey } : {}),
    });

    let statusCode = 0;
    let responseBody = "";

    request.setEncoding("utf8");
    request.on("response", (headers) => {
      const status = headers[":status"];
      statusCode = typeof status === "number" ? status : Number(status ?? 0);
    });
    request.on("data", (chunk) => {
      responseBody += String(chunk);
    });
    request.on("end", () => {
      if (statusCode >= 200 && statusCode < 300) {
        finish({ ok: true, provider: "apns" });
        return;
      }

      let reason = responseBody;
      try {
        const parsed = JSON.parse(responseBody) as { reason?: string };
        if (parsed.reason) reason = parsed.reason;
      } catch {
        // keep raw body
      }

      const shouldDisableToken = statusCode === 410 || reason === "BadDeviceToken" || reason === "Unregistered";
      finish({
        ok: false,
        provider: "apns",
        error: `APNs ${statusCode || "error"}: ${reason || "unknown error"}`,
        shouldDisableToken,
      });
    });
    request.on("error", (error) => {
      finish({ ok: false, provider: "apns", error: error.message });
    });

    request.write(payload);
    request.end();
  });
}

async function getFcmAccessToken(config: FcmConfig, signal?: AbortSignal) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const cacheKey = `${config.projectId}:${config.clientEmail}`;
  if (fcmAccessTokenCache && fcmAccessTokenCache.cacheKey === cacheKey && fcmAccessTokenCache.expiresAt > nowSeconds + 60) {
    return fcmAccessTokenCache.token;
  }

  const jwt = signJwt(
    { alg: "RS256", typ: "JWT" },
    {
      iss: config.clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    },
    config.privateKey,
    "RS256"
  );

  const response = await fetch("https://oauth2.googleapis.com/token", {
    ...(signal ? { signal } : {}),
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || typeof data?.access_token !== "string") {
    throw new Error(typeof data?.error_description === "string" ? data.error_description : "Failed to get FCM access token.");
  }

  const expiresIn = typeof data?.expires_in === "number" ? data.expires_in : 3600;
  fcmAccessTokenCache = {
    token: data.access_token,
    expiresAt: nowSeconds + Math.max(60, expiresIn - 120),
    cacheKey,
  };
  return data.access_token;
}

type DeliveryPath = "direct" | "queued";

type FcmError = {
  code?: number;
  status?: string;
  message?: string;
  details?: { "@type"?: string; errorCode?: string }[];
};

function isUnregisteredFcmResponse(status: number, error: FcmError | undefined, text: string) {
  if (status !== 404 || (error?.code !== undefined && error.code !== 404)) return false;
  if (error?.status !== undefined && !["NOT_FOUND", "UNREGISTERED", "NotRegistered"].includes(error.status)) return false;

  // Structured FCM details take precedence over free text. Leave ambiguous errors alone.
  if (error?.details !== undefined) {
    if (!Array.isArray(error.details)) return false;
    if (error.details.length > 0) {
      return error.details.every((detail) =>
        detail?.["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError" &&
        detail.errorCode === "UNREGISTERED"
      );
    }
  }
  const reason = error?.message ?? text;
  return error?.status === "UNREGISTERED" || error?.status === "NotRegistered" ||
    (typeof reason === "string" && /^(NotRegistered|UNREGISTERED)$/.test(reason.trim()));
}

async function sendFcmPush(
  token: string, row: PendingNotificationRow, config: FcmConfig, accessToken: string,
  delivery: DeliveryPath, signal?: AbortSignal,
): Promise<ProviderSendResult> {
  const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`, {
    ...(signal ? { signal } : {}),
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      message: {
        token,
        notification: {
          title: row.title,
          body: row.body,
        },
        data: notificationPayload(row),
        android: {
          priority: "HIGH",
          ...(row.collapseKey ? { collapse_key: row.collapseKey } : {}),
          notification: {
            ...(row.collapseKey ? { tag: row.collapseKey } : {}),
            sound: "default",
            channel_id: "default",
          },
        },
      },
    }),
  });

  const text = await response.text();
  if (response.ok) return { ok: true, provider: "fcm" };

  let error = text;
  let fcmError: FcmError | undefined;
  try {
    fcmError = (JSON.parse(text) as { error?: FcmError }).error;
    error = fcmError?.message || fcmError?.status || text;
  } catch {
    // keep raw text
  }

  // Comments and gifts retain their existing queue policy.
  const shouldDisableToken = delivery === "direct"
    ? isUnregisteredFcmResponse(response.status, fcmError, text)
    : /UNREGISTERED|INVALID_ARGUMENT|registration token is not/i.test(error);
  return {
    ok: false,
    provider: "fcm",
    error: `FCM ${response.status}: ${error || "unknown error"}`,
    shouldDisableToken,
  };
}

// Neither a stale destination nor a failed ownership check is a provider attempt.
type PushAttempt = ProviderSendResult | "skip" | "retry";

async function sendProviderPush(
  admin: SupabaseClient, token: PushTokenRow, row: PendingNotificationRow,
  { apns, fcm, delivery }: { apns: ApnsConfig | null; fcm: FcmConfig | null; delivery: DeliveryPath },
): Promise<PushAttempt> {
  if (!token.enabled || !token.token || !token.id || !row.recipient_id || token.user_id !== row.recipient_id) return "skip";
  if (token.token_provider !== "fcm" && token.token_provider !== "apns") return "skip";
  if (token.token_provider === "apns" ? !apns : !fcm) return "retry";

  // An account switch can happen while waiting for OAuth, even after the job was claimed.
  const signal = row.collapseKey ? AbortSignal.timeout(PUSH_TIMEOUT_MS) : undefined;
  const accessToken = token.token_provider === "fcm" && fcm ? await getFcmAccessToken(fcm, signal) : null;
  try {
    const { data, error } = await admin.rpc("roots_push_target_current", {
      p_id: token.id, p_recipient: row.recipient_id, p_provider: token.token_provider, p_token: token.token,
    }).abortSignal(signal ?? AbortSignal.timeout(PUSH_TIMEOUT_MS));
    if (error || typeof data !== "boolean") return "retry";
    if (!data) return "skip";
  } catch {
    return "retry";
  }
  if (token.token_provider === "apns" && apns) return sendApnsPush(token.token, row, apns);
  if (accessToken && fcm) return sendFcmPush(token.token, row, fcm, accessToken, delivery, signal);
  return "retry";
}

function compactError(errors: string[]) {
  return errors.filter(Boolean).slice(0, 3).join(" | ").slice(0, 500) || null;
}

/** Comments and gifts share the same per-device check and bounded queue retries. */
export async function sendQueuedNotificationPush(admin: SupabaseClient, token: PushTokenRow, row: PendingNotificationRow): Promise<PushAttempt> {
  try { return await sendProviderPush(admin, token, row, { apns: getApnsConfig(), fcm: getFcmConfig(), delivery: "queued" }); }
  catch { return { ok: false, provider: token.token_provider, error: "Temporary provider error" }; }
}

async function disableUnregisteredFcmToken(admin: SupabaseClient, token: DirectPushTokenRow) {
  // SQL 195 can reuse a row id on re-registration. Match the original revision in
  // the UPDATE itself, without putting the FCM address or arbitrary device ids in its URL.
  const tag = token.device_id;
  const registrationTag = /^roots-push:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (!token.updated_at || (tag !== null && tag !== "" && !registrationTag.test(tag))) return;
  const update = admin.from("notification_push_tokens")
    .update({ enabled: false, updated_at: new Date().toISOString() })
    .eq("id", token.id)
    .eq("user_id", token.user_id)
    .eq("platform", "android")
    .eq("token_provider", "fcm")
    .eq("enabled", true)
    .eq("updated_at", token.updated_at);
  if (tag === null) await update.is("device_id", null);
  else await update.eq("device_id", tag);
}

export async function dispatchNotificationsByIds(admin: any, notificationIds: string[]): Promise<PushDispatchSummary> {
  const uniqueIds = Array.from(new Set(notificationIds.filter(Boolean))).slice(0, MAX_DISPATCH_NOTIFICATIONS);
  const apns = getApnsConfig();
  const fcm = getFcmConfig();
  const configured = Boolean(apns || fcm);

  const summary: PushDispatchSummary = {
    configured,
    attempted: 0,
    sent: 0,
    failed: 0,
    skipped: 0,
    pending: 0,
  };

  if (uniqueIds.length === 0) return summary;
  if (!configured) {
    summary.pending = uniqueIds.length;
    return summary;
  }

  const { data: notificationRows, error: notificationError } = await admin
    .from("notifications")
    .select("id, recipient_id, type, scope, title, body, deep_link, push_status")
    .in("id", uniqueIds)
    .eq("push_status", "pending");

  if (notificationError) throw notificationError;
  const notifications = (notificationRows ?? []) as PendingNotificationRow[];
  if (notifications.length === 0) return summary;

  const recipientIds = Array.from(new Set(notifications.map((row) => row.recipient_id)));
  const { data: tokenRows, error: tokenError } = await admin
    .from("notification_push_tokens")
    .select("id, user_id, token, token_provider, enabled, device_id, updated_at")
    .in("user_id", recipientIds)
    .eq("enabled", true);

  if (tokenError) throw tokenError;

  const tokensByUser = new Map<string, DirectPushTokenRow[]>();
  for (const row of (tokenRows ?? []) as DirectPushTokenRow[]) {
    const rows = tokensByUser.get(row.user_id) ?? [];
    rows.push(row);
    tokensByUser.set(row.user_id, rows);
  }

  for (const notification of notifications) {
    const tokens = tokensByUser.get(notification.recipient_id) ?? [];
    if (tokens.length === 0) {
      summary.skipped += 1;
      await admin
        .from("notifications")
        .update({ push_status: "skipped", push_error: "No enabled push token." })
        .eq("id", notification.id)
        .eq("push_status", "pending");
      continue;
    }

    let attemptedForNotification = 0;
    let sentForNotification = 0;
    let deferred = false;
    const errors: string[] = [];

    for (const token of tokens) {
      const send = await sendProviderPush(admin, token, notification, { apns, fcm, delivery: "direct" });
      if (send === "skip") continue;
      if (send === "retry") {
        deferred = true;
        continue;
      }

      attemptedForNotification += 1;
      summary.attempted += 1;

      if (send.ok) {
        sentForNotification += 1;
        continue;
      }

      if (send.error) errors.push(send.error);
      if (send.shouldDisableToken && token.token_provider === "fcm") {
        await disableUnregisteredFcmToken(admin, token);
      } else if (send.shouldDisableToken) {
        await admin
          .from("notification_push_tokens")
          .update({ enabled: false, updated_at: new Date().toISOString() })
          .eq("id", token.id);
      }
    }

    if (sentForNotification > 0) {
      summary.sent += 1;
      await admin
        .from("notifications")
        .update({ push_status: "sent", pushed_at: new Date().toISOString(), push_error: null })
        .eq("id", notification.id)
        .eq("push_status", "pending");
      continue;
    }

    if (deferred) {
      summary.pending += 1;
      continue;
    }

    if (attemptedForNotification === 0) {
      summary.skipped += 1;
      await admin
        .from("notifications")
        .update({ push_status: "skipped", push_error: "No current push target." })
        .eq("id", notification.id)
        .eq("push_status", "pending");
      continue;
    }

    summary.failed += 1;
    await admin
      .from("notifications")
      .update({ push_status: "failed", push_error: compactError(errors) ?? "Push delivery failed." })
      .eq("id", notification.id)
      .eq("push_status", "pending");
  }

  return summary;
}
