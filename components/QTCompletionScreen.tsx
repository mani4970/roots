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
import { readQtJanuaryProgress } from "@/lib/qtJanuaryProgress";
import JanuaryChallengeView from "@/components/JanuaryChallengeView";
import QTRewardView from "@/components/QTRewardView";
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

// A delayed server request continues into the existing receipt queue. The limit
// applies only to the user's wait after tapping Next, never to the actual save.
const NEXT_WAIT_MS = 3500;

/** Rendered only after the caller has confirmed its required save/progress work. */
export default function QTCompletionScreen({
  lang, onConfirm, notice, observationFlow, completion: source, shareRecord, shareRecordId,
}: QTCompletionScreenProps) {
  const router = useRouter();
  useQTCompletionNavigation();
  // Keep the original proof while the parent clears its ref for router.replace.
  const completion = useRef(source ?? null).current;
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
  const januaryDays = useRef<number | null>(null);
  const [last, setLast] = useState(!completion);
  const [busy, setBusy] = useState(false);
  const preparation = useRef<Promise<void> | null>(null);
  const mounted = useRef(false);
  const locked = useRef(false);
  const leaving = useRef(false);
  const shownAt = useRef(0);
  const heartShownAt = useRef(0);
  const dismissed = useRef(new Set<string>());
  const heart = useSyncExternalStore(subscribeToHeartReceipts,
    () => getDailyReflectionHeartReceipt(owner, completion?.qtRecordId ?? shareRecord?.id ?? shareRecordId),
    () => null,
  );
  useEffect(() => {
    heartShownAt.current = heart ? performance.now() : 0;
  }, [heart]);

  useEffect(() => {
    mounted.current = true;
    const client = createClient();
    let active = true;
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
      const expected = completion?.userId ?? shareRecord?.user_id ?? ownerRef.current;
      if (!active || (event !== "SIGNED_OUT" && (!expected || !session?.user.id || session.user.id === expected))) return;
      active = false;
      ownerRef.current = null;
      setOwner(null);
      setLoadedShareRecord(null);
      setStep(null);
      januaryDays.current = null;
      setLast(true);
      setBusy(false);
      locked.current = false;
    });
    const check = async () => {
      const { data, error } = await client.auth.getSession();
      const userId = data.session?.user.id;
      if (error || !active || !userId || (completion && completion.userId !== userId)
          || (shareRecord?.user_id && shareRecord.user_id !== userId)) return;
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
      const heartCheck = withQtDraftTimeout(flushPendingDailyReflectionHearts(client, userId),
        1200, "completion heart receipt").catch(() => undefined);
      // Recovered photo progress may have only the existing record ID. Never
      // turn this lookup into a new completion, award or progress call.
      if (!shareRecord && shareRecordId) {
        void Promise.resolve(client.from("qt_records").select("*").eq("id", shareRecordId)
          .eq("user_id", userId).eq("is_draft", false).maybeSingle()).then(result => {
          if (active && !result.error && result.data) setLoadedShareRecord(result.data);
        }).catch(() => undefined);
      }
      if (!isCurrentCompletion(completion, userId)) return;
      const current = () => active && !leaving.current && ownerRef.current === userId;
      const progress = readQtJanuaryProgress(client, completion, current).then(days => {
        if (days && current()) januaryDays.current = days;
      }).catch(() => { /* An optional display read cannot interrupt other rewards. */ });
      await Promise.all([heartCheck, prepareCompletionRewards(client, completion, current, setAvatar)]);
      if (!current()) return;
      const queue = readCompletionSequence(completion, lang);
      for (const reward of queue) {
        if (reward.step.kind === "badge") new Image().src = reward.step.img;
      }
      await progress;
      if (current() && !confirmedRef.current) setLast(!queue.length && !januaryDays.current);
    };
    preparation.current = check().catch(() => { /* An offline tap still reads confirmed local receipts. */ });
    return () => {
      mounted.current = active = false;
      subscription.unsubscribe();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", recordVisible);
    };
  }, [completion, lang, shareRecord, shareRecordId]);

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
    if (!step) return;
    // A held key or the second half of a double tap cannot dismiss a new step.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        shownAt.current = performance.now();
        locked.current = false;
      });
    });
    return () => cancelAnimationFrame(frame);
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
    onConfirm("/", completion ? { action } : undefined);
  }

  async function next() {
    if (locked.current || leaving.current || document.visibilityState !== "visible") return;
    if (step && performance.now() - shownAt.current < 330) return;
    locked.current = true;
    if (!step && !confirmedRef.current) {
      confirmedRef.current = true;
      confirmationRecordedRef.current = Boolean(observationRef.current);
      observe(observationRef.current, "completion_confirmed", { source: "completion_screen" });
      if (completion && preparation.current) {
        setBusy(true);
        await withQtDraftTimeout(preparation.current, NEXT_WAIT_MS, "completion presentation").catch(() => undefined);
        if (!mounted.current || leaving.current) return;
        // A fast tap can coincide with a delayed +1. Give that confirmed
        // receipt a moment on screen before replacing the completion view.
        if (!heart && document.visibilityState === "visible"
            && getDailyReflectionHeartReceipt(ownerRef.current, completion.qtRecordId)?.completionDate === completion.date) {
          const remaining = heartShownAt.current ? 550 - (performance.now() - heartShownAt.current) : 550;
          if (remaining > 0) await new Promise(resolve => window.setTimeout(resolve, remaining));
          if (!mounted.current || leaving.current) return;
        }
        setBusy(false);
        if (document.visibilityState !== "visible") { locked.current = false; return; }
      }
    }
    const userId = ownerRef.current;
    if (!userId || !isCurrentCompletion(completion, userId)) { goHome(null); return; }
    if (item) {
      acknowledgeObservedPopup(userId, observedKind(item), "confirm");
      if (item.playback) { goHome(item.playback); return; }
      confirmCompletionReward(createClient(), userId, item);
      dismissed.current.add(item.id);
    }
    const remaining = readCompletionSequence(completion, lang).filter(row => !dismissed.current.has(row.id));
    // A challenge count has no reward receipt to consume. A late read can still
    // join the next transition without replacing a visible badge or map.
    if (januaryDays.current && !dismissed.current.has("january")) {
      dismissed.current.add("january");
      setLast(remaining.length === 0);
      setStep({ januaryDays: januaryDays.current });
      return;
    }
    if (!remaining.length) { goHome(null); return; }
    setLast(remaining.length === 1);
    setStep(remaining[0]);
  }

  if (step && "januaryDays" in step) {
    return <JanuaryChallengeView lang={lang} days={step.januaryDays} onNext={next} last={last} />;
  }

  const savedShareRecord = owner ? (shareRecord ?? (loadedShareRecord?.id === shareRecordId ? loadedShareRecord : null)) : null;
  const view = <QTRewardView key={item?.id ?? "complete"} lang={lang}
    step={item?.step ?? { kind: "complete" }} avatarType={avatar}
    heart={!!heart && (!completion || heart.completionDate === completion.date)}
    shareRecord={item ? null : savedShareRecord} notice={item ? null : notice}
    onNext={next} last={last} busy={busy} />;
  return item ? (
    <ObservationPopup key={item.id} userId={owner} kind={observedKind(item)} queued
      instanceKey={item.id} progressDays={item.step.kind === "badge" ? undefined : item.step.days}>
      {view}
    </ObservationPopup>
  ) : view;
}
