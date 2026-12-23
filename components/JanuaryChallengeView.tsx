"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, ChevronRight } from "lucide-react";
import type { Lang } from "@/lib/i18n";
import { getPersonalCampaignText } from "@/lib/personalReflectionChallengeText";
import { JANUARY_PERSONAL_CHALLENGE as campaign, type PersonalChallengeReward } from "@/lib/personalReflectionChallenges";
import { RewardHeart, useQTRewardColumns } from "./QTRewardView";
import { startQtBadgeFireworks } from "./qtBadgeFireworks";
import { RewardImage, RewardNext, useRewardActions } from "./RewardActions";
import base from "./QTRewardView.module.css";
import styles from "./JanuaryChallengeView.module.css";

type Props = {
  lang: Lang;
  days: number;
  last?: boolean;
  busy?: boolean;
  onRetry?: () => void;
  onNext: () => void;
  reward?: PersonalChallengeReward;
  onViewBadge?: () => void;
};

type Copy = {
  today: string;
  tomorrow: string;
  finished: string;
  gift: string;
  badge: (name: string) => string;
  hearts: (n: number) => string;
};

const copy: Record<Lang, Copy> = {
  ko: {
    today: "오늘도 한 걸음 더!", tomorrow: "내일도 말씀과 함께해요",
    finished: "묵상 챌린지를 완주했어요!", gift: "내일 특별한 선물을 받을 수 있어요",
    badge: name => `${name} 배지`, hearts: n => `하트 ${n}개를 받았어요!`,
  },
  en: {
    today: "Another step forward!", tomorrow: "Come back to God’s Word tomorrow.",
    finished: "You completed the Reflection Challenge!", gift: "A special gift awaits you tomorrow.",
    badge: name => `${name} Badge`, hearts: n => `You received ${n} hearts!`,
  },
  de: {
    today: "Wieder ein Schritt weiter!", tomorrow: "Nimm dir auch morgen Zeit für Gottes Wort.",
    finished: "Stille-Zeit-Challenge geschafft!", gift: "Morgen wartet ein besonderes Geschenk auf dich.",
    badge: name => `Abzeichen „${name}“`, hearts: n => `Du hast ${n} Herzen erhalten!`,
  },
  fr: {
    today: "Encore un pas en avant !", tomorrow: "Retrouve la Parole de Dieu demain.",
    finished: "Tu as réussi le défi de méditation !", gift: "Un cadeau spécial t’attend demain.",
    badge: name => `Badge « ${name} »`, hearts: n => `Tu as reçu ${n} cœurs !`,
  },
  es: {
    today: "¡Un paso más!", tomorrow: "Vuelve mañana a la Palabra de Dios.",
    finished: "¡Completaste el reto devocional!", gift: "Mañana te espera un regalo especial.",
    badge: name => `Insignia «${name}»`, hearts: n => `¡Recibiste ${n} corazones!`,
  },
};

const sprout = "/roots-logo-transparent-160.png";
const glints = [[9, 22, 6.1], [20, 6, 2.4], [20, 61, 2.1], [82, 16, 6.9], [89, 43, 3.8], [72, 64, 2.8], [5, 46, 2.3]];
const total = campaign.requiredDays;

function Sparkle({ style }: { style?: CSSProperties }) {
  return <svg aria-hidden="true" className={styles.spark} viewBox="0 0 28 31" style={style}>
    <path fill="currentColor" d="M14 0C16 11 18 13 28 15C18 18 16 20 14 31C12 20 9 18 0 15C10 13 12 11 14 0Z" />
  </svg>;
}

function Fireworks({ finish = false }: { finish?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let stop: (() => void) | undefined;
    const start = () => { stop = startQtBadgeFireworks(canvas); };
    // The first burst lands with 10/10. The badge scene can start immediately.
    const timer = finish ? window.setTimeout(start, 120) : undefined;
    if (!finish) start();
    return () => { window.clearTimeout(timer); stop?.(); };
  }, [finish]);
  return <canvas aria-hidden="true" className={finish ? styles.bursts : base.fireworks} ref={ref} />;
}

function Meter({ days, label, onReady }: { days: number; label: string; onReady: () => void }) {
  const done = days === total;
  const [advanced, setAdvanced] = useState(() => typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (advanced) { onReady(); return; }
    const timer = window.setTimeout(() => setAdvanced(true), done ? 209 : 690);
    return () => window.clearTimeout(timer);
  }, [advanced, done, onReady]);

  return (
    <div className={styles.meter}>
      {done && <Fireworks finish />}
      <div className={styles.glints} aria-hidden="true">
        {glints.map(([x, y, w], i) => <Sparkle key={i} style={{
          left: x + "%", top: y + "%", width: w + "%", animationDelay: -i * .45 + "s",
        }} />)}
      </div>
      <div className={styles.figures} aria-hidden="true">
        <span className={styles.slot} data-reserve={days}>
          <span data-challenge-count="">{advanced ? days : days - 1}</span>
        </span>
        <span className={styles.slash}>/</span>
        <span className={styles.den}>{total}</span>
      </div>
      <div className={styles.rail} role="progressbar" aria-label={label}
        aria-valuemin={0} aria-valuemax={total} aria-valuenow={days}>
        {Array.from({ length: total }, (_, index) => (
          <div className={index === days - 1 ? styles.today : styles.cell} key={index}>
            {index < days && <span />}
            {index === days - 1 && <>
              <img src={sprout} className={styles.sprout} alt="" data-first={days === 1} />
              <Check aria-hidden="true" className={styles.tick} />
              <div aria-hidden="true" className={styles.flecks}>
                {Array.from({ length: 6 }, (_, i) => <Sparkle key={i} style={{ rotate: (i * 32 - 80) + "deg" }} />)}
              </div>
            </>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Badge({ onReady }: { onReady: () => void }) {
  return (
    <div className={`${base.art} ${styles.art}`} data-badge-key={campaign.id}>
      <Fireworks />
      <RewardImage className={`${base.badge} ${styles.badge}`} alt="" src={campaign.badgeImagePath} onReady={onReady} />
    </div>
  );
}

/** Only an existing award can enter the badge screen. Neither button credits a reward. */
export default function JanuaryChallengeView({ lang, days, last, busy, onRetry, onNext, reward, onViewBadge }: Props) {
  const columns = useQTRewardColumns();
  const labels = getPersonalCampaignText(lang, campaign.id)!;
  const text = copy[lang];
  const done = days === total;
  const home = !!reward || last;
  const chip = <div className={`${base.kicker} ${styles.kicker}`}>{labels.title}</div>;
  const title = reward ? text.badge(labels.badgeName) : done ? text.finished : text.today;
  const { visible, onReady } = useRewardActions(reward?.awardId ?? "day-" + days);
  const primary = <RewardNext challenge className={styles.next} lang={lang} visible={visible}
    home={home} busy={busy} onNext={onNext} onRetry={onRetry} />;
  return (
    <div className={`${base.screen} ${styles.challenge} ${columns ? base.columns + " " + styles.columns : ""}`}
      lang={lang} data-january-challenge={reward ? "reward" : done ? "complete" : "progress"}
      data-qt-completion={reward ? undefined : "ready"} data-qt-reward-step={reward ? "challenge_reward" : "challenge"}>
      <div className={base.frame}>
        <div className={`${base.body} ${styles.body}`}>
          <div className={base.scroll}>
            <div className={`${base.content} ${styles.content}`}>
              <div className={base.visual}>
                {reward ? <Badge onReady={onReady} /> : <>
                  {!columns && chip}
                  <Meter onReady={onReady} key={days} days={days} label={labels.genericTitle} />
                </>}
              </div>
              <div className={`${base.message} ${styles.message}`}>
                <div className={`${base.copy} ${styles.copy}`} aria-live="polite">
                  {(columns || reward) && chip}
                  <h1>{title}</h1>
                  {reward ? (
                    <div className={styles.hearts}><RewardHeart label={text.hearts(reward.rewardHearts)} /></div>
                  ) : <p className={`${base.desc} ${styles.desc}`}>{done ? text.gift : text.tomorrow}</p>}
                </div>
              </div>
            </div>
          </div>
          <div className={base.foot}>
            {reward ? (
              <div className={styles.actions}>
                {primary}
                {visible && <button type="button" className={styles.viewBadge} data-challenge-profile="" disabled={busy} onClick={onViewBadge}>
                  {labels.viewBadge}<ChevronRight aria-hidden="true" />
                </button>}
              </div>
            ) : primary}
          </div>
        </div>
      </div>
    </div>
  );
}
