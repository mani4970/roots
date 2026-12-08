import type { RewardMapKind } from "@/lib/rewardMaps";
import { getHedgehogFootCap } from "@/lib/heartShopSmallFriendMotion";

export const DUCK_FRAME_WIDTH = 330;
export const DUCK_FRAME_HEIGHT = 305;
export const DUCK_FRAME_COUNT = 8;
export const DUCK_RENDER_WIDTH = 26;
export const DUCK_ANCHOR_X = 165;
export const DUCK_WALK_FOOT_ANCHOR_Y = 297;
export const DUCK_SWIM_WATER_ANCHOR_Y = 274;

export function isDuckSwimming(mapKind: RewardMapKind, stageNumber: number) {
  return mapKind === "peaceArk" && stageNumber === 9;
}

const ease = (progress: number) => 0.5 - 0.5 * Math.cos(Math.PI * progress);

/** Exact cadence, path and pauses approved in the slow duck preview. */
export function getDuckPose(elapsedMs: number, swimming: boolean, mapWidth: number) {
  const phase = ((elapsedMs % 12000) + 12000) % 12000;
  if (swimming) {
    const radius = mapWidth * 0.05;
    if (phase < 5000) return { frame: 4 + Math.floor(phase / 240) % 4, dx: Math.round((ease(phase / 5000) - 0.5) * radius * 2), direction: 1, phase: "swim" };
    if (phase < 6000) return { frame: 4, dx: Math.round(radius), direction: 1, phase: "float" };
    if (phase < 11000) return { frame: 4 + Math.floor((phase - 6000) / 240) % 4, dx: Math.round((0.5 - ease((phase - 6000) / 5000)) * radius * 2), direction: -1, phase: "swim" };
    return { frame: 4, dx: -Math.round(radius), direction: -1, phase: "float" };
  }
  const progress = Math.max(0, Math.min(1, (mapWidth - 240) / 80));
  const radius = 1.2 + 2.8 * progress;
  if (phase < 4000) return { frame: Math.floor(phase / 220) % 4, dx: Math.round((ease(phase / 4000) - 0.5) * radius * 2), direction: 1, phase: "walk" };
  if (phase < 6000) return { frame: 1, dx: Math.round(radius), direction: 1, phase: "rest" };
  if (phase < 10000) return { frame: Math.floor((phase - 6000) / 220) % 4, dx: Math.round((0.5 - ease((phase - 6000) / 4000)) * radius * 2), direction: -1, phase: "walk" };
  return { frame: 1, dx: -Math.round(radius), direction: -1, phase: "rest" };
}

/** Share the verified shoe safety line with Ttochi on every ground scene. */
export function getDuckLayout(mapWidth: number, mapHeight: number, mapKind: RewardMapKind, stageNumber: number) {
  const swimming = isDuckSwimming(mapKind, stageNumber);
  const renderWidth = mapWidth < 320 ? DUCK_RENDER_WIDTH * mapWidth / 320 : DUCK_RENDER_WIDTH;
  const desiredFoot = mapHeight * (swimming ? 89 : 86) / 100;
  return {
    renderWidth,
    centerX: mapWidth * (swimming ? 24 : 55) / 100,
    footY: swimming ? desiredFoot : Math.min(desiredFoot, getHedgehogFootCap(mapHeight, mapKind, stageNumber)),
    swimming,
  };
}
