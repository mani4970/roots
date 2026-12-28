"use client";

import type { ReactNode } from "react";
import { BookMarked, HandHeart, Trophy } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import type { PersonalChallengeStatus } from "@/lib/personalReflectionChallenges";
import { getHomeDashboardText } from "@/lib/homeDashboardText";
import styles from "./HomeDashboardCards.module.css";

export type HomeDashboardCardsProps = {
  lang: Lang;
  character: ReactNode;
  routineCompleted: number;
  challenge: PersonalChallengeStatus | null;
  challengeUpcoming: boolean;
  challengeLoading: boolean;
  challengeError: boolean;
  gratitudeDays?: number | null;
  routineOpen?: boolean;
  challengeSlot?: (className: string) => ReactNode;
  onOpenRoutine: () => void;
  onOpenChallenge: () => void;
  onOpenGratitude: () => void;
};

/** Home entry points only: completion, rewards and record writes remain in Home. */
export default function HomeDashboardCards({
  lang, character, routineCompleted, challenge, challengeUpcoming, challengeLoading, challengeError, gratitudeDays,
  routineOpen = false, challengeSlot,
  onOpenRoutine, onOpenChallenge, onOpenGratitude,
}: HomeDashboardCardsProps) {
  const text = getHomeDashboardText(lang);
  const routineDone = Math.max(0, Math.min(2, routineCompleted));
  const target = Math.max(1, challenge?.requiredDays ?? 1);
  const completed = Math.max(0, Math.min(target, challenge?.completedDays ?? 0));
  const ratio = challenge && !challengeError ? completed / target : 0;
  const challengeSummary = challengeError ? text.retry
    : challengeLoading && !challenge ? text.loading
    : challenge ? text.challengeProgress(completed, target)
    : text.noChallengeShort;
  const challengeState = challenge?.isComplete || challenge?.awarded ? text.challengeComplete
    : challenge?.hasMissedDay ? text.challengeMissed : "";
  const challengeTitle = challengeUpcoming ? text.challengeUpcoming : text.challengeTitle;
  const challengeLabel = challengeUpcoming ? challengeTitle
    : [challengeTitle, challengeError ? text.challengeLoadError : challengeSummary, challengeState]
      .filter(Boolean).join(". ");
  const recordedDays = typeof gratitudeDays === "number" && Number.isSafeInteger(gratitudeDays) && gratitudeDays > 0
    ? gratitudeDays : null;
  const gratitudeCount = recordedDays === null ? "" : `+${recordedDays}`;
  const gratitudeLabel = recordedDays === null ? text.gratitudeTitle
    : `${text.gratitudeTitle}. ${text.gratitudeDays(recordedDays)}`;

  return (
    <div className={styles.dashboard} lang={lang} data-home-dashboard>
      <button type="button" className={`${styles.tile} ${styles.routine}`} onClick={onOpenRoutine}
        aria-haspopup="dialog" aria-expanded={routineOpen} aria-label={`${text.routineTitle}. ${text.routineProgress(routineDone)}`}>
        <BookMarked className={styles.icon} size={30} strokeWidth={2} aria-hidden="true" />
        <span className={styles.copy}>
          <span className={styles.title}>{text.routineCardTitle.map(line => <span key={line} className={styles.titleLine}>{line}</span>)}</span>
        </span>
      </button>

      <div className={styles.character}>{character}</div>

      {challengeSlot ? challengeSlot(`${styles.tile} ${styles.challenge}`) : (
      <button type="button" className={`${styles.tile} ${styles.challenge}`} onClick={onOpenChallenge}
        aria-haspopup="dialog" aria-label={challengeLabel} aria-busy={challengeLoading && !challenge && !challengeUpcoming}>
        <Trophy className={styles.icon} size={30} strokeWidth={2} aria-hidden="true" />
        {challenge && !challengeUpcoming && !challengeError && (
          <span className={styles.ring} aria-hidden="true">
            <svg viewBox="0 0 44 44" fill="none">
              <circle className={styles.ringTrack} cx="22" cy="22" r="19" />
              <circle className={styles.ringValue} cx="22" cy="22" r="19" pathLength="100"
                transform="rotate(-90 22 22)"
                strokeDasharray={`${ratio * 100} 100`} opacity={ratio > 0 ? 1 : 0} />
            </svg>
            <span className={styles.ringCount}>{completed}/{target}</span>
          </span>
        )}
        <span className={styles.copy}>
          <span className={styles.title}>{challengeTitle}</span>
          {!challengeUpcoming && (!challenge || challengeError) && <span className={styles.summary}>{challengeSummary}</span>}
        </span>
      </button>
      )}

      <button type="button" className={`${styles.tile} ${styles.gratitude}`} onClick={onOpenGratitude}
        aria-haspopup="dialog" aria-label={gratitudeLabel}>
        <span className={styles.gratitudeHeader}>
          <HandHeart className={styles.icon} size={30} strokeWidth={2} aria-hidden="true" />
          {recordedDays !== null && <span className={styles.gratitudeCount} data-gratitude-days={recordedDays}
            aria-hidden="true" style={gratitudeCount.length > 7 ? { fontSize: `${Math.max(7, 98 / gratitudeCount.length)}px` } : undefined}>
            {gratitudeCount}
          </span>}
        </span>
        <span className={styles.copy}>
          <span className={styles.title}>{text.gratitudeCardTitle.map(line => <span key={line} className={styles.titleLine}>{line}</span>)}</span>
        </span>
      </button>
    </div>
  );
}
