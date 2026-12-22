"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Check, Construction, Droplets, Hammer, HandHeart, House, Loader2, Sparkles, Sprout } from "lucide-react";
import { isDesktopLayout, subscribeToDesktopLayout } from "@/lib/desktopLayout";
import { t, type Lang } from "@/lib/i18n";
import { getRootsAvatarImageSrc, getRootsAvatarLabel, type RootsAvatarType } from "@/lib/avatar";
import { getCurrentRewardMapCycle, getRewardMapBackground } from "@/lib/rewardMaps";
import { getQtRewardCopy, qtRewardText, type QTRewardStep } from "@/lib/qtRewardCopy";
import type { QtShareRecord } from "@/lib/qtShare";
import QtExternalShareButton from "@/components/QtExternalShareButton";
import { startQtBadgeFireworks } from "./qtBadgeFireworks";
import styles from "./QTRewardView.module.css";

export type { QTBadgeStep, QTRewardStep } from "@/lib/qtRewardCopy";

type Props = {
  step: QTRewardStep;
  lang: Lang;
  avatarType: RootsAvatarType;
  heart: boolean;
  notice?: string | null;
  shareRecord?: QtShareRecord | null;
  onNext: () => void;
  last: boolean;
  busy: boolean;
};

const sparkleLayout = [
  [4, 28, 8, 0], [84, 10, 10, 0], [12, 64, 5, 1], [90, 65, 6, 0], [17, 9, 3.8, 1],
  [82, 81, 3.8, 1], [1, 51, 2.6, 0], [95, 36, 3.9, 1], [18, 82, 3, 0],
];

function Twinkles() {
  return sparkleLayout.map(([x, y, size, green], index) => (
    <svg aria-hidden="true" key={index} className={styles.spark} viewBox="0 0 28 31"
      style={{ left: x + "%", top: y + "%", width: size + "%", animationDelay: -index * .26 + "s" }}>
      <path fill={green ? "#90b477" : "#efb849"} d="M14 0C16 11 18 13 28 15C18 18 16 20 14 31C12 20 9 18 0 15C10 13 12 11 14 0Z" />
    </svg>
  ));
}

const colors = ["#e3ac48", "#97b475", "#ec976e", "#f6d885", "#7fa59b"];
const confetti = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37 % 100) + "%",
  background: colors[i % colors.length],
  width: 4 + i % 4,
  height: 7 + i % 6,
  animationDuration: (1.75 + i % 9 * .17) + "s",
  animationDelay: (i % 11 * .072) + "s",
  "--dx": (i % 2 ? -1 : 1) * (7 + i * 13 % 45) + "px",
  "--turn": (140 + i * 79 % 590) + "deg",
}));

function Confetti() {
  return <div aria-hidden="true" className={styles.party}>
    {confetti.map((style, index) => <i key={index} style={style} />)}
  </div>;
}

function BadgeFireworks() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) return startQtBadgeFireworks(ref.current);
  }, []);
  return <canvas aria-hidden="true" ref={ref} className={styles.fireworks} />;
}

export function RewardHeart({ label }: { label: string }) {
  return (
    <div role="status" className={styles.heart}>
      <svg aria-hidden="true" viewBox="0 0 24 22">
        <path fill="#f3a927" d="M5 1h5v2h4V1h5v2h3v3h2v7h-3v3h-3v3h-3v2H9v-2H6v-3H3v-3H0V6h2V3h3z" />
        <path fill="#ffd457" d="M5 2h5v2h4V2h5v2h3v7h-3v3h-3v3h-3v2h-2v-2H8v-3H5v-3H2V6h3z" />
        <path fill="#fff5c3" d="M5 4h4v2H6v4H4V6h1z" />
      </svg>
      {label}
    </div>
  );
}

function Illustration({ step, avatarType, lang }: Pick<Props, "step" | "avatarType" | "lang">) {
  if (step.kind === "complete") return (
    <div className={styles.art}>
      <div className={styles.halo} />
      <img className={styles.book} src="/icon-qt.webp" alt={t("qt_complete_title", lang)} />
      <span className={styles.roundcheck}><Check aria-hidden="true" /></span>
      <Twinkles />
    </div>
  );
  if (step.kind === "badge") return (
    <div className={styles.art} data-badge-key={step.key}>
      <BadgeFireworks />
      <img className={styles.badge} src={step.img} alt="" />
    </div>
  );
  if (step.kind === "action") return (
    <div className={styles.art}>
      <img className={styles.actor} src={getRootsAvatarImageSrc(avatarType)} alt={getRootsAvatarLabel(avatarType, lang)} />
      <Twinkles />
    </div>
  );
  const hour = new Date().getHours();
  const background = getRewardMapBackground(getCurrentRewardMapCycle(step.days), hour >= 19 || hour < 6, avatarType);
  return (
    <div className={styles.scenicArt}>
      <img className={styles.scenery} src={background} alt="" />
    </div>
  );
}

function LabelIcon({ step }: { step: QTRewardStep }) {
  if (step.kind === "badge" || step.kind === "complete") return null;
  if (step.kind !== "action") return step.kind === "map_complete" ? <Sprout aria-hidden="true" /> : <Sparkles aria-hidden="true" />;
  const kind = getCurrentRewardMapCycle(step.days).kind;
  const Icon = kind === "garden" ? Droplets : kind === "peaceArk" ? Hammer : kind === "nehemiahWall" ? Construction : HandHeart;
  return <Icon aria-hidden="true" />;
}

// Desktop and tablet follow the app shell. Only short landscape phones
// need two columns while the rest of the app uses compact navigation.
const phoneLandscape = "(orientation: landscape) and (min-width: 460px) and (max-height: 700px)";

function getRewardColumnsSnapshot() {
  if (isDesktopLayout()) return true;
  const root = document.documentElement;
  return !root.hasAttribute("data-roots-desktop-client")
    && !root.hasAttribute("data-roots-tablet-client")
    && window.matchMedia(phoneLandscape).matches;
}

function subscribeToRewardLayout(update: () => void) {
  const unsubscribe = subscribeToDesktopLayout(update);
  const phone = window.matchMedia(phoneLandscape);
  phone.addEventListener("change", update);
  return () => {
    phone.removeEventListener("change", update);
    unsubscribe();
  };
}

export function useQTRewardColumns() {
  return useSyncExternalStore(subscribeToRewardLayout, getRewardColumnsSnapshot, () => false);
}

/** Display only. The caller supplies earned items, handles acknowledgement and owns the Home transition. */
export default function QTRewardView({ step, lang, avatarType, heart, notice, shareRecord, onNext, last, busy }: Props) {
  const complete = step.kind === "complete";
  const columns = useQTRewardColumns();
  const [sharing, setSharing] = useState(false);
  const { label, title, msg } = getQtRewardCopy(step, avatarType, lang);
  const identity = step.kind === "badge" ? step.key : step.kind === "complete" ? step.kind : step.kind + step.days;
  const next = last ? (lang === "ko" ? "홈으로 가기" : t("qt_complete_go_home", lang)) : t("onboarding_next", lang);

  return (
    <div className={columns ? `${styles.screen} ${styles.columns}` : styles.screen} lang={lang} data-qt-completion="ready" data-qt-reward-step={step.kind}>
      <div className={styles.frame}>
        {(complete || step.kind === "map_complete") && <Confetti />}
        <div className={styles.body}>
          <div key={identity} className={styles.scroll}>
            <div className={styles.content}>
              <div className={styles.visual}>
                <Illustration step={step} avatarType={avatarType} lang={lang} />
              </div>
              <div className={styles.message}>
                <div className={styles.copy} aria-live="polite">
                  {label && <div className={styles.kicker}><LabelIcon step={step} />{label}</div>}
                  <h1>{title}</h1>
                  <p className={styles.desc}>{msg}</p>
                  {complete && heart && <RewardHeart label={t("qt_complete_heart_earned", lang).replace(/^💛\s*/, "")} />}
                </div>
              </div>
              {complete && notice && <p className={styles.notice} role="status">{notice}</p>}
            </div>
          </div>
          <div className={styles.foot}>
            {complete && shareRecord && (
              <div className={styles.share}>
                <QtExternalShareButton record={shareRecord} lang={lang} disabled={busy}
                  label={qtRewardText.share[lang]} onSharingChange={setSharing} />
              </div>
            )}
            <button type="button" className={styles.next} data-qt-reward-next="" disabled={busy || (!!shareRecord && sharing)}
              aria-busy={busy} onClick={onNext}>
              {busy ? <><Loader2 className={styles.spinner} aria-hidden="true" />{qtRewardText.checking[lang]}</> : (
                <>{last && <House aria-hidden="true" />}{next}{!last && <ArrowRight aria-hidden="true" className={styles.arrow} />}</>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
