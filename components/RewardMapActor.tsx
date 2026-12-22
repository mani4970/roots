"use client";

import { useEffect, useRef, useState } from "react";
import { getMotionPosition, type RewardMapMotion, type RewardSpriteSheet } from "@/lib/rewardMapVisuals";
import { prepareRewardMapImages } from "@/lib/rewardMapImageReady";
import RewardWaterEffect from "@/components/RewardWaterEffect";

export function SpriteStill({ sprite, frame = 0, zoom = 1 }: { sprite: RewardSpriteSheet; frame?: number; zoom?: number }) {
  const width = sprite.renderWidth * zoom;
  const scale = width / (sprite.frameWidthPx ?? sprite.sheetWidth / sprite.frames);
  return (
    <div style={{ width, height: sprite.sheetHeight * scale, overflow: "hidden", position: "relative", imageRendering: "pixelated" }}>
      <img src={sprite.src} alt="" draggable={false} style={{ display: "block", maxWidth: "none", width: sprite.sheetWidth * scale, height: sprite.sheetHeight * scale, transform: `translate3d(${-frame * width}px,0,0)`, imageRendering: "pixelated" }} />
      <RewardWaterEffect sprite={sprite} scale={scale} frame={frame} />
    </div>
  );
}

type RewardMapActorProps = {
  motion: RewardMapMotion;
  playing?: boolean;
  speed?: number;
  repeat?: boolean;
  runToken?: number;
  fixedFrame?: number | null;
  startDelayMs?: number;
  preview?: boolean;
  onStatus?: (value: string) => void;
  onActionVisible?: () => void;
};

type Preparation = {
  motion: RewardMapMotion;
  runToken: number;
  state: "ready" | "error";
  failure?: string;
};

/** A single clock advances travel and poses in both the app and the local QA view. */
export default function RewardMapActor({
  motion, playing = true, speed = 1, repeat = false, runToken = 0,
  fixedFrame = null, startDelayMs = 0, preview = false, onStatus, onActionVisible,
}: RewardMapActorProps) {
  const actor = useRef<HTMLDivElement>(null);
  const groups = useRef<(HTMLDivElement | null)[]>([]);
  const strips = useRef<(HTMLImageElement | null)[]>([]);
  const waterStrips = useRef<(SVGSVGElement | null)[]>([]);
  const statusCallback = useRef(onStatus);
  const actionCallback = useRef(onActionVisible);
  const elapsed = useRef(0);
  const preparedImages = useRef<HTMLImageElement[]>([]);
  const [preparation, setPreparation] = useState<Preparation | null>(null);
  const currentPreparation = preparation?.motion === motion && preparation.runToken === runToken ? preparation : null;
  const ready = currentPreparation?.state === "ready";

  useEffect(() => { statusCallback.current = onStatus; }, [onStatus]);
  useEffect(() => { actionCallback.current = onActionVisible; }, [onActionVisible]);

  useEffect(() => {
    const abort = new AbortController();
    let delay: ReturnType<typeof setTimeout> | undefined;
    elapsed.current = 0;
    statusCallback.current?.("이미지 준비 중");
    void prepareRewardMapImages(motion.segments.map(segment => segment.sprite.src), abort.signal).then(images => {
      if (abort.signal.aborted) return;
      preparedImages.current = images;
      const begin = () => {
        if (!abort.signal.aborted) setPreparation({ motion, runToken, state: "ready" });
      };
      if (startDelayMs > 0) delay = setTimeout(begin, startDelayMs);
      else begin();
    }).catch(error => {
      if (abort.signal.aborted) return;
      setPreparation({ motion, runToken, state: "error", failure: String(error.message ?? error) });
      statusCallback.current?.("이미지를 불러오지 못했어요");
    });
    return () => {
      abort.abort();
      if (delay !== undefined) clearTimeout(delay);
      preparedImages.current = [];
    };
  }, [motion, runToken, startDelayMs]);

  useEffect(() => {
    if (!ready) return;
    let handle = 0;
    let previous: number | null = null;
    let lastStatus = "";
    let visibleFrame = false;
    let reported = false;
    const actionIndex = motion.segments.findIndex(segment => !["등장", "퇴장"].includes(segment.label));
    const tick = (now: number) => {
      // A backgrounded WebView should not skip the sequence when it becomes visible.
      const delta = previous === null ? 0 : Math.min(now - previous, 80);
      previous = now;
      if (playing && fixedFrame === null) elapsed.current += delta * speed;
      let position = getMotionPosition(motion, elapsed.current, repeat);
      if (fixedFrame !== null && motion.segments.length) {
        const index = Math.max(0, actionIndex);
        const segment = motion.segments[index];
        position = { index, segment, elapsed: 0, x: segment.to, frame: Math.min(segment.sprite.frames - 1, Math.max(0, fixedFrame)) };
      }
      const outer = actor.current;
      if (outer) outer.style.visibility = position ? "visible" : "hidden";
      groups.current.forEach((group, index) => {
        if (group) group.style.display = position?.index === index ? "block" : "none";
      });
      if (position && outer) {
        outer.style.transform = `translate3d(${position.x}%,0,0)`;
        const strip = strips.current[position.index];
        const transform = `translate3d(${-position.frame * position.segment.sprite.renderWidth}px,0,0)`;
        if (strip) strip.style.transform = transform;
        const water = waterStrips.current[position.index];
        if (water) water.style.transform = transform;
      }
      const status = position ? position.segment.label : repeat ? "다시 시작 대기" : "재생 완료";
      if (status !== lastStatus) {
        lastStatus = status;
        statusCallback.current?.(status);
      }
      if (outer) {
        outer.dataset.frame = position ? String(position.frame) : "";
        outer.dataset.phase = position?.segment.label ?? "done";
      }
      // Entering from beyond the edge isn't the action. Walking-only scenes
      // also need to reach the viewport. Require a second foreground frame
      // with the actual sprite under the same map, not an obscuring dialog.
      if (actionCallback.current && !reported) {
        let visible = false;
        if (position && position.index === actionIndex && document.visibilityState === "visible"
          && position.x > 0 && position.x < 100) {
          const strip = strips.current[position.index];
          const scene = outer?.closest("[data-reward-map-scene]");
          const rect = strip?.parentElement?.getBoundingClientRect();
          if (scene && strip?.complete && strip.naturalWidth && rect?.width && rect.height) {
            visible = scene.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
              && strip.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false;
          }
        }
        if (visible && visibleFrame) {
          reported = true;
          actionCallback.current();
        }
        visibleFrame = visible;
      }
      // Pausing draws once and preserves elapsed time. Completed app runs release
      // their animation clock instead of scheduling frames indefinitely.
      if (playing && fixedFrame === null && (repeat || elapsed.current < motion.duration)) {
        handle = requestAnimationFrame(tick);
      }
    };
    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [motion, ready, playing, speed, repeat, fixedFrame, runToken]);

  if (currentPreparation?.state === "error") {
    return preview ? <div className="rp-error" role="alert">동작 이미지 오류: {currentPreparation.failure}</div> : null;
  }
  return (
    <div ref={actor} data-reward-map-actor="" data-preview-actor={preview ? "" : undefined} aria-hidden="true" style={{ position: "absolute", inset: 0, zIndex: 4, pointerEvents: "none", visibility: ready ? "visible" : "hidden", willChange: "transform" }}>
      {motion.segments.map((segment, index) => {
        const sprite = segment.sprite;
        const scale = sprite.renderWidth / (sprite.frameWidthPx ?? sprite.sheetWidth / sprite.frames);
        return (
          <div key={`${index}:${sprite.src}`} ref={node => { groups.current[index] = node; }} style={{ display: "none", position: "absolute", left: 0, bottom: motion.bottom }}>
            <div style={{ transform: segment.flip ? "scaleX(-1)" : "none", transformOrigin: "0 0" }}>
              <div style={{ position: "absolute", left: 0, top: 0, width: sprite.renderWidth, height: sprite.sheetHeight * scale, overflow: "hidden", transform: `translate3d(${-(sprite.anchorX ?? (sprite.frameWidthPx ?? sprite.sheetWidth / sprite.frames) / 2) * scale}px,${-(sprite.anchorY ?? sprite.sheetHeight) * scale}px,0)`, imageRendering: "pixelated" }}>
                <img ref={node => { strips.current[index] = node; }} src={sprite.src} alt="" draggable={false} style={{ display: "block", width: sprite.sheetWidth * scale, height: sprite.sheetHeight * scale, maxWidth: "none", imageRendering: "pixelated", willChange: "transform" }} />
                <RewardWaterEffect ref={node => { waterStrips.current[index] = node; }} sprite={sprite} scale={scale} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
