"use client";

import { useEffect, useRef, type CSSProperties } from "react";

import { HEART_SHOP_MAP_CATALOG } from "@/lib/heartShopCatalog";
import {
  BEE_FRAME_HEIGHT,
  BEE_FRAME_WIDTH,
  BEE_RENDER_WIDTH,
  HEDGEHOG_FOOT_ANCHOR,
  HEDGEHOG_FRAME_HEIGHT,
  HEDGEHOG_FRAME_WIDTH,
  getBeePose,
  getHedgehogLayout,
  getHedgehogPose,
} from "@/lib/heartShopSmallFriendMotion";
import type { RewardMapKind } from "@/lib/rewardMaps";

type HeartShopSmallMapFriendsProps = {
  bee: boolean;
  hedgehog: boolean;
  mapKind: RewardMapKind;
  stageNumber: number;
  animate: boolean;
};

const spriteStyle: CSSProperties = {
  position: "absolute",
  top: 0,
  left: 0,
  maxWidth: "none",
  userSelect: "none",
  pointerEvents: "none",
  imageRendering: "pixelated",
};

/** These two companions keep their approved small motion areas and foot anchor. */
export default function HeartShopSmallMapFriends({ bee, hedgehog, mapKind, stageNumber, animate }: HeartShopSmallMapFriendsProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const beeRef = useRef<HTMLDivElement>(null);
  const beeSheetRef = useRef<HTMLImageElement>(null);
  const hedgehogRef = useRef<HTMLDivElement>(null);
  const hedgehogSheetRef = useRef<HTMLImageElement>(null);
  const elapsedRef = useRef(0);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let mapWidth = layer.clientWidth;
    let mapHeight = layer.clientHeight;
    let requestId = 0;
    let lastTimestamp: number | null = null;

    function render() {
      const elapsed = motionPreference.matches ? 0 : elapsedRef.current;
      const beeElement = beeRef.current;
      const beeSheet = beeSheetRef.current;
      const hedgehogElement = hedgehogRef.current;
      const hedgehogSheet = hedgehogSheetRef.current;
      const opacity = mapWidth > 0 && mapHeight > 0 ? "1" : "0";

      if (beeElement && beeSheet) {
        const pose = getBeePose(elapsed, mapWidth, mapHeight);
        beeElement.style.opacity = opacity;
        beeElement.style.transform = `translate3d(-50%, -50%, 0) translate3d(${pose.dx}px, ${pose.dy}px, 0)`;
        beeSheet.style.left = `${-pose.frame * BEE_RENDER_WIDTH}px`;
      }

      if (hedgehogElement && hedgehogSheet) {
        const layout = getHedgehogLayout(mapWidth, mapHeight, mapKind, stageNumber);
        const pose = motionPreference.matches ? { dx: 0, frame: 4, direction: 1 } : getHedgehogPose(elapsed);
        const anchorX = layout.renderWidth / 2;
        const anchorY = HEDGEHOG_FOOT_ANCHOR * layout.renderWidth / HEDGEHOG_FRAME_WIDTH;
        const renderHeight = HEDGEHOG_FRAME_HEIGHT * layout.renderWidth / HEDGEHOG_FRAME_WIDTH;

        hedgehogElement.style.opacity = opacity;
        hedgehogElement.style.left = `${layout.centerX}px`;
        hedgehogElement.style.top = `${layout.footY}px`;
        hedgehogElement.style.width = `${layout.renderWidth}px`;
        hedgehogElement.style.height = `${renderHeight}px`;
        hedgehogElement.style.transformOrigin = `${anchorX}px ${anchorY}px`;
        hedgehogElement.style.transform = `translate3d(${pose.dx - anchorX}px, ${-anchorY}px, 0) scaleX(${pose.direction})`;
        hedgehogSheet.style.width = `${layout.renderWidth * 6}px`;
        hedgehogSheet.style.height = `${renderHeight}px`;
        hedgehogSheet.style.left = `${-pose.frame * layout.renderWidth}px`;
      }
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
  }, [animate, bee, hedgehog, mapKind, stageNumber]);

  const beeItem = HEART_SHOP_MAP_CATALOG.find(item => item.id === "honeybee");
  const hedgehogItem = HEART_SHOP_MAP_CATALOG.find(item => item.id === "ttochi");

  return (
    <div ref={layerRef} aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {bee && beeItem && (
        <div
          ref={beeRef}
          data-heart-shop-friend="honeybee"
          style={{
            position: "absolute", left: "25%", top: "60%", zIndex: 3, opacity: 0,
            width: BEE_RENDER_WIDTH, height: BEE_FRAME_HEIGHT * BEE_RENDER_WIDTH / BEE_FRAME_WIDTH,
            overflow: "hidden", willChange: "transform", imageRendering: "pixelated",
          }}
        >
          <img
            ref={beeSheetRef}
            src={beeItem.sourceSpriteSheetPath}
            alt=""
            draggable={false}
            style={{ ...spriteStyle, width: BEE_RENDER_WIDTH * 4, height: BEE_FRAME_HEIGHT * BEE_RENDER_WIDTH / BEE_FRAME_WIDTH }}
          />
        </div>
      )}
      {hedgehog && hedgehogItem && (
        <div
          ref={hedgehogRef}
          data-heart-shop-friend="ttochi"
          style={{ position: "absolute", zIndex: 3, opacity: 0, overflow: "hidden", willChange: "transform", imageRendering: "pixelated" }}
        >
          <img ref={hedgehogSheetRef} src={hedgehogItem.sourceSpriteSheetPath} alt="" draggable={false} style={spriteStyle} />
        </div>
      )}
    </div>
  );
}
