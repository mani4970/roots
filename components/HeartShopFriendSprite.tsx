"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { HEART_SHOP_MAP_CATALOG } from "@/lib/heartShopCatalog";
import type { HeartShopMapItemId } from "@/lib/heartShopItems";

type HeartShopFriendSpriteProps = {
  itemId: HeartShopMapItemId;
  renderWidth: number;
  alt?: string;
  animate?: boolean;
  style?: CSSProperties;
};

export default function HeartShopFriendSprite({
  itemId,
  renderWidth,
  alt = "",
  animate = true,
  style,
}: HeartShopFriendSpriteProps) {
  const item = useMemo(
    () => HEART_SHOP_MAP_CATALOG.find(candidate => candidate.id === itemId) ?? HEART_SHOP_MAP_CATALOG[0],
    [itemId],
  );
  const [frame, setFrame] = useState(0);
  const playbackFrameCount = item.previewFrameCount ?? item.frameCount;

  useEffect(() => {
    setFrame(0);
  }, [item.id]);

  useEffect(() => {
    if (!animate || playbackFrameCount <= 1) return;

    const timer = window.setInterval(() => {
      setFrame(current => (current + 1) % playbackFrameCount);
    }, item.intervalMs);

    return () => window.clearInterval(timer);
  }, [animate, playbackFrameCount, item.intervalMs, item.id]);

  const frameWidth = item.sheetWidth / item.frameCount;
  const scale = renderWidth / frameWidth;
  const renderHeight = Math.round(item.sheetHeight * scale);

  return (
    <div
      aria-hidden={alt ? undefined : true}
      style={{
        position: "relative",
        width: renderWidth,
        height: renderHeight,
        overflow: "hidden",
        flexShrink: 0,
        imageRendering: "pixelated",
        ...style,
      }}
    >
      <img
        src={item.sourceSpriteSheetPath}
        alt={alt}
        draggable={false}
        style={{
          position: "absolute",
          top: 0,
          left: -frame * renderWidth,
          width: item.sheetWidth * scale,
          height: renderHeight,
          maxWidth: "none",
          userSelect: "none",
          pointerEvents: "none",
          imageRendering: "pixelated",
        }}
      />
    </div>
  );
}
