"use client";

import { Capacitor } from "@capacitor/core";
import { OBSERVATION_BUILD, normalizeObservationEvent, sanitizeObservationDetails } from "@/lib/observationSchema";
import type { ObservationScope, ObservationEventInput } from "@/lib/observationSchema";
import { observationErrorDetails, type ObservationErrorContext } from "@/lib/observationErrorDetails";

export type ObservationFlow = {
  id: string;
  userId: string | null;
  scope: ObservationScope;
  startedAt: number;
  recordId?: string;
  interrupted?: boolean;
  attempt?: number;
  authAction?: "login" | "signup" | "password_reset" | "oauth";
};
type Details = Record<string, string | number | boolean | null>;
type Pending = { userId: string | null; event: ObservationEventInput; attempts: number };
type Campaign = { enabled: boolean; build_tag: string; detail_enabled: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUEUE_KEY = "roots_ops_queue_v3";
const FLOW_KEY = "roots_ops_flow_v3_";
const MAX_QUEUE = 120;
const MAX_AGE = 60 * 60 * 1000;
let queue: Pending[] = [];
let initialized = false;
let running = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let config: Campaign | null = null;
let checkedAt = 0;
let activeUser: string | null = null;
let sessionVersion = 0;
const inFlight = new Set<Pending>();
let appFlow: ObservationFlow | null = null;
let dropped = 0;
let nativeDetails: Details = {};
let browserDetails: Details | null = null;
const flows = new Map<string, ObservationFlow>();

function uuid() {
  if (typeof crypto === "undefined") return null;
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const value = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function clientVersions(): Details {
  if (!browserDetails) {
    const ua = navigator.userAgent;
    const match = /(?:Edg|EdgA|EdgiOS)\/(\d+)/.exec(ua) ?? /(?:Chrome|CriOS)\/(\d+)/.exec(ua) ?? /(?:Firefox|FxiOS)\/(\d+)/.exec(ua) ?? /Version\/(\d+).*Safari/.exec(ua);
    const browser = /Edg/.test(ua) ? "edge" : /Chrome|CriOS/.test(ua) ? "chrome" : /Firefox|FxiOS/.test(ua) ? "firefox" : /Safari/.test(ua) ? "safari" : "unknown";
    browserDetails = { browser_name: browser, ...(match ? { browser_major: Number(match[1]) } : {}) };
  }
  return { ...browserDetails, ...nativeDetails };
}
export function setObservationNativeVersion(version: string, build: string): void {
  nativeDetails = sanitizeObservationDetails({ native_version: version, native_build: build });
}
function platform() {
  const ua = navigator.userAgent.toLowerCase();
  const ipad = /ipad/.test(ua) || (/macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (Capacitor.isNativePlatform()) {
    if (Capacitor.getPlatform() === "android") return "native-android";
    if (Capacitor.getPlatform() === "ios") return ipad ? "native-ipad" : "native-ios";
    return "unknown";
  }
  if (/android/.test(ua)) return "web-android";
  if (ipad) return "web-ipad";
  if (/iphone|ipod/.test(ua)) return "web-ios";
  if (/macintosh/.test(ua)) return "web-mac";
  return "web-desktop";
}

function persist() {
  try { sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue)); } catch { /* Memory delivery still works. */ }
}

function countLoss(row: Pending) {
  if (row.userId !== null && row.userId !== activeUser) return;
  // A lost report represents the original losses, not one more app event.
  const { event_name, details } = row.event;
  dropped += event_name === "telemetry_dropped" && typeof details.count === "number" ? details.count : 1;
}

function retry(rows: Iterable<Pending>) {
  for (const row of rows) {
    if (queue.includes(row)) row.attempts += 1;
    else countLoss(row); // Evicted while the POST was pending and no longer retryable.
  }
}

function initialize() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(QUEUE_KEY) ?? "[]");
    if (Array.isArray(saved)) {
      queue = saved.slice(-MAX_QUEUE).flatMap((row: Pending) => {
        if (!row || (row.userId !== null && !UUID.test(row.userId ?? ""))) return [];
        const event = normalizeObservationEvent(row.event);
        if (!event || (row.userId === null && event.scope !== "auth") || Math.abs(Date.now() - Date.parse(event.client_at)) > MAX_AGE) return [];
        return [{ userId: row.userId, event, attempts: Math.max(0, Math.min(3, Number(row.attempts) || 0)) }];
      });
    }
  } catch { queue = []; }
}

function schedule(delay = 1200) {
  if (timer || typeof window === "undefined") return;
  timer = setTimeout(() => { timer = null; void flushObservations(); }, delay);
}

async function fetchWithDeadline(url: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try { return await fetch(url, { ...init, signal: controller.signal, credentials: "same-origin", cache: "no-store" }); }
  finally { clearTimeout(timeout); }
}

async function checkConfig(version: number) {
  if (config && Date.now() - checkedAt < 60_000) return config;
  const response = await fetchWithDeadline("/api/operational-observations");
  if (!response.ok) throw new Error("observation_unavailable");
  const body = await response.json();
  if (version !== sessionVersion) return null;
  config = { enabled: body.enabled === true && body.protocol === 3 && body.build_tag === OBSERVATION_BUILD, build_tag: body.build_tag, detail_enabled: body.detail_enabled === true };
  checkedAt = Date.now();
  return config;
}

/** Isolated best-effort delivery. Business functions must never await this. */
export async function flushObservations(keepalive = false): Promise<void> {
  if (running || typeof window === "undefined") return;
  running = true;
  let retryDelay = 5000;
  const version = sessionVersion;
  try {
    initialize();
    const now = Date.now();
    queue = queue.filter(row => {
      if (row.userId !== null && row.userId !== activeUser) return false;
      if (now - Date.parse(row.event.client_at) <= MAX_AGE && row.attempts < 3) return true;
      countLoss(row);
      return false;
    });
    if (!queue.length) { persist(); return; }
    const campaign = await checkConfig(version);
    if (!campaign || version !== sessionVersion) return;
    queue = queue.filter(row => row.userId === null || row.userId === activeUser);
    if (!campaign.enabled) {
      queue = [];
      dropped = 0;
      persist();
      return;
    }
    const owner = queue[0]?.userId ?? null;
    const batch = queue.filter(row => row.userId === owner).slice(0, 30);
    while (batch.length && new TextEncoder().encode(JSON.stringify({ user_id: owner, events: batch.map(row => row.event) })).byteLength > 28 * 1024) batch.pop();
    if (!batch.length) return;
    // Keep the existing 120-entry replay queue. Evicting a row during this
    // request does not mean the server lost it. Settle the batch exactly once.
    for (const row of batch) inFlight.add(row);
    const response = await fetchWithDeadline("/api/operational-observations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: owner, events: batch.map(row => row.event) }),
      keepalive,
    });
    if (!inFlight.size) return;
    const result = response.ok ? await response.json() : null;
    if (result?.disabled === true) {
      if (version !== sessionVersion) return;
      queue = [];
      dropped = 0;
      config = null;
    } else if (result?.ok === true) {
      queue = queue.filter(row => !inFlight.has(row));
      if (version === sessionVersion) reportDroppedObservations();
    } else if (version !== sessionVersion) {
      // Only anonymous rows retained across login can still be in flight.
      retry(inFlight);
    } else if ([400, 401, 403, 413].includes(response.status)) {
      inFlight.forEach(countLoss);
      queue = queue.filter(row => !inFlight.has(row));
    } else {
      if (response.status === 428) config = null;
      retry(inFlight);
      retryDelay = response.status === 429 ? 60_000 : 10_000;
    }
    persist();
  } catch {
    if (inFlight.size) retry(inFlight);
    else if (version === sessionVersion) retry(queue.slice(0, 30));
    persist();
  } finally {
    inFlight.clear();
    running = false;
    if (queue.length) schedule(retryDelay);
  }
}

export function beginObservation(scope: ObservationScope, userId: string | null | undefined, details: Details = {}): ObservationFlow | null {
  try {
    if (typeof window === "undefined" || (scope !== "auth" && (!userId || !UUID.test(userId)))) return null;
    if (userId && !UUID.test(userId)) return null;
    const id = uuid();
    if (!id) return null;
    const flow: ObservationFlow = { id, userId: userId ?? null, scope, startedAt: Date.now(), interrupted: document.visibilityState !== "visible" };
    flows.set(id, flow);
    if (flows.size > 32) flows.delete(flows.keys().next().value!);
    observe(flow, "flow_started", details);
    return flow;
  } catch { return null; }
}

/** Records only allowlisted technical values and always returns synchronously. */
export function observe(flow: ObservationFlow | null | undefined, eventName: string, details: Details = {}, recordId?: string | null): void {
  try {
    if (!flow || typeof window === "undefined" || (flow.userId === null ? flow.scope !== "auth" : !UUID.test(flow.userId))) return;
    if (activeUser && flow.userId !== null && flow.userId !== activeUser) return;
    initialize();
    const eventId = uuid();
    if (!eventId) return;
    if (recordId && UUID.test(recordId)) flow.recordId = recordId;
    const elapsed = Date.now() - flow.startedAt;
    if (elapsed < 0) return;
    const event = normalizeObservationEvent({
      event_id: eventId, flow_id: flow.id, scope: flow.scope, event_name: eventName,
      client_kind: platform(), build_tag: OBSERVATION_BUILD,
      record_id: flow.recordId ?? null, client_at: new Date().toISOString(), elapsed_ms: elapsed <= 86400000 ? elapsed : null,
      details: sanitizeObservationDetails({ ...details, ...clientVersions(), ...(flow.authAction ? { auth_action: flow.authAction, attempt: flow.attempt ?? 1 } : {}), release: process.env.NEXT_PUBLIC_OPS_RELEASE || "unknown", foreground: document.visibilityState === "visible", interrupted: flow.interrupted === true }),
    });
    if (!event) return;
    if (["popup_closed", "popup_unshown", "popup_eligibility_checked"].includes(eventName)) flows.delete(flow.id);
    if (queue.length >= MAX_QUEUE) {
      const evicted = queue.shift();
      if (evicted && !inFlight.has(evicted)) countLoss(evicted);
    }
    queue.push({ userId: flow.userId, event, attempts: 0 });
    persist();
    schedule();
  } catch { /* Telemetry must not interfere with writing, rewards, or UI. */ }
}

export const observationError = observationErrorDetails;

export function rememberObservationFlow(flow: ObservationFlow | null | undefined, key: string): void {
  try { if (flow && /^[a-z_]{1,40}$/.test(key)) sessionStorage.setItem(FLOW_KEY + key, JSON.stringify(flow)); } catch {}
}

export function resumeObservationFlow(key: string, userId: string): ObservationFlow | null {
  try {
    if (!/^[a-z_]{1,40}$/.test(key) || !UUID.test(userId)) return null;
    const flow = JSON.parse(sessionStorage.getItem(FLOW_KEY + key) ?? "null") as ObservationFlow | null;
    if (!flow || flow.userId !== userId || !UUID.test(flow.id) || !Number.isFinite(flow.startedAt) || Date.now() < flow.startedAt || Date.now() - flow.startedAt > MAX_AGE) return null;
    if (!["qt_write", "qt_photo", "prayer", "home", "home_popup", "app"].includes(flow.scope)) return null;
    const restored = { id: flow.id, userId, scope: flow.scope, startedAt: flow.startedAt, ...(flow.recordId && UUID.test(flow.recordId) ? { recordId: flow.recordId } : {}), interrupted: flow.interrupted === true };
    flows.set(restored.id, restored);
    if (flows.size > 32) flows.delete(flows.keys().next().value!);
    return restored;
  } catch { return null; }
}

export function setObservationUser(userId: string | null): void {
  try {
    initialize();
    const next = userId && UUID.test(userId) ? userId : null;
    if (activeUser === next) { if (next) schedule(); return; }
    // A logout and re-login can have the same ID while an old request resolves.
    sessionVersion += 1;
    dropped = 0;
    activeUser = next;
    flows.clear();
    queue = queue.filter(row => row.userId === null || (next && row.userId === next));
    // Login preserves anonymous auth events and their original request IDs.
    // Never let an earlier session settle other rows or carry over old losses.
    for (const row of inFlight) {
      if (row.userId !== null || !queue.includes(row)) inFlight.delete(row);
    }
    persist();
    appFlow = next ? beginObservation("app", next, { source: "app" }) : null;
    if (appFlow) observe(appFlow, "app_ready");
  } catch {}
}

function currentAppFlow(): ObservationFlow | null {
  try {
    if (!activeUser) return null;
    if (!appFlow || appFlow.userId !== activeUser || Date.now() - appFlow.startedAt > MAX_AGE) {
      if (appFlow) flows.delete(appFlow.id);
      appFlow = beginObservation("app", activeUser, { source: "app" });
    }
    return appFlow;
  } catch { return null; }
}

function reportDroppedObservations(): void {
  try {
    if (!dropped || queue.length >= MAX_QUEUE) return;
    const flow = currentAppFlow();
    // Renewing an expired flow can consume the last slot. Wait for room.
    if (!flow || queue.length >= MAX_QUEUE) return;
    const count = Math.min(dropped, 1000000);
    const before = queue.length;
    observe(flow, "telemetry_dropped", { count });
    if (queue.length > before) dropped -= count;
  } catch { /* Reporting delivery loss is itself best-effort. */ }
}

export function reportObservationClientError(reason: "unhandled_error" | "unhandled_rejection" | "react_boundary" | "global_boundary", error?: unknown, context?: ObservationErrorContext): void {
  observe(currentAppFlow(), "client_error", { reason, ...observationError(error, context) });
}

export function observationVisibilityChanged(): void {
  try {
    const flow = currentAppFlow();
    const hidden = document.visibilityState !== "visible";
    if (hidden) flows.forEach(flow => { flow.interrupted = true; });
    observe(flow, hidden ? "app_backgrounded" : "app_foregrounded");
    void flushObservations(hidden);
  } catch {}
}

/** Five-minute foreground heartbeat; never authenticates or blocks an app action. */
export function observationHeartbeat(): void {
  if (typeof document !== "undefined" && document.visibilityState === "visible") {
    observe(currentAppFlow(), "app_heartbeat");
    void flushObservations();
  }
}
