"use client";

import { useEffect, useRef, type CSSProperties } from "react";

import {
  DUCK_ANCHOR_X,
  DUCK_FRAME_COUNT,
  DUCK_FRAME_HEIGHT,
  DUCK_FRAME_WIDTH,
  DUCK_SWIM_WATER_ANCHOR_Y,
  DUCK_WALK_FOOT_ANCHOR_Y,
  getDuckLayout,
  getDuckPose,
} from "@/lib/heartShopDuckMotion";
import type { RewardMapKind } from "@/lib/rewardMaps";

type HeartShopDuckFriendProps = {
  enabled: boolean;
  mapKind: RewardMapKind;
  stageNumber: number;
  animate?: boolean;
};

const sheetStyle: CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  maxWidth: "none",
  userSelect: "none",
  pointerEvents: "none",
  imageRendering: "pixelated",
};

/** The same approved duck walks on land and swims during the Ark flood. */
export default function HeartShopDuckFriend({ enabled, mapKind, stageNumber, animate = true }: HeartShopDuckFriendProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const duckRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLImageElement>(null);
  const elapsedRef = useRef(0);

  useEffect(() => {
    const layer = layerRef.current;
    if (!enabled || !layer) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let mapWidth = layer.clientWidth;
    let mapHeight = layer.clientHeight;
    let requestId = 0;
    let lastTimestamp: number | null = null;

    function render() {
      const duck = duckRef.current;
      const sheet = sheetRef.current;
      if (!duck || !sheet) return;

      const layout = getDuckLayout(mapWidth, mapHeight, mapKind, stageNumber);
      const pose = motionPreference.matches
        ? { dx: 0, frame: layout.swimming ? 4 : 1, direction: 1 }
        : getDuckPose(elapsedRef.current, layout.swimming, mapWidth);
      const scale = layout.renderWidth / DUCK_FRAME_WIDTH;
      const anchorX = DUCK_ANCHOR_X * scale;
      const anchorY = (layout.swimming ? DUCK_SWIM_WATER_ANCHOR_Y : DUCK_WALK_FOOT_ANCHOR_Y) * scale;
      const renderHeight = DUCK_FRAME_HEIGHT * scale;

      duck.style.opacity = mapWidth > 0 && mapHeight > 0 ? "1" : "0";
      duck.style.left = `${layout.centerX}px`;
      duck.style.top = `${layout.footY}px`;
      duck.style.width = `${layout.renderWidth}px`;
      duck.style.height = `${renderHeight}px`;
      duck.style.transformOrigin = `${anchorX}px ${anchorY}px`;
      duck.style.transform = `translate3d(${pose.dx - anchorX}px, ${-anchorY}px, 0) scaleX(${pose.direction})`;
      sheet.style.width = `${layout.renderWidth * DUCK_FRAME_COUNT}px`;
      sheet.style.height = `${renderHeight}px`;
      sheet.style.left = `${-pose.frame * layout.renderWidth}px`;
    }

    function tick(timestamp: number) {
      if (lastTimestamp !== null) elapsedRef.current += Math.min(100, timestamp - lastTimestamp);
      lastTimestamp = timestamp;
      render();
      requestId = window.requestAnimationFrame(tick);
    }

    function updatePlayback() {
      window.cancelAnimationFrame(requestId);
      lastTimestamp = null;
      render();
      if (animate && !motionPreference.matches && !document.hidden) requestId = window.requestAnimationFrame(tick);
    }

    function measure() {
      mapWidth = layer!.clientWidth;
      mapHeight = layer!.clientHeight;
      render();
    }

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(layer);
    motionPreference.addEventListener("change", updatePlayback);
    document.addEventListener("visibilitychange", updatePlayback);
    updatePlayback();

    return () => {
      window.cancelAnimationFrame(requestId);
      resizeObserver.disconnect();
      motionPreference.removeEventListener("change", updatePlayback);
      document.removeEventListener("visibilitychange", updatePlayback);
    };
  }, [animate, enabled, mapKind, stageNumber]);

  if (!enabled) return null;

  return (
    <div ref={layerRef} aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      <div
        ref={duckRef}
        data-heart-shop-friend="duck"
        style={{ position: "absolute", zIndex: 3, opacity: 0, overflow: "hidden", willChange: "transform", imageRendering: "pixelated" }}
      >
        <img ref={sheetRef} src="/images/heart-shop/source-sprites/duck.webp" alt="" draggable={false} style={sheetStyle} />
      </div>
    </div>
  );
}
