import type { RewardMapKind } from "@/lib/rewardMaps";

export const BEE_FRAME_WIDTH = 385;
export const BEE_FRAME_HEIGHT = 430;
export const BEE_RENDER_WIDTH = 17;
export const HEDGEHOG_FRAME_WIDTH = 377;
export const HEDGEHOG_FRAME_HEIGHT = 290;
export const HEDGEHOG_FOOT_ANCHOR = 286;

/** Keep the same small flight area on all four story maps. */
export function getBeePose(elapsedMs: number, mapWidth: number, mapHeight: number) {
  const phase = elapsedMs % 8400;
  const progress = Math.min(phase / 7800, 1);
  const angle = 2 * Math.PI * (0.5 - 0.5 * Math.cos(Math.PI * progress));

  return {
    frame: Math.floor(elapsedMs / 60) % 4,
    dx: phase < 7800 ? Math.round(Math.sin(angle) * mapWidth * 0.02) : 0,
    dy: phase < 7800 ? Math.round(Math.sin(2 * angle) * mapHeight * 0.015) : 0,
  };
}

/** Leave three pixels above the highest foreground shoe band. */
export function getHedgehogFootCap(mapHeight: number, mapKind: RewardMapKind, stageNumber: number) {
  if (mapKind === "peaceArk" && stageNumber === 10) return mapHeight * 0.90 - 10 - 8.1 - 3;
  if (mapKind === "garden") return Math.min(mapHeight - 17 - 13, mapHeight - 23 - 13) - 3;
  if (mapKind === "galilee") return mapHeight * 0.93 - 10 - 3;
  if (mapKind === "peaceArk") return mapHeight * 0.93 - 11 - 9.5 - 3;
  return mapHeight * 0.93 - 11 - 11 - 3;
}

export function getHedgehogLayout(mapWidth: number, mapHeight: number, mapKind: RewardMapKind, stageNumber: number) {
  const renderWidth = mapWidth >= 320 ? 26 : 26 * mapWidth / 320;
  const squirrelWidth = mapKind === "nehemiahWall" ? 15 : 16;
  const squirrelLeft = 0.87 * mapWidth - 16 - squirrelWidth;
  // The squirrel's source sheet includes transparent space below its feet.
  // These are its visible foot positions, rather than its CSS box bottom.
  const squirrelFoot = (mapKind === "peaceArk" ? 0.80 : 0.77) * mapHeight
    + (squirrelWidth === 15 ? 0.186914 : -0.290625);
  const visibleHalfWidth = (444 - 75) * renderWidth / HEDGEHOG_FRAME_WIDTH / 2;

  return {
    renderWidth,
    centerX: squirrelLeft - 8 - visibleHalfWidth,
    footY: Math.min(squirrelFoot + 10, getHedgehogFootCap(mapHeight, mapKind, stageNumber)),
  };
}

export function getHedgehogPose(elapsedMs: number) {
  const phase = elapsedMs % 10000;
  const ease = (progress: number) => 0.5 - 0.5 * Math.cos(Math.PI * progress);

  if (phase < 3400) {
    return { dx: Math.round((ease(phase / 3400) - 0.5) * 8), frame: Math.floor(phase / 110) % 4, direction: 1 };
  }
  if (phase < 5000) {
    return { dx: 4, frame: 4 + Math.floor((phase - 3400) / 300) % 2, direction: 1 };
  }
  if (phase < 8400) {
    return { dx: Math.round((0.5 - ease((phase - 5000) / 3400)) * 8), frame: Math.floor((phase - 5000) / 110) % 4, direction: -1 };
  }
  return { dx: -4, frame: 4 + Math.floor((phase - 8400) / 300) % 2, direction: -1 };
}
