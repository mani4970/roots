"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Construction, Droplets, Hammer, HandHeart, Sparkles, Sprout } from "lucide-react";
import { isDesktopLayout, subscribeToDesktopLayout } from "@/lib/desktopLayout";
import { t, type Lang } from "@/lib/i18n";
import { getRootsAvatarImageSrc, getRootsAvatarLabel, type RootsAvatarType } from "@/lib/avatar";
import { getCurrentRewardMapCycle, getRewardMapBackground } from "@/lib/rewardMaps";
import { getQtRewardCopy, qtRewardText, type QTRewardStep } from "@/lib/qtRewardCopy";
import type { QtShareRecord } from "@/lib/qtShare";
import QtExternalShareButton from "@/components/QtExternalShareButton";
import { startQtBadgeFireworks } from "./qtBadgeFireworks";
import { RewardImage, RewardNext, useRewardActions } from "./RewardActions";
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
  onRetry?: () => void;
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

/** Resolve once per transition so preloading uses the same art as the view. */
export function rewardImageSource(step: QTRewardStep, avatarType: RootsAvatarType) {
  if (step.kind === "complete") return "/icon-qt.webp";
  if (step.kind === "badge") return step.img;
  if (step.kind === "action") return getRootsAvatarImageSrc(avatarType);
  const hour = new Date().getHours();
  return getRewardMapBackground(getCurrentRewardMapCycle(step.days), hour >= 19 || hour < 6, avatarType);
}

function Illustration({ step, avatarType, lang, onReady }: Pick<Props, "step" | "avatarType" | "lang"> & { onReady: () => void }) {
  const src = rewardImageSource(step, avatarType);
  if (step.kind === "complete") return (
    <div className={styles.art}>
      <div className={styles.halo} />
      <RewardImage onReady={onReady} className={styles.book} src={src} alt={t("qt_complete_title", lang)} />
      <span className={styles.roundcheck}><Check aria-hidden="true" /></span>
      <Twinkles />
    </div>
  );
  if (step.kind === "badge") return (
    <div className={styles.art} data-badge-key={step.key}>
      <BadgeFireworks />
      <RewardImage onReady={onReady} className={styles.badge} src={src} alt="" />
    </div>
  );
  if (step.kind === "action") return (
    <div className={styles.art}>
      <RewardImage onReady={onReady} className={styles.actor} src={src} alt={getRootsAvatarLabel(avatarType, lang)} />
      <Twinkles />
    </div>
  );
  return (
    <div className={styles.scenicArt}>
      <RewardImage onReady={onReady} className={styles.scenery} src={src} alt="" />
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

// Keep a newly confirmed +1 on screen before revealing the buttons.
// A very late receipt must not remove controls that are already in use.
function useWaitForHeart(earned: boolean, pending: boolean) {
  const revealed = useRef(false);
  const [shown, setShown] = useState(false);
  const waiting = pending || (earned && !shown && !revealed.current);
  useEffect(() => {
    if (!waiting) revealed.current = true;
  }, [waiting]);
  useEffect(() => {
    if (!earned || revealed.current) return;
    const timer = window.setTimeout(() => setShown(true), 550);
    return () => window.clearTimeout(timer);
  }, [earned]);
  return waiting;
}

/** Display only. The caller supplies earned items, handles acknowledgement and owns the Home transition. */
export default function QTRewardView({ step, lang, avatarType, heart, notice, shareRecord, onNext, last, busy, onRetry }: Props) {
  const complete = step.kind === "complete";
  const columns = useQTRewardColumns();
  const [sharing, setSharing] = useState(false);
  const { label, title, msg } = getQtRewardCopy(step, avatarType, lang);
  const identity = step.kind === "badge" ? step.key : step.kind === "complete" ? step.kind : step.kind + step.days;
  const { visible, onReady } = useRewardActions(identity);
  const waiting = useWaitForHeart(complete && heart, !visible);

  return (
    <div className={columns ? `${styles.screen} ${styles.columns}` : styles.screen} lang={lang} data-qt-completion="ready" data-qt-reward-step={step.kind}>
      <div className={styles.frame}>
        {(complete || step.kind === "map_complete") && <Confetti />}
        <div className={styles.body}>
          <div key={identity} className={styles.scroll}>
            <div className={styles.content}>
              <div className={styles.visual}>
                <Illustration onReady={onReady} step={step} avatarType={avatarType} lang={lang} />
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
              <div className={styles.share} style={{ visibility: waiting ? "hidden" : "visible" }}>
                <QtExternalShareButton quietPreparation record={shareRecord} lang={lang} disabled={waiting || busy || !!onRetry}
                  label={qtRewardText.share[lang]} onSharingChange={setSharing} />
              </div>
            )}
            <RewardNext lang={lang} visible={!waiting} busy={busy} home={last}
              disabled={!!shareRecord && sharing} onNext={onNext} onRetry={onRetry} />
          </div>
        </div>
      </div>
    </div>
  );
}
