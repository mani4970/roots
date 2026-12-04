"use client";

import RewardMapActor from "@/components/RewardMapActor";
import type { RewardMapMotion } from "@/lib/rewardMapVisuals";

export { SpriteStill } from "@/components/RewardMapActor";

export default function PreviewActor(props: {
  motion: RewardMapMotion;
  playing: boolean;
  speed: number;
  repeat: boolean;
  runToken: number;
  fixedFrame: number | null;
  onStatus?: (value: string) => void;
}) {
  return <RewardMapActor {...props} preview />;
}
