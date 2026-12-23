"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { type Lang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase";
import { observe, resumeObservationFlow, type ObservationFlow } from "@/lib/appObservation";
import { DAILY_REFLECTION_HEART_EVENT, getDailyReflectionHeartReceipt, flushPendingDailyReflectionHearts } from "@/lib/dailyReflectionHearts";
import type { QtShareRecord } from "@/lib/qtShare";
import type { PostReflectionHomeReturn, PostReflectionRewardDisplay } from "@/lib/postReflectionHome";
import type { RootsAvatarType } from "@/lib/avatar";
import { withQtDraftTimeout } from "@/lib/qtDraftSync";
import { prepareRewardMapImages } from "@/lib/rewardMapImageReady";
import { getRewardMapMotion, getRewardVisualStage } from "@/lib/rewardMapVisuals";
import {
  type CompletionReward, confirmCompletionReward, isCurrentCompletion,
  prepareCompletionRewards, readCompletionSequence,
} from "@/lib/qtCompletionRewards";
import { flushPersonalChallengeCompletions, hasPendingJanuaryProgress } from "@/lib/personalReflectionChallenges";
import { isQtJanuaryDate, readQtJanuaryProgress } from "@/lib/qtJanuaryProgress";
import JanuaryChallengeView from "@/components/JanuaryChallengeView";
import QTRewardView, { rewardImageSource } from "@/components/QTRewardView";
import { useQTCompletionNavigation } from "@/components/useQTCompletionNavigation";
import ObservationPopup, { acknowledgeObservedPopup, type ObservedPopupKind } from "@/components/ObservationPopup";

type QTCompletionScreenProps = {
  lang: Lang;
  onConfirm: (destination: string, rewardDisplay?: PostReflectionRewardDisplay) => void;
  notice?: string | null;
  observationFlow?: ObservationFlow | null;
  completion?: PostReflectionHomeReturn | null;
  shareRecord?: (QtShareRecord & { user_id?: string }) | null;
  shareRecordId?: string | null;
};

function subscribeToHeartReceipts(notify: () => void) {
  window.addEventListener(DAILY_REFLECTION_HEART_EVENT, notify);
  return () => window.removeEventListener(DAILY_REFLECTION_HEART_EVENT, notify);
}

function observedKind(item: CompletionReward): ObservedPopupKind {
  switch (item.step.kind) {
    case "action": return "character_reward";
    case "stage": return "garden_stage";
    case "badge": return item.id.startsWith("fruit_badge_") ? "garden_badge" : "progress_badge";
    default: return item.step.kind;
  }
}

type Progress = number | "retry" | null;
type Preparation = {
  first: (retry: boolean) => Promise<Progress>;
  artwork: (item: CompletionReward) => Promise<void>;
  receipts: () => Promise<void> | undefined;
  signal: AbortSignal;
};

// This deadline belongs to the tap. It never abandons a January status read
// as "no challenge", and does not change the writer or the server RPC limits.
const RETRY_MS = 7000;
// Only ordinary receipt reconciliation may fall back to the durable queues
// if a transport never returns. Never apply this to challenge verification.
const RECEIPT_RECOVERY_MS = 15000;

/** Rendered only after the caller has confirmed its required save/progress work. */
export default function QTCompletionScreen({
  lang, onConfirm, notice, observationFlow, completion: source, shareRecord, shareRecordId,
}: QTCompletionScreenProps) {
  const router = useRouter();
  useQTCompletionNavigation();
  // Keep the original proof while the parent clears its ref for router.replace.
  const completion = useRef(source ?? null).current;
  const { shareOwner, photoId } = useRef({
    shareOwner: shareRecord?.user_id, photoId: shareRecord ? null : shareRecordId,
  }).current;
  // Language and share props may change while a tap is pending. They must
  // not restart the session, replay reward checks or cancel the transition.
  const locale = useRef(lang);
  useEffect(() => { locale.current = lang; }, [lang]);
  const observationRef = useRef<ObservationFlow | null>(observationFlow ?? null);
  const visibleRecordedRef = useRef(false);
  const confirmedRef = useRef(false);
  const confirmationRecordedRef = useRef(false);
  const [owner, setOwner] = useState<string | null>(null);
  const ownerRef = useRef<string | null>(null);
  const [avatar, setAvatar] = useState<RootsAvatarType>("rootsman");
  const [loadedShareRecord, setLoadedShareRecord] = useState<QtShareRecord | null>(null);
  const [step, setStep] = useState<CompletionReward | { januaryDays: number } | null>(null);
  const item = step && "step" in step ? step : null;
  const preparation = useRef<Preparation | null>(null);
  const attempt = useRef(0);
  const heartShownAt = useRef(0);
  const [last, setLast] = useState(!completion);
  const [phase, setPhase] = useState<"busy" | "ready" | "retry">("ready");
  const retryRef = useRef<(() => void) | null>(null);
  const locked = useRef(false);
  const leaving = useRef(false);
  const dismissed = useRef(new Set<string>());
  const heart = useSyncExternalStore(subscribeToHeartReceipts,
    () => getDailyReflectionHeartReceipt(owner, completion?.qtRecordId ?? shareRecord?.id ?? shareRecordId),
    () => null,
  );
  useEffect(() => {
    heartShownAt.current = heart ? performance.now() : 0;
  }, [heart]);

  useEffect(() => {
    const client = createClient();
    let active = true;
    let ordinary: Promise<void> | undefined;
    let heartCheck: Promise<void> | undefined;
    let actor: RootsAvatarType = "rootsman";
    const images = new Map<string, Promise<HTMLImageElement[]>>();
    const abort = new AbortController();
    const artwork = async (reward: CompletionReward) => {
      const src = rewardImageSource(reward.step, actor);
      let cached = images.get(src);
      if (!cached) {
        // Keep the decoded image alive for this sequence. A broken image
        // still has a visible fallback in RewardImage.
        cached = prepareRewardMapImages([src], abort.signal).catch(() => []);
        images.set(src, cached);
      }
      await cached;
    };
    const cancel = () => {
      active = false;
      attempt.current++;
      retryRef.current = null;
      preparation.current = null;
      locked.current = false;
      abort.abort();
      images.clear();
    };
    let frame = 0;
    const recordVisible = () => {
      if (!active || visibleRecordedRef.current || !observationRef.current || document.visibilityState !== "visible") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (!active || visibleRecordedRef.current || document.visibilityState !== "visible") return;
          visibleRecordedRef.current = true;
          observe(observationRef.current, "completion_visible", { source: "completion_screen" });
        });
      });
    };
    recordVisible();
    document.addEventListener("visibilitychange", recordVisible);
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      const expected = completion?.userId ?? shareOwner ?? ownerRef.current;
      if (!active || (event !== "SIGNED_OUT" && (!expected || !session?.user.id || session.user.id === expected))) return;
      cancel();
      ownerRef.current = null;
      setOwner(null);
      setLoadedShareRecord(null);
      setStep(null);
      setLast(true);
      setPhase("ready");
    });
    // Start the existing heart, badge and map work once. A challenge retry
    // must not repeat any of these operations or re-save the reflection.
    const prepare = async (userId: string) => {
      ownerRef.current = userId;
      setOwner(userId);
      if (observationRef.current?.userId !== userId) {
        observationRef.current = resumeObservationFlow("qt_completion", userId);
      }
      if (confirmedRef.current && !confirmationRecordedRef.current && observationRef.current) {
        confirmationRecordedRef.current = true;
        observe(observationRef.current, "completion_confirmed", { source: "completion_screen" });
      }
      recordVisible();
      // Join the writer's existing per-record request. This timeout only limits
      // how long the UI waits. An outstanding credit stays in the original queue.
      heartCheck = withQtDraftTimeout(flushPendingDailyReflectionHearts(client, userId),
        10000, "completion heart receipt").catch(() => undefined);
      // Recovered photo progress may have only the existing record ID. Never
      // turn this lookup into a new completion, award or progress call.
      if (photoId) {
        void Promise.resolve(client.from("qt_records").select("*").eq("id", photoId)
          .eq("user_id", userId).eq("is_draft", false).maybeSingle()).then(result => {
          if (active && !result.error && result.data) setLoadedShareRecord(result.data);
        }).catch(() => undefined);
      }
      if (!isCurrentCompletion(completion, userId)) return;
      const current = () => active && !leaving.current && ownerRef.current === userId;
      await prepareCompletionRewards(client, completion, current, value => {
        if (current()) { actor = value; setAvatar(value); }
      });
      if (!current()) return;
      const queue = readCompletionSequence(completion, locale.current);
      for (const reward of queue) {
        void artwork(reward);
      }
    };
    const check = async (retry: boolean): Promise<Progress> => {
      const { data, error } = await client.auth.getSession();
      if (!active || leaving.current) return null;
      if (error) throw error;
      const userId = data.session?.user.id;
      if (!userId || (completion && completion.userId !== userId)
          || (shareOwner && shareOwner !== userId)) return null;
      ordinary ??= withQtDraftTimeout(prepare(userId), RECEIPT_RECOVERY_MS, "completion receipts")
        .catch(() => undefined);
      if (!isCurrentCompletion(completion, userId) || !isQtJanuaryDate(completion.date)) return null;
      if (retry && hasPendingJanuaryProgress(userId, completion.date, completion.qtRecordId)) {
        await flushPersonalChallengeCompletions(client, userId);
      }
      return readQtJanuaryProgress(client, completion, () =>
        active && !leaving.current && ownerRef.current === userId);
    };
    // Warm both paths during the celebration. Background work can adjust the
    // initial destination label, but cannot show a spinner, retry or new step.
    let progress: Promise<Progress>;
    let result: Progress | undefined;
    const launch = (retry: boolean) => {
      result = undefined;
      const request = check(retry).catch((): Progress =>
        completion && isQtJanuaryDate(completion.date) ? "retry" : null);
      progress = request;
      void request.then(async days => {
        if (!active || progress !== request) return;
        result = days;
        if (days !== null) return;
        await ordinary;
        if (!active || leaving.current || confirmedRef.current) return;
        setLast(!isCurrentCompletion(completion, ownerRef.current)
          || !readCompletionSequence(completion, locale.current).length);
      });
    };
    launch(false);
    const first = async (retry: boolean) => {
      // If the count is already known, waiting for artwork/receipts or
      // foregrounding the app must not resubmit it.
      if (retry && (result === "retry" || result === undefined)) launch(true);
      const days = await progress;
      if (!active || days === "retry") return days;
      await heartCheck;
      return days;
    };
    preparation.current = { first, artwork, receipts: () => ordinary, signal: abort.signal };
    const resume = () => {
      if (!active || document.visibilityState !== "visible") return;
      if (!confirmedRef.current && result === "retry") launch(true);
      else retryRef.current?.();
    };
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      cancel();
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      subscription.unsubscribe();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", recordVisible);
    };
  }, [completion, shareOwner, photoId]);

  useEffect(() => {
    if (!owner) return;
    const retry = () => { void flushPendingDailyReflectionHearts(createClient(), owner).catch(() => undefined); };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [owner]);

  useEffect(() => {
    router.prefetch("/");
    window.scrollTo(0, 0);
  }, [router]);

  useEffect(() => {
    // The new step mounts without a button. Unlock on the step change so
    // the very first tap on a painted button works even on a busy WebView.
    if (step) locked.current = false;
  }, [step]);

  useEffect(() => {
    if (!item?.playback) return;
    const abort = new AbortController();
    try {
      const motion = getRewardMapMotion(getRewardVisualStage(item.playback.days), avatar, "sequence");
      if (motion) void prepareRewardMapImages(motion.segments.map(s => s.sprite.src), abort.signal).catch(() => undefined);
    } catch { /* Home handles image readiness independently. */ }
    return () => abort.abort();
  }, [item, avatar]);

  function goHome(action: PostReflectionRewardDisplay["action"]) {
    if (leaving.current) return;
    leaving.current = true;
    setPhase("busy");
    onConfirm("/", completion ? { action } : undefined);
  }

  async function advance(retry = false) {
    if (locked.current || leaving.current || document.visibilityState !== "visible") return;
    locked.current = true;
    retryRef.current = null;
    const run = preparation.current;
    const token = ++attempt.current;
    const current = () => token === attempt.current && !leaving.current;
    if (!step && !confirmedRef.current) {
      confirmedRef.current = true;
      confirmationRecordedRef.current = Boolean(observationRef.current);
      observe(observationRef.current, "completion_confirmed", { source: "completion_screen" });
    }
    if (!completion || !run) { goHome(null); return; }

    // Already-prepared transitions finish in this turn, before the loader
    // can paint. Do not mount the next screen or acknowledge it while waiting.
    const spinner = window.setTimeout(() => { if (current()) setPhase("busy"); }, 0);
    const offerRetry = () => {
      if (!current()) return;
      window.clearTimeout(spinner);
      locked.current = false;
      retryRef.current = () => { void advance(true); };
      setPhase("retry");
    };
    const deadline = window.setTimeout(offerRetry, RETRY_MS);
    const clearTimers = () => {
      window.clearTimeout(spinner);
      window.clearTimeout(deadline);
    };
    run.signal.addEventListener("abort", clearTimers, { once: true });
    try {
      const days = step ? null : await run.first(retry);
      if (!current()) return;
      if (days === "retry") { offerRetry(); return; }
      const userId = ownerRef.current;
      if (!userId || !isCurrentCompletion(completion, userId)) { goHome(null); return; }
      // A receipt that arrived during the wait gets the same time to be
      // seen as one present when the completion screen first opened.
      if (!step && getDailyReflectionHeartReceipt(userId, completion.qtRecordId)?.completionDate === completion.date) {
        const remaining = heartShownAt.current ? 550 - (performance.now() - heartShownAt.current) : 550;
        if (remaining > 0) await new Promise(resolve => window.setTimeout(resolve, remaining));
      }
      // A verified progress scene can appear immediately. Only its NEXT tap
      // needs the badge/map list. Never race a pending badge with the final map.
      if (!days && !item) await run.receipts();
      if (!current()) return;
      const remaining = () => readCompletionSequence(completion, locale.current)
        .filter(row => row.id !== item?.id && !dismissed.current.has(row.id));
      let queue = remaining();
      if (!days && !item?.playback) {
        // Re-read after decoding: a late badge may precede the map, or a
        // second device may already have acknowledged the proposed item.
        while (queue.length) {
          const candidate = queue[0];
          await run.artwork(candidate);
          if (!current()) return;
          queue = remaining();
          if (queue[0]?.id === candidate.id) break;
        }
      }
      if (document.visibilityState !== "visible") {
        // Do not advance to an unseen scene while the app is backgrounded.
        offerRetry();
        return;
      }
      if (!isCurrentCompletion(completion, ownerRef.current)) { goHome(null); return; }
      locked.current = true;
      retryRef.current = null;
      setPhase("ready");
      if (item) {
        acknowledgeObservedPopup(userId, observedKind(item), "confirm");
        if (item.playback) { goHome(item.playback); return; }
        confirmCompletionReward(createClient(), userId, item);
        dismissed.current.add(item.id);
      }
      if (days) {
        setLast(false);
        setStep({ januaryDays: days });
        void run.receipts()?.then(() => {
          if (current()) setLast(remaining().length === 0);
        });
      } else if (queue.length) {
        setLast(queue.length === 1);
        setStep(queue[0]);
      } else goHome(null);
    } catch {
      offerRetry();
    } finally {
      clearTimers();
      run.signal.removeEventListener("abort", clearTimers);
    }
  }

  const next = () => { void advance(); };
  const busy = phase === "busy";
  const onRetry = phase === "retry" ? () => retryRef.current?.() : undefined;
  if (step && "januaryDays" in step) {
    return <JanuaryChallengeView lang={lang} days={step.januaryDays} onNext={next} last={last} busy={busy} onRetry={onRetry} />;
  }

  const savedShareRecord = owner ? (shareRecord ?? (loadedShareRecord?.id === shareRecordId ? loadedShareRecord : null)) : null;
  const view = <QTRewardView key={item?.id ?? "complete"} lang={lang}
    step={item?.step ?? { kind: "complete" }} avatarType={avatar}
    heart={!!heart && (!completion || heart.completionDate === completion.date)}
    shareRecord={item ? null : savedShareRecord} notice={item ? null : notice}
    onNext={next} last={last} busy={busy} onRetry={onRetry} />;
  return item ? (
    <ObservationPopup key={item.id} userId={owner} kind={observedKind(item)} queued
      instanceKey={item.id} progressDays={item.step.kind === "badge" ? undefined : item.step.days}>
      {view}
    </ObservationPopup>
  ) : view;
}
