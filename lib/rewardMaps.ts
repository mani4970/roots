import type { TKey } from "@/lib/i18n";
import type { RootsAvatarType } from "@/lib/avatar";
import { getNehemiahStageProgress, getNehemiahWallBackground, getNehemiahWallStage } from "@/lib/nehemiahWall";
import { GALILEE_END_DAY, GALILEE_JOURNEY_DAYS, GALILEE_START_DAY, getGalileeBackground, getGalileeProgress, getGalileeStageForCycle } from "@/lib/galileeJourney";

export type RewardMapKind = "garden" | "peaceArk" | "nehemiahWall" | "galilee" | "futureJourney" | "futureMap";

const MAP_SEQUENCE: readonly RewardMapKind[] = [
  "garden",
  "peaceArk",
  "nehemiahWall",
  "galilee",
  "futureJourney",
] as const;

export const REWARD_MAP_CYCLE_DAYS = 100;
export const REWARD_MAP_SEQUENCE_DAYS = GALILEE_END_DAY;

export type RewardMapActionKind = "gardenWater" | "arkCarryWood" | "arkHammer" | "arkWaveBird" | "arkPray" | "nehemiah" | "galilee" | "none";

export interface RewardMapCycle {
  /** Visual card index; Galilee has one card for two hundred-day reward periods. */
  cycleIndex: number;
  sequenceIndex: number;
  kind: RewardMapKind;
  startDay: number;
  endDay: number;
  progressDay: number;
  isCurrent: boolean;
  isComplete: boolean;
}

export interface RewardMapStageInfo {
  stageNumber: number;
  labelKey: TKey;
  descKey: TKey;
  action: RewardMapActionKind;
}

/** Takes a visual card index, rather than getRewardMapCycleIndexForDays(). */
export function getRewardMapKind(cycleIndex: number): RewardMapKind {
  const safeIndex = Math.max(0, Math.floor(cycleIndex || 0));
  return MAP_SEQUENCE[Math.min(safeIndex, MAP_SEQUENCE.length - 1)];
}

export function getRewardMapCycleIndexForDays(days: number): number {
  const safeDays = Math.max(0, Math.floor(days || 0));
  if (safeDays <= 0) return 0;
  return Math.floor((safeDays - 1) / REWARD_MAP_CYCLE_DAYS);
}

export function getRewardMapProgressDay(days: number): number {
  const safeDays = Math.max(0, Math.floor(days || 0));
  if (safeDays <= 0) return 0;
  return ((safeDays - 1) % REWARD_MAP_CYCLE_DAYS) + 1;
}

export function isRewardMapCompletionDay(days: number): boolean {
  const safeDays = Math.max(0, Math.floor(days || 0));
  return safeDays > 0 && safeDays % REWARD_MAP_CYCLE_DAYS === 0;
}

export function isRewardMapStartDay(days: number): boolean {
  const safeDays = Math.max(0, Math.floor(days || 0));
  return safeDays > REWARD_MAP_CYCLE_DAYS && getRewardMapProgressDay(safeDays) === 1;
}

export function getCurrentRewardMapCycle(days: number): RewardMapCycle {
  const safeDays = Number.isFinite(days) ? Math.max(0, Math.floor(days)) : 0;
  if (safeDays >= GALILEE_START_DAY && safeDays <= GALILEE_END_DAY) {
    return buildRewardMapCycle(3, safeDays - GALILEE_START_DAY + 1, true);
  }
  // Visual card indices diverge from the unchanged hundred-day reward helpers
  // after Galilee: the 301–500 journey occupies one card, then 501 starts card 4.
  const cycleIndex = getRewardMapCycleIndexForDays(safeDays) - (safeDays > GALILEE_END_DAY ? 1 : 0);
  const progressDay = getRewardMapProgressDay(safeDays);
  return buildRewardMapCycle(cycleIndex, progressDay, true);
}

export function getVisibleRewardMapCycles(days: number): RewardMapCycle[] {
  const current = getCurrentRewardMapCycle(days);
  const cycles: RewardMapCycle[] = [];

  for (let index = 0; index <= current.cycleIndex; index += 1) {
    if (index === current.cycleIndex) {
      cycles.push(current);
    } else {
      cycles.push(buildRewardMapCycle(index, index === 3 ? GALILEE_JOURNEY_DAYS : REWARD_MAP_CYCLE_DAYS, false));
    }
  }

  return cycles;
}

function buildRewardMapCycle(cycleIndex: number, progressDay: number, isCurrent: boolean): RewardMapCycle {
  const sequenceIndex = Math.min(Math.max(0, cycleIndex), MAP_SEQUENCE.length - 1);
  const isGalilee = cycleIndex === 3;
  const cardDays = isGalilee ? GALILEE_JOURNEY_DAYS : REWARD_MAP_CYCLE_DAYS;
  const startDay = isGalilee ? GALILEE_START_DAY : (cycleIndex + (cycleIndex > 3 ? 1 : 0)) * REWARD_MAP_CYCLE_DAYS + 1;
  const endDay = startDay + cardDays - 1;
  return {
    cycleIndex,
    sequenceIndex,
    kind: MAP_SEQUENCE[sequenceIndex],
    startDay,
    endDay,
    progressDay: Math.max(0, Math.min(progressDay, cardDays)),
    isCurrent,
    isComplete: !isCurrent || progressDay >= cardDays,
  };
}

export function getRewardMapTitleKey(kind: RewardMapKind): TKey {
  if (kind === "peaceArk") return "reward_map_title_peace_ark";
  if (kind === "garden") return "home_garden_my";
  return "reward_map_title_journey";
}

export function getRewardMapKeywordKey(kind: RewardMapKind): TKey {
  if (kind === "peaceArk") return "reward_map_keyword_ark";
  if (kind === "garden") return "home_garden_keyword";
  return "reward_map_keyword_journey";
}

export function getRewardMapFallbackTitleKey(kind: RewardMapKind): TKey {
  if (kind === "peaceArk") return "reward_map_fallback_peace_ark";
  if (kind === "garden") return "reward_map_fallback_garden";
  return "reward_map_fallback_journey";
}

export function getRewardMapStartSubKey(kind: RewardMapKind): TKey {
  if (kind === "peaceArk") return "reward_map_start_peace_ark_sub";
  if (kind === "garden") return "reward_map_start_garden_sub";
  return "reward_map_start_default_sub";
}

const GARDEN_STAGE_LABEL_KEYS: readonly TKey[] = [
  "tree_stage_0", "tree_stage_1", "tree_stage_2", "tree_stage_3", "tree_stage_4",
  "tree_stage_5", "tree_stage_6", "tree_stage_7", "tree_stage_8", "tree_stage_9", "tree_stage_10",
];

const GARDEN_STAGE_DESC_KEYS: readonly TKey[] = [
  "tree_desc_0", "tree_desc_1", "tree_desc_2", "tree_desc_3", "tree_desc_4",
  "tree_desc_5", "tree_desc_6", "tree_desc_7", "tree_desc_8", "tree_desc_9", "tree_desc_10",
];

const ARK_STAGE_LABEL_KEYS: readonly TKey[] = [
  "peace_ark_stage_1", "peace_ark_stage_2", "peace_ark_stage_3", "peace_ark_stage_4", "peace_ark_stage_5",
  "peace_ark_stage_6", "peace_ark_stage_7", "peace_ark_stage_8", "peace_ark_stage_9", "peace_ark_stage_10",
];

const ARK_STAGE_DESC_KEYS: readonly TKey[] = [
  "peace_ark_desc_1", "peace_ark_desc_2", "peace_ark_desc_3", "peace_ark_desc_4", "peace_ark_desc_5",
  "peace_ark_desc_6", "peace_ark_desc_7", "peace_ark_desc_8", "peace_ark_desc_9", "peace_ark_desc_10",
];

export function getGardenStageIndex(progressDay: number, isComplete = false): number {
  if (isComplete) return 10;
  if (progressDay <= 0) return 0;
  return Math.min(Math.ceil(progressDay / 10), 10);
}

export function getGardenImageIndex(progressDay: number, isComplete = false): number {
  const stageIndex = getGardenStageIndex(progressDay, isComplete);
  return stageIndex + 1;
}

export function getArkStageNumber(progressDay: number, isComplete = false): number {
  if (isComplete) return 10;
  if (progressDay <= 0) return 1;
  return Math.min(Math.ceil(progressDay / 10), 10);
}

export function getRewardMapStage(cycle: RewardMapCycle): RewardMapStageInfo {
  if (cycle.kind === "galilee") {
    const stage = getGalileeStageForCycle(cycle);
    return {
      stageNumber: stage.index + 1,
      labelKey: "reward_map_future_stage",
      descKey: "reward_map_future_desc",
      action: "galilee",
    };
  }

  if (cycle.kind === "nehemiahWall") {
    const stage = getNehemiahWallStage(cycle.isComplete ? 100 : cycle.progressDay);
    return {
      stageNumber: stage.stageNumber,
      labelKey: "reward_map_future_stage",
      descKey: "reward_map_future_desc",
      action: "nehemiah",
    };
  }

  if (cycle.kind === "peaceArk") {
    const stageNumber = getArkStageNumber(cycle.progressDay, cycle.isComplete);
    return {
      stageNumber,
      labelKey: ARK_STAGE_LABEL_KEYS[stageNumber - 1],
      descKey: ARK_STAGE_DESC_KEYS[stageNumber - 1],
      action: getArkActionForStage(stageNumber),
    };
  }

  if (cycle.kind === "garden") {
    const stageIndex = getGardenStageIndex(cycle.progressDay, cycle.isComplete);
    return {
      stageNumber: stageIndex,
      labelKey: GARDEN_STAGE_LABEL_KEYS[stageIndex],
      descKey: GARDEN_STAGE_DESC_KEYS[stageIndex],
      action: "gardenWater",
    };
  }

  const stageIndex = getGardenStageIndex(cycle.progressDay, cycle.isComplete);
  return {
    stageNumber: stageIndex,
    labelKey: "reward_map_future_stage",
    descKey: "reward_map_future_desc",
    action: "none",
  };
}

export function getRewardMapProgressInTen(cycle: RewardMapCycle): number {
  if (cycle.kind === "galilee") {
    return getGalileeProgress(cycle.isComplete ? GALILEE_END_DAY : GALILEE_START_DAY - 1 + cycle.progressDay).current;
  }
  if (cycle.kind === "nehemiahWall") {
    return getNehemiahStageProgress(cycle.isComplete ? 100 : cycle.progressDay).current;
  }
  if (cycle.isComplete) return 10;
  const dayInStage = cycle.progressDay % 10;
  if (dayInStage === 0 && cycle.progressDay > 0) return 10;
  return dayInStage;
}

export function getRewardMapProgressPercent(cycle: RewardMapCycle): number {
  if (cycle.kind === "galilee") {
    return getGalileeProgress(cycle.isComplete ? GALILEE_END_DAY : GALILEE_START_DAY - 1 + cycle.progressDay).percent;
  }
  if (cycle.kind === "nehemiahWall") {
    return getNehemiahStageProgress(cycle.isComplete ? 100 : cycle.progressDay).percent;
  }
  if (cycle.isComplete) return 100;
  return (getRewardMapProgressInTen(cycle) / 10) * 100;
}

const GARDEN_BACKGROUND_ASSET_VERSION = "20261206_v1";
const ARK_BACKGROUND_ASSET_VERSION = "20261208_v2";

export function getGardenBackground(stageNumber: number, isNight: boolean, avatarType?: RootsAvatarType): string {
  const src = stageNumber === 0 && avatarType
    ? `/images/reward-maps/garden/avatar-variants/${avatarType}/day0_${isNight ? "evening" : "morning"}.webp`
    : `/${isNight ? "dark" : "tree"}${stageNumber + 1}.webp`;
  return `${src}?v=${GARDEN_BACKGROUND_ASSET_VERSION}`;
}

export function getArkBackground(stageNumber: number, isNight: boolean): string {
  const padded = String(stageNumber).padStart(2, "0");
  const time = isNight ? "evening" : "morning";
  return `/images/reward-maps/peace-ark/backgrounds/ark_stage${padded}_${time}.webp?v=${ARK_BACKGROUND_ASSET_VERSION}`;
}

export function getRewardMapBackground(cycle: RewardMapCycle, isNight: boolean, avatarType?: RootsAvatarType): string {
  if (cycle.kind === "galilee") {
    return getGalileeBackground(cycle.isComplete ? GALILEE_END_DAY : GALILEE_START_DAY - 1 + cycle.progressDay, isNight);
  }
  if (cycle.kind === "nehemiahWall") {
    return getNehemiahWallBackground(cycle.isComplete ? 100 : cycle.progressDay, isNight);
  }

  if (cycle.kind === "peaceArk") {
    return getArkBackground(getArkStageNumber(cycle.progressDay, cycle.isComplete), isNight);
  }

  return getGardenBackground(getGardenStageIndex(cycle.progressDay, cycle.isComplete), isNight, avatarType);
}

export function getArkActionForStage(stageNumber: number): RewardMapActionKind {
  if (stageNumber === 1) return "arkCarryWood";
  if (stageNumber <= 8) return "arkHammer";
  if (stageNumber === 9) return "arkWaveBird";
  return "arkPray";
}
