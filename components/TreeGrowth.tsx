"use client";
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import RewardMapDayBadge from "./RewardMapDayBadge";
import RewardMapAction from "./RewardMapAction";
import HeartShopMapFriends from "./HeartShopMapFriends";
import PeaceArkStaticItems from "./PeaceArkStaticItems";
import styles from "./TreeGrowth.module.css";
import { useLang } from "@/lib/useLang";
import { t, type Lang } from "@/lib/i18n";
import { parseLocalDateString } from "@/lib/date";
import { normalizeRootsAvatarType, type RootsAvatarType } from "@/lib/avatar";
import { getNehemiahStageProgress } from "@/lib/nehemiahWall";
import { getNehemiahWallCopy } from "@/lib/nehemiahWallText";
import { getGalileeProgress } from "@/lib/galileeJourney";
import { getGalileeJourneyCopy } from "@/lib/galileeJourneyText";
import type { HeartShopMapItemId } from "@/lib/heartShopItems";
import {
  getRewardMapBackground,
  getRewardMapFallbackTitleKey,
  getRewardMapProgressInTen,
  getRewardMapProgressPercent,
  getRewardMapStage,
  getRewardMapTitleKey,
  getVisibleRewardMapCycles,
  type RewardMapCycle,
} from "@/lib/rewardMaps";

interface TreeGrowthProps {
  decoration?: ReactNode;
  days: number;
  lastCheckin: string | null;
  showRootsMan?: boolean;
  onDirectActionVisible?: () => void;
  ownerName?: string;
  avatarType?: RootsAvatarType | null;
  heartShopItemIds?: HeartShopMapItemId[];
}

const NIGHT_START_HOUR = 19;
const NIGHT_END_HOUR = 6;
// The 430px phone layout gives the scene 398px after its two 16px margins.
const MAP_REFERENCE_WIDTH = 398;

function isNightTime() {
  const h = new Date().getHours();
  return h >= NIGHT_START_HOUR || h < NIGHT_END_HOUR;
}

function getDaysSinceLastCheckin(lastCheckin: string | null) {
  if (!lastCheckin) return 0;
  const last = parseLocalDateString(lastCheckin);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  last.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - last.getTime()) / 86400000);
}

export default function TreeGrowth(props: TreeGrowthProps) {
  const lang = useLang();
  return <RewardMapView {...props} lang={lang} />;
}

/** The same map view is available to local QA without account or language syncing. */
export function RewardMapView({ decoration, days, lastCheckin, showRootsMan = false, onDirectActionVisible, ownerName, avatarType, heartShopItemIds = [], lang, night }: TreeGrowthProps & { lang: Lang; night?: boolean }) {
  const cycles = useMemo(() => getVisibleRewardMapCycles(days), [days]);
  const [selectedIndex, setSelectedIndex] = useState(() => Math.max(cycles.length - 1, 0));
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const activeMap = useRef(selectedIndex);
  const userScrolling = useRef(false);
  const railWidth = useRef(0);
  const mouseDrag = useRef<{ id: number; x: number; y: number; startLeft: number; scale: number; moved: boolean } | null>(null);
  const owner = ownerName?.trim() || t("profile_default_name", lang);
  const isNight = night ?? isNightTime();
  const daysSince = getDaysSinceLastCheckin(lastCheckin);
  const isAway = daysSince >= 3;
  const normalizedAvatarType = normalizeRootsAvatarType(avatarType);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    activeMap.current = Math.max(cycles.length - 1, 0);
    userScrolling.current = false;
    setSelectedIndex(activeMap.current);

    // The native app can switch from its initial layout to the wide layout
    // after mount. Keep the same map when WebKit recalculates its snap points.
    let previousExtent = -1;
    railWidth.current = 0;
    const alignMap = () => {
      const width = scroller.clientWidth;
      const extent = scroller.scrollWidth;
      if (!width || (width === railWidth.current && extent === previousExtent)) return;
      railWidth.current = width;
      previousExtent = extent;
      userScrolling.current = false;
      scroller.style.setProperty("--roots-map-scene-scale", String(width / MAP_REFERENCE_WIDTH));
      scroller.scrollTo({ left: width * activeMap.current, behavior: "instant" });
    };
    alignMap();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", alignMap);
      return () => window.removeEventListener("resize", alignMap);
    }
    const observer = new ResizeObserver(alignMap);
    observer.observe(scroller);
    for (const card of Array.from(scroller.children)) observer.observe(card);
    return () => observer.disconnect();
  }, [cycles.length, days]);

  function handleScroll() {
    const node = scrollerRef.current;
    if (!node || !userScrolling.current || !node.clientWidth || node.clientWidth !== railWidth.current) return;
    const index = Math.round(node.scrollLeft / node.clientWidth);
    activeMap.current = Math.max(0, Math.min(index, cycles.length - 1));
    setSelectedIndex(activeMap.current);
  }

  function goToMap(index: number, smooth = false) {
    const node = scrollerRef.current;
    if (!node || !cycles[index]) return;
    userScrolling.current = false;
    activeMap.current = index;
    const animate = smooth && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollTo({ left: index * node.clientWidth, behavior: animate ? "smooth" : "instant" });
    setSelectedIndex(index);
  }

  function startMouseDrag(event: PointerEvent<HTMLDivElement>) {
    userScrolling.current = true;
    if (event.pointerType !== "mouse" || event.button !== 0 || cycles.length < 2) return;
    const rail = event.currentTarget;
    mouseDrag.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY, startLeft: rail.scrollLeft,
      scale: rail.getBoundingClientRect().width / rail.clientWidth || 1, moved: false,
    };
    rail.setPointerCapture(event.pointerId);
  }

  function moveMouseDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = mouseDrag.current;
    if (!drag || event.pointerId !== drag.id) return;
    const rail = event.currentTarget;
    const dx = event.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(event.clientY - drag.y)) return;
      drag.moved = true;
      rail.classList.add(styles.dragging);
    }
    rail.scrollLeft = drag.startLeft - dx / drag.scale;
  }

  function finishMouseDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = mouseDrag.current;
    if (!drag || event.pointerId !== drag.id) return;
    mouseDrag.current = null;
    const rail = event.currentTarget;
    if (rail.hasPointerCapture(event.pointerId)) rail.releasePointerCapture(event.pointerId);
    if (!drag.moved) return;

    const distance = (drag.x - event.clientX) / drag.scale;
    const step = event.type === "pointerup" && Math.abs(distance) >= Math.min(40, rail.clientWidth / 6)
      ? Math.sign(distance) : 0;
    const initial = Math.round(drag.startLeft / rail.clientWidth);
    rail.classList.remove(styles.dragging);
    goToMap(Math.max(0, Math.min(initial + step, cycles.length - 1)), true);
  }

  const selectedCycle = cycles[selectedIndex] ?? cycles[cycles.length - 1] ?? cycles[0];
  const progressInTen = selectedCycle ? getRewardMapProgressInTen(selectedCycle) : 0;
  const periodProgress = selectedCycle ? getRewardMapProgressPercent(selectedCycle) : 0;
  const selectedProgressLabel = selectedCycle
    ? selectedCycle.kind === "galilee"
      ? (() => {
          const progress = getGalileeProgress(selectedCycle.isComplete ? 500 : 300 + selectedCycle.progressDay);
          return `${progress.current} / ${progress.total}`;
        })()
      : selectedCycle.kind === "nehemiahWall"
      ? (() => {
          const progress = getNehemiahStageProgress(selectedCycle.isComplete ? 100 : selectedCycle.progressDay);
          return `${progress.current} / ${progress.total}`;
        })()
      : t("tree_progress", lang, { n: progressInTen })
    : "";

  const selectedDayLabel = selectedCycle?.isCurrent
    ? String(days)
    : selectedCycle ? `${selectedCycle.startDay}–${selectedCycle.endDay}` : "";
  const selectedDayDescription = selectedCycle?.isCurrent
    ? t("tree_day_count", lang, { n: days })
    : selectedCycle ? t("reward_map_day_range", lang, { start: selectedCycle.startDay, end: selectedCycle.endDay }) : "";

  return (
    <div style={{ margin: "0 16px 14px" }}>
      {isAway && (
        <div style={{ background: "rgba(196,149,106,0.12)", border: "1px solid rgba(196,149,106,0.25)", borderRadius: 12, padding: "8px 14px", marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
          <img src="/roots-logo-transparent-96.png" alt="Roots" width={18} height={18} style={{ objectFit: "contain", imageRendering: "pixelated", flexShrink: 0 }} />
          <span style={{ fontSize: 12, color: "var(--terra-dark)" }}>
            {t("tree_away_msg", lang, { n: daysSince })}
          </span>
        </div>
      )}

      {selectedCycle && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, padding: "0 2px" }}>
          <div className="progress-bar" style={{ flex: "1 1 auto", width: "auto" }}>
            <div className="progress-fill" style={{ width: `${periodProgress}%` }} />
          </div>
          <span data-reward-map-progress="" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, color: "var(--text3)", flex: "0 0 auto", lineHeight: 1, whiteSpace: "nowrap" }}>
            <span>{selectedProgressLabel.replace(/\s+/g, "")}</span><span aria-hidden="true">·</span>
            <RewardMapDayBadge value={selectedDayLabel} label={selectedDayDescription} />
          </span>
        </div>
      )}

      <div className={styles.carousel}>
        <div
          ref={scrollerRef}
          className={styles.rail}
          data-reward-map-rail=""
          data-paged={cycles.length > 1 || undefined}
          onScroll={handleScroll}
          onWheel={() => { userScrolling.current = true; }}
          onKeyDown={() => { userScrolling.current = true; }}
          onPointerDown={startMouseDrag}
          onPointerMove={moveMouseDrag}
          onPointerUp={finishMouseDrag}
          onPointerCancel={finishMouseDrag}
          onLostPointerCapture={finishMouseDrag}
          onDragStart={event => { if (mouseDrag.current) event.preventDefault(); }}
        >
          {cycles.map((cycle) => (
            <RewardMapCard
              key={cycle.cycleIndex}
              lang={lang}
              cycle={cycle}
              days={days}
              isNight={isNight}
              owner={owner}
              showAction={showRootsMan && cycle.isCurrent}
              onDirectActionVisible={cycle.isCurrent ? onDirectActionVisible : undefined}
              avatarType={normalizedAvatarType}
              heartShopItemIds={heartShopItemIds}
            />
          ))}
        </div>
        {decoration}
        {cycles.length > 1 && (
          <>
            <button type="button" className={`${styles.arrow} ${styles.previous}`}
              disabled={selectedIndex <= 0} aria-label={t("reward_map_previous", lang)} onClick={() => goToMap(selectedIndex - 1)}>
              <ChevronLeft aria-hidden="true" size={22} />
            </button>
            <button type="button" className={`${styles.arrow} ${styles.next}`}
              disabled={selectedIndex >= cycles.length - 1} aria-label={t("reward_map_next", lang)} onClick={() => goToMap(selectedIndex + 1)}>
              <ChevronRight aria-hidden="true" size={22} />
            </button>
          </>
        )}
      </div>

      {cycles.length > 1 && (
        <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 8 }}>
          {cycles.map((cycle, index) => (
            <button
              key={cycle.cycleIndex}
              type="button"
              onClick={() => goToMap(index, true)}
              aria-label={`${index + 1}`}
              aria-current={index === selectedIndex || undefined}
              style={{
                width: index === selectedIndex ? 18 : 7,
                height: 7,
                borderRadius: 999,
                border: "none",
                padding: 0,
                background: index === selectedIndex ? "var(--sage)" : "rgba(122,157,122,0.24)",
                cursor: "pointer",
                transition: "width 160ms ease",
              }}
            />
          ))}
        </div>
      )}

    </div>
  );
}

function RewardMapCard({ cycle, days, isNight, owner, showAction, onDirectActionVisible, avatarType, heartShopItemIds, lang }: { cycle: RewardMapCycle; days: number; isNight: boolean; owner: string; showAction: boolean; onDirectActionVisible?: () => void; avatarType: RootsAvatarType; heartShopItemIds: HeartShopMapItemId[]; lang: Lang }) {
  const stage = getRewardMapStage(cycle);
  const isNehemiah = cycle.kind === "nehemiahWall";
  const isFuture = cycle.kind === "futureJourney" || cycle.kind === "futureMap";
  const nehemiahCopy = isNehemiah ? getNehemiahWallCopy(lang) : null;
  const galileeCopy = cycle.kind === "galilee" ? getGalileeJourneyCopy(lang) : null;
  const actionDay = cycle.isComplete ? cycle.endDay : Math.max(0, cycle.startDay + cycle.progressDay - 1);
  const titleKey = getRewardMapTitleKey(cycle.kind);
  const fallbackTitleKey = getRewardMapFallbackTitleKey(cycle.kind);
  const title = galileeCopy ? galileeCopy.title(owner) : nehemiahCopy ? nehemiahCopy.title(owner) : t(titleKey, lang, { name: owner });
  const fallbackTitle = galileeCopy?.fallbackTitle ?? nehemiahCopy?.fallbackTitle ?? t(fallbackTitleKey, lang);
  const imgSrc = isFuture ? null : getRewardMapBackground(cycle, isNight, avatarType);

  return (
    <div data-reward-map-kind={cycle.kind} data-reward-map-day={actionDay} data-current={cycle.isCurrent || undefined} style={{ flex: "0 0 100%", scrollSnapAlign: "center" }}>
      <div style={{ position: "relative", borderRadius: 20, overflow: "hidden", aspectRatio: "16/9", background: "var(--bg2)" }}>
        <div className={styles.scene} data-reward-map-scene="">
          {imgSrc ? (
            <Image src={imgSrc} alt={title || fallbackTitle} fill style={{ objectFit: "cover", imageRendering: "pixelated" }} priority={cycle.isCurrent} />
          ) : (
            <div
              aria-label={title || fallbackTitle}
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "linear-gradient(145deg, var(--bg2), var(--sage-light))",
              }}
            >
              <img src="/roots-logo-transparent-160.png" alt="Roots" width={72} height={72} style={{ objectFit: "contain", imageRendering: "pixelated", opacity: 0.72 }} />
            </div>
          )}

          {cycle.kind === "peaceArk" && (
            <PeaceArkStaticItems stageNumber={stage.stageNumber} enabledItemIds={heartShopItemIds} />
          )}
          <HeartShopMapFriends itemIds={heartShopItemIds} mapKind={cycle.kind} stageNumber={stage.stageNumber} />
          <div style={{ position: "absolute", inset: 0, zIndex: 4, pointerEvents: "none" }}>
            <RewardMapAction trigger={showAction} day={actionDay} action={stage.action} avatarType={avatarType}
              onDirectActionVisible={onDirectActionVisible} />
          </div>
        </div>


      </div>
    </div>
  );
}
