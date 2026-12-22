"use client";

import { useMemo } from "react";
import RewardMapActor from "./RewardMapActor";
import { normalizeRootsAvatarType, type RootsAvatarType } from "@/lib/avatar";
import { getRewardVisualStage, getRewardMapMotion } from "@/lib/rewardMapVisuals";
import type { RewardMapActionKind } from "@/lib/rewardMaps";
import type { NehemiahWallActionKind } from "@/lib/nehemiahWall";

type RewardMapActionProps = {
  trigger: boolean;
  day: number;
  action: RewardMapActionKind;
  avatarType?: RootsAvatarType | null;
  nehemiahAction?: NehemiahWallActionKind;
  onDirectActionVisible?: () => void;
};

/** The reward receipt controls when to run; this component only presents it. */
export default function RewardMapAction({ trigger, day, action, avatarType, onDirectActionVisible }: RewardMapActionProps) {
  const avatar = normalizeRootsAvatarType(avatarType);
  const motion = useMemo(() => {
    if (action === "none" || day <= 0 || day > 500) return null;
    return getRewardMapMotion(getRewardVisualStage(day), avatar, "sequence");
  }, [day, action, avatar]);

  if (!trigger || !motion) return null;
  return <RewardMapActor key={`${day}:${avatar}`} motion={motion}
    startDelayMs={onDirectActionVisible ? 0 : 1200} onActionVisible={onDirectActionVisible} />;
}
