"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { createClient } from "@/lib/supabase";
import { getLocalDateString } from "@/lib/date";
import { needsJanuaryFirstCheck } from "@/lib/januaryChallengeEntry";
import { withQtDraftTimeout } from "@/lib/qtDraftSync";
import {
  JANUARY_PERSONAL_CHALLENGE,
  NOVEMBER_PERSONAL_CHALLENGE_ID,
  acknowledgePersonalChallengeAnnouncement,
  acknowledgePersonalChallengeReward,
  flushPersonalChallengeCompletions,
  getPersonalChallengeCompletionRevision,
  hasUnsentJanuaryCompletion,
  personalChallengeRewardSeen,
  readPersonalChallengeAnnouncementSeen,
  readCachedPersonalChallengeStatus,
  recordPersonalChallengeReflectionCompletedBestEffort,
  syncPersonalChallenge,
  type PersonalChallengeReward,
  type PersonalChallengeStatus,
} from "@/lib/personalReflectionChallenges";

type Snapshot = {
  scope: string;
  status: PersonalChallengeStatus | null;
  rewards: PersonalChallengeReward[];
  loading: boolean;
  error: boolean;
  announcementPending: boolean;
  ready: boolean;
  hasCard: boolean;
};

function isAnnouncementOpen(campaign: PersonalChallengeStatus | null, today: string) {
  if (!campaign || today < campaign.announcementDate || today > campaign.endDate) return false;
  if (campaign.challengeId === JANUARY_PERSONAL_CHALLENGE.id) {
    // A December receipt can finish after local midnight or on app resume.
    return today >= "2026-12-28" && today < JANUARY_PERSONAL_CHALLENGE.startDate
      && today === getLocalDateString();
  }
  return campaign.challengeId !== NOVEMBER_PERSONAL_CHALLENGE_ID || today < campaign.startDate;
}

/** Optional campaign state never participates in core Home/progress readiness. */
export function usePersonalReflectionChallenge({ userId, today, ready, completedQtRecordId }: {
  userId: string | null;
  today: string;
  ready: boolean;
  completedQtRecordId: string | null;
}) {
  const scope = userId && today ? `${userId}:${today}` : "";
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const [snapshot, setSnapshot] = useState<Snapshot>({
    scope: "", status: null, rewards: [], loading: true, error: false,
    announcementPending: false, ready: false, hasCard: false,
  });
  const [retryToken, setRetryToken] = useState(0);
  const retry = useCallback(() => setRetryToken(value => value + 1), []);

  useEffect(() => {
    if (!userId || !today || !ready) return;
    let cancelled = false;
    let running = false;
    let rerun = false;
    let firstRefresh = true;
    let retries = 0;
    let retryTimer: number | undefined;
    const afterJanuary = today > JANUARY_PERSONAL_CHALLENGE.endDate;
    // A disconnected response can still have committed on the server. Re-read
    // through the same idempotent sync, never through an extra credit path.
    const scheduleRetry = () => {
      if (!afterJanuary || retries >= 2 || retryTimer !== undefined || !isCurrent()) return false;
      if (!needsJanuaryFirstCheck(userId, today) && !hasUnsentJanuaryCompletion(userId)) return false;
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        void refresh();
      }, retries++ === 0 ? 500 : 3000);
      // Allow the short first retry inside the existing visual deadline.
      return retries === 1;
    };
    let listener: { remove: () => Promise<void> } | null = null;
    const isCurrent = () => !cancelled && currentScope.current === scope && getLocalDateString() === today;
    const refresh = async () => {
      if (!isCurrent() || document.visibilityState === "hidden") return;
      if (running) { rerun = true; return; }
      if (retryTimer !== undefined) { window.clearTimeout(retryTimer); retryTimer = undefined; }
      running = true;
      const resetReadiness = firstRefresh;
      firstRefresh = false;
      const cached = readCachedPersonalChallengeStatus(userId, today);
      setSnapshot(previous => {
        const current = previous.scope === scope ? previous : {
          scope, status: cached?.status ?? null, rewards: [], loading: !cached,
          error: false, announcementPending: false, ready: false, hasCard: !!cached,
        };
        return {
          ...current, loading: !current.hasCard, error: afterJanuary && current.error,
          ...(resetReadiness && !(afterJanuary && current.rewards.length)
            ? { ready: false, rewards: [], announcementPending: false } : {}),
        };
      });
      try {
        const supabase = createClient();
        // The outbox owns original completion dates/offsets. Replaying it later
        // cannot reinterpret yesterday using a new timezone or today's date.
        // Start recovery and the first read together. Only the card can use
        // this first response; automatic popups wait for reconciliation below.
        const recovery = (async () => {
          await withQtDraftTimeout(flushPersonalChallengeCompletions(supabase, userId), 9_000, "personal challenge completion recovery");
          if (!isCurrent()) return;
          if (completedQtRecordId && getLocalDateString() === today) {
            await withQtDraftTimeout(recordPersonalChallengeReflectionCompletedBestEffort(
              supabase, userId, today, completedQtRecordId,
            ), 9_000, "personal challenge same-day recovery");
          }
        })().then(() => ({ error: null }), error => ({ error }));
        let result = await withQtDraftTimeout(syncPersonalChallenge(supabase, userId, today), 9_000, "personal challenge status");
        if (!isCurrent()) return;
        const firstStatus = result.status;
        setSnapshot(previous => previous.scope === scope
          ? {
            ...previous, status: firstStatus, hasCard: true, loading: false, error: afterJanuary && previous.error,
            announcementPending: !!firstStatus && previous.status?.challengeId === firstStatus.challengeId
              ? previous.announcementPending : false,
          }
          : previous);
        const recovered = await recovery;
        if (!isCurrent()) return;
        if (recovered.error) throw recovered.error;
        if (result.completionRevision !== getPersonalChallengeCompletionRevision(userId)) {
          result = await withQtDraftTimeout(syncPersonalChallenge(supabase, userId, today), 9_000, "personal challenge recovered status");
        }
        if (!isCurrent()) return;
        // Publish the card/rewards first. The optional campaign receipt read
        // has its own bounded request and cannot delay their display.
        // An acknowledgement may race the outbox recovery awaited above.
        const rewards = result.rewards.filter(row => !personalChallengeRewardSeen(userId, row.awardId));
        const pending = afterJanuary && hasUnsentJanuaryCompletion(userId);
        const quickRetry = pending && scheduleRetry();
        if (!pending) retries = 0;
        setSnapshot(previous => ({
          scope, status: result.status, rewards,
          loading: false, error: pending, ready: !quickRetry || rewards.length > 0, hasCard: true,
          announcementPending: !!result.status && previous.scope === scope && previous.status?.challengeId === result.status.challengeId
            ? previous.announcementPending : false,
        }));
        const campaign = result.status;
        if (campaign && isAnnouncementOpen(campaign, today)) {
          try {
            const seen = await withQtDraftTimeout(readPersonalChallengeAnnouncementSeen(
              supabase, userId, campaign.challengeId,
            ), 6_000, "personal challenge announcement");
            if (isCurrent() && seen !== null && isAnnouncementOpen(campaign, today)) {
              setSnapshot(previous => previous.scope === scope && previous.status?.challengeId === campaign.challengeId
                ? { ...previous, announcementPending: seen === false } : previous);
            }
          } catch (error) {
            if (isCurrent()) console.warn("개인 묵상 챌린지 공지 확인 실패:", error);
          }
        }
      } catch (error) {
        if (isCurrent()) {
          const quickRetry = scheduleRetry();
          console.warn("개인 묵상 챌린지 확인 실패:", error);
          setSnapshot(previous => ({
            ...(previous.scope === scope ? previous : { scope, status: null, rewards: [], announcementPending: false, hasCard: false }),
            loading: false, error: true, ready: !quickRetry || (previous.scope === scope && previous.ready),
          }));
        }
      } finally {
        running = false;
        if (rerun && isCurrent()) { rerun = false; void refresh(); }
      }
    };
    const onVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    void refresh();
    window.addEventListener("online", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("App")) {
      void App.addListener("appStateChange", ({ isActive }) => { if (isActive) void refresh(); })
        .then(handle => { if (cancelled) void handle.remove(); else listener = handle; })
        .catch(error => console.warn("개인 챌린지 복귀 확인 등록 실패:", error));
    }
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
      window.removeEventListener("online", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      if (listener) void listener.remove();
    };
  }, [userId, today, ready, completedQtRecordId, retryToken, scope]);

  const current = snapshot.scope === scope ? snapshot : null;
  const cached = userId && today ? readCachedPersonalChallengeStatus(userId, today) : null;
  const status = current?.hasCard ? current.status : cached?.status ?? null;
  const campaignId = status?.challengeId;
  const acknowledgeAnnouncement = useCallback(() => {
    // A cached card can open and close before the first network response.
    if (!userId || !campaignId || currentScope.current !== scope) return;
    // Helpers persist the local receipt before their first asynchronous write.
    void acknowledgePersonalChallengeAnnouncement(createClient(), userId, campaignId);
    setSnapshot(previous => previous.scope === scope ? { ...previous, announcementPending: false } : previous);
  }, [userId, scope, campaignId]);

  const acknowledgeReward = useCallback((reward: PersonalChallengeReward) => {
    if (!userId || snapshot.scope !== scope) return;
    if (!personalChallengeRewardSeen(userId, reward.awardId)) {
      void acknowledgePersonalChallengeReward(createClient(), userId, reward);
    }
    setSnapshot(previous => previous.scope === scope
      ? { ...previous, rewards: previous.rewards.filter(row => row.awardId !== reward.awardId) }
      : previous);
  }, [userId, scope, snapshot.scope]);

  return {
    status,
    // The card stays available throughout the notice window, even after confirmation.
    upcoming: !!status && today < status.startDate && isAnnouncementOpen(status, today),
    rewards: current?.rewards ?? [],
    loading: !current?.hasCard && !cached && (!current || current.loading),
    error: current?.error ?? false,
    ready: current?.ready ?? false,
    announcementPending: !!current?.announcementPending && isAnnouncementOpen(current.status, today),
    retry, acknowledgeAnnouncement, acknowledgeReward,
  };
}
