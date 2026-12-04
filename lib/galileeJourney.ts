export const GALILEE_START_DAY = 301;
export const GALILEE_END_DAY = 500;
export const GALILEE_JOURNEY_DAYS = GALILEE_END_DAY - GALILEE_START_DAY + 1;

export type GalileeAction = "smallWave" | "kneel" | "clap" | "serve" | "listen" | "confess" | "largeWave" | "awe";

export type GalileeStage = {
  readonly index: number;
  readonly start: number;
  readonly end: number;
  readonly number: string;
  readonly title: string;
  readonly actions: readonly GalileeAction[];
};

const STAGE_ROWS: readonly [number, number, string, string, readonly GalileeAction[]][] = [
  [301,307,"01","첫 제자들을 부르심",["smallWave"]],
  [308,314,"02","한적한 곳에서 기도하심",["kneel"]],
  [315,321,"03","나병 환자를 고치심",["clap"]],
  [322,324,"04","중풍병자를 고치심 · 치유 전",["kneel"]],
  [325,328,"04b","중풍병자를 고치심 · 일어남",["clap"]],
  [329,333,"05","레위를 부르심",["smallWave"]],
  [334,338,"06","레위의 집에서 함께 식사하심",["serve"]],
  [339,343,"07","안식일에 밀 이삭을 자른 제자들과 논쟁",["listen"]],
  [344,348,"08","손 마른 사람을 고치심",["clap"]],
  [349,355,"09","팔복을 가르치심",["listen"]],
  [356,362,"10","혈루증 여인을 고치심",["confess"]],
  [363,370,"11","야이로의 딸을 살리심",["clap"]],
  [371,377,"12","고향 회당에서 말씀을 읽으심",["listen"]],
  [378,384,"13","열두 제자를 둘씩 보내심",["largeWave"]],
  [385,392,"14","오병이어",["serve"]],
  [393,400,"15","베드로의 신앙 고백",["confess"]],
  [401,408,"16","선한 사마리아인의 비유",["serve"]],
  [409,416,"17","마르다와 마리아",["listen"]],
  [417,424,"18","어린아이들을 축복하심",["smallWave"]],
  [425,432,"19","나무 위의 삭개오",["awe","smallWave"]],
  [433,440,"20","예루살렘 입성",["largeWave"]],
  [441,448,"21","마지막 만찬",["serve"]],
  [449,456,"22","겟세마네에서 기도하심",["kneel"]],
  [457,462,"23","빌라도 앞에서 재판받으심",["kneel"]],
  [463,469,"24","십자가를 지고 골고다로 가심",["kneel"]],
  [470,477,"25","골고다의 십자가",["kneel"]],
  [478,484,"26","빈 무덤과 부활의 소식",["awe"]],
  [485,492,"27","도마에게 나타나심",["clap"]],
  [493,499,"28","베드로의 사랑 고백",["confess"]],
  [500,500,"29","예수님의 승천",["awe"]],
];

/** Shared by the production journey and its visual preview, including scene 04b. */
export const GALILEE_STAGES: readonly GalileeStage[] = STAGE_ROWS.map(([start,end,number,title,actions],index) => ({
  index,start,end,number,title,actions,
}));

export const GALILEE_JOURNEY_STAGES = GALILEE_STAGES;

export function normalizeGalileeDay(totalDay: number) {
  const day = Number.isFinite(totalDay) ? Math.floor(totalDay) : GALILEE_START_DAY;
  return Math.max(GALILEE_START_DAY, Math.min(GALILEE_END_DAY, day));
}

export function getGalileeStage(totalDay: number): GalileeStage {
  const day = normalizeGalileeDay(totalDay);
  return GALILEE_STAGES.find(stage => day >= stage.start && day <= stage.end) ?? GALILEE_STAGES[0];
}

/** Structural input avoids a circular dependency on the visual cycle model. */
export function getGalileeStageForCycle(cycle: { progressDay: number; isComplete?: boolean }): GalileeStage {
  return getGalileeStage(cycle.isComplete ? GALILEE_END_DAY : GALILEE_START_DAY - 1 + cycle.progressDay);
}

export function getGalileeProgress(totalDay: number) {
  const day = normalizeGalileeDay(totalDay);
  const stage = getGalileeStage(day);
  const current = day - stage.start + 1;
  const total = stage.end - stage.start + 1;
  return {current,total,percent:(current / total) * 100};
}

export function getGalileeBackground(totalDay: number, isNight: boolean) {
  const stage = getGalileeStage(totalDay);
  return `/images/reward-maps/galilee/backgrounds/galilee_stage${stage.number}_${isNight ? "evening" : "morning"}.webp`;
}
