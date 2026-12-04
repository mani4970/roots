import type { RootsAvatarType } from "./avatar";
import { NEHEMIAH_WALL_STAGES } from "./nehemiahWall";
import { GALILEE_STAGES } from "./galileeJourney";
import legacyData from "./rewardPreviewLegacySprites.json";
import boundsData from "./rewardPreviewSpriteBounds.json";
import { t, type TKey } from "./i18n";

/** Shared visual presentation only. No progress, wallet, receipt or profile writes. */
export type RewardVisualMap = "garden" | "peaceArk" | "nehemiahWall" | "galilee";
export type RewardVisualMode = "sequence" | "action" | "walk";
export type NewAction = "walk" | "water" | "smallWave" | "largeWave" | "clap" | "awe" | "serve" | "confess";
export type RewardVisualStage = {
  id: string; map: RewardVisualMap; start: number; end: number;
  number: string; title: string; actions: string[]; inferred?: boolean;
};
export type RewardSpriteSheet = {
  src: string; frames: number; sheetWidth: number; sheetHeight: number;
  renderWidth: number; intervalMs: number; frameWidthPx?: number;
  frameDurations?: number[]; anchorX?: number; anchorY?: number;
};
export type RewardMotionSegment = {
  label: string; sprite: RewardSpriteSheet; duration: number;
  from: number; to: number; flip?: boolean; once?: boolean;
};
export type RewardMapMotion = { segments: RewardMotionSegment[]; bottom: string; duration: number };

export const MAP_TITLES: Record<RewardVisualMap, string> = {
  garden: "말씀의 정원", peaceArk: "화평의 방주", nehemiahWall: "느헤미야 성벽", galilee: "예수님과 함께하는 여정",
};
export const ACTION_TITLES: Record<string, string> = {
  walk: "걷기", water: "물주기", smallWave: "작은 손 인사", largeWave: "큰 팔 인사",
  clap: "박수", awe: "경외·올려다봄", serve: "섬김·받아 건네기", confess: "한 손 가슴 고백",
  kneel: "무릎 기도", listen: "경청·끄덕임", carryWood: "나무 운반", hammer: "망치질",
  pray: "무릎 기도", sealedLetter: "왕의 명령 편지", walkThrough: "걸어서 이동",
  lanternWalkThrough: "등불 들고 이동", carryStone: "돌 운반·놓기", wave: "큰 팔 인사",
  listenNod: "경청·끄덕임", tambourine: "탬버린 찬양", tambourineLong: "성벽 봉헌 찬양",
};
export const NEW_ACTIONS: NewAction[] = ["walk", "water", "smallWave", "largeWave", "clap", "awe", "serve", "confess"];
const NEW_FILES: Record<NewAction, string> = {
  walk: "walk", water: "water", smallWave: "wave_bird", largeWave: "wave", clap: "clap", awe: "awe", serve: "serve", confess: "confess",
};
const DURATIONS: Partial<Record<NewAction, number[]>> = {
  clap: [160, 100, 120, 90, 110, 160], awe: [200, 160, 220, 900, 220, 240],
  serve: [180, 200, 300, 240, 650, 240], confess: [180, 220, 300, 900, 300, 220],
};
const gardenTitles = Array.from({length:11},(_,i)=>t(`tree_stage_${i}` as TKey,"ko"));
const arkTitles = Array.from({length:10},(_,i)=>t(`peace_ark_stage_${i+1}` as TKey,"ko"));

export const REWARD_VISUAL_STAGES: RewardVisualStage[] = [
  ...gardenTitles.map((title, i) => ({ id: `garden-${i}`, map: "garden" as const, start: i ? (i-1)*10+1 : 0, end: i*10, number: String(i), title, actions: ["water"] })),
  ...arkTitles.map((title, i) => ({ id: `ark-${i+1}`, map: "peaceArk" as const, start: 101+i*10, end: 110+i*10, number: String(i+1), title, actions: [i===0?"carryWood":i<8?"hammer":i===8?"smallWave":"kneel"] })),
  ...NEHEMIAH_WALL_STAGES.map(s => ({ id: `nehemiah-${s.stageNumber}`, map: "nehemiahWall" as const, start: 200+s.startDay, end: 200+s.endDay, number: String(s.stageNumber), title: s.label, actions: [s.action] })),
  ...GALILEE_STAGES.map(({start,end,number,title,actions}) => ({ id: `galilee-${number}`, map: "galilee" as const, start,end,number,title,actions:[...actions], inferred: start>=401&&start<=417 })),
];

export function normalizeRewardVisualDay(value: number) { return Number.isFinite(value) ? Math.min(500,Math.max(0,Math.floor(value))) : 0; }
export function getRewardVisualStage(day: number) { const d=normalizeRewardVisualDay(day); return REWARD_VISUAL_STAGES.find(s=>d>=s.start&&d<=s.end)!; }
export function getRewardVisualBackground(stage: RewardVisualStage, night: boolean, avatar: RootsAvatarType) {
  const time=night?"evening":"morning";
  if(stage.map==="garden") return stage.number==="0" ? `/images/reward-maps/garden/avatar-variants/${avatar}/day0_${time}.webp` : `/${night?"dark":"tree"}${Number(stage.number)+1}.webp`;
  if(stage.map==="peaceArk") return `/images/reward-maps/peace-ark/backgrounds/ark_stage${stage.number.padStart(2,"0")}_${time}.webp`;
  if(stage.map==="nehemiahWall") return `/images/reward-maps/nehemiah-wall/backgrounds/nehemiah_stage${stage.number.padStart(2,"0")}_${time}.webp`;
  return `/images/reward-maps/galilee/backgrounds/galilee_stage${stage.number}_${time}.webp`;
}

const bounds=boundsData as Record<string,{width:number;height:number;frames:number;boxes:(number[]|null)[]}>;
const legacy=legacyData as unknown as {ark: Record<RootsAvatarType,Record<string,RewardSpriteSheet>>; nehemiah: Record<RootsAvatarType,Record<string,RewardSpriteSheet>>};

export function getNewSheet(avatar: RootsAvatarType, action: NewAction, visibleHeight=54): RewardSpriteSheet {
  const src=`/images/reward-maps/shared/sprites/${avatar}_${NEW_FILES[action]}_sheet.webp`;
  if(action==="walk"){
    // Keep the approved v3 artwork at its native resolution. One uniform scale
    // preserves its compact proportions; all six frames share the same anchor.
    const info=bounds[src];
    const boxes=info.boxes.filter((box):box is number[]=>box!==null);
    const bodyHeight=Math.max(...boxes.map(box=>box[3]-box[1]));
    const feet=boxes.map(box=>box[3]).sort((a,b)=>a-b);
    const frameWidth=info.width/info.frames;
    return {src,frames:info.frames,sheetWidth:info.width,sheetHeight:info.height,
      renderWidth:frameWidth*(visibleHeight/bodyHeight),intervalMs:135,
      anchorX:frameWidth/2,anchorY:feet[Math.floor(feet.length/2)]};
  }
  // The other new actions retain their original six 192x192 cells.
  return { src, frames:6, sheetWidth:1152,sheetHeight:192,
    renderWidth:192*(visibleHeight/150), intervalMs:280,
    frameDurations:DURATIONS[action], anchorX:96,anchorY:176 };
}
function getLegacySheet(avatar: RootsAvatarType, group:"ark"|"nehemiah", action:string): RewardSpriteSheet {
  const original=legacy[group][avatar][action];
  if(!original) throw new Error(`Unknown sprite ${group}/${avatar}/${action}`);
  const sprite={...original};
  const info=bounds[sprite.src];
  if(!info) throw new Error(`Missing sprite metrics: ${sprite.src}`);
  if(info.width!==sprite.sheetWidth||info.height!==sprite.sheetHeight||info.frames!==sprite.frames) throw new Error(`Sprite dimensions differ: ${sprite.src}`);
  const feet=info.boxes.flatMap(box=>box?[box[3]]:[]).sort((a,b)=>a-b);
  return {...sprite,anchorX:(sprite.frameWidthPx??sprite.sheetWidth/sprite.frames)/2,anchorY:feet[Math.floor(feet.length/2)]??sprite.sheetHeight};
}
export function getActionSheet(avatar:RootsAvatarType,action:string,visibleHeight=54): RewardSpriteSheet {
  if(NEW_ACTIONS.includes(action as NewAction)) return getNewSheet(avatar,action as NewAction,visibleHeight);
  if(action==="kneel"||action==="pray") return getLegacySheet(avatar,"ark","pray");
  if(action==="listen"||action==="listenNod") return getLegacySheet(avatar,"nehemiah","listenNod");
  if(action==="wave") return getNewSheet(avatar,"largeWave",visibleHeight);
  if(action==="sealedLetter") return getLegacySheet(avatar,"nehemiah","letter");
  if(action==="lanternWalkThrough") return getLegacySheet(avatar,"nehemiah","lanternWalk");
  if(action==="carryWood"||action==="hammer") return getLegacySheet(avatar,"ark",action);
  if(action==="carryStone") return getLegacySheet(avatar,"nehemiah","carryStone");
  if(action==="placeStone") return getLegacySheet(avatar,"nehemiah","placeStone");
  if(action==="tambourine"||action==="tambourineLong") return getLegacySheet(avatar,"nehemiah","tambourine");
  return getNewSheet(avatar,"walk",visibleHeight);
}
export function getSheetDuration(s:RewardSpriteSheet) {return s.frameDurations?.reduce((a,b)=>a+b,0)??s.frames*s.intervalMs;}
export function getSheetFrame(s:RewardSpriteSheet,time:number,once=false) {
  const duration=getSheetDuration(s);
  if(once&&time>=duration) return s.frames-1;
  let t=((time%duration)+duration)%duration;
  for(let i=0;i<s.frames;i++){const ms=s.frameDurations?.[i]??s.intervalMs;if(t<ms)return i;t-=ms;}
  return s.frames-1;
}

export function getRewardMapMotion(stage:RewardVisualStage,avatar:RootsAvatarType,mode:RewardVisualMode,override="auto"):RewardMapMotion {
  const height=stage.map==="garden"?76:stage.map==="peaceArk"&&Number(stage.number)>=9?45:54;
  // Legacy actions use their own display sizes. Match the walking character to
  // that action, including manual overrides and the short carry-wood stop.
  // Kneeling keeps the standing hammer scale rather than shrinking to its pose.
  const contextAction=override==="auto"||override==="walk"?stage.actions[0]:override;
  const reference=getActionSheet(avatar,contextAction==="kneel"||contextAction==="pray"?"hammer":contextAction,height);
  const referenceBounds=bounds[reference.src];
  const referenceFrame=reference.frameWidthPx??reference.sheetWidth/reference.frames;
  const walkHeight=reference.src.includes("/shared/")||!referenceBounds?height:
    Math.max(...referenceBounds.boxes.flatMap(box=>box?[box[3]-box[1]]:[]))*reference.renderWidth/referenceFrame;
  const walk=getNewSheet(avatar,"walk",walkHeight);
  const slow=stage.map==="galilee"&&stage.number==="24";
  if(slow) walk.intervalMs=190;
  let bottom=stage.map==="garden"?(avatar==="rootswoman"?"23px":"17px"):stage.map==="galilee"?"7%":"calc(7% + 11px)";
  let point=stage.map==="garden"?62:57;
  let enterFrom=stage.map==="galilee"||stage.map==="garden"?112:104;
  let exitTo=stage.map==="galilee"||stage.map==="garden"?116:104;
  let enterMs=stage.map==="garden"?1980:stage.map==="peaceArk"?4400:4300;
  let exitMs=stage.map==="garden"?2160:stage.map==="nehemiahWall"?5400:4000;
  if(stage.map==="peaceArk"&&stage.number==="9"){bottom="calc(39% + 10px)";point=66;}
  if(stage.map==="peaceArk"&&stage.number==="10"){bottom="calc(10% + 10px)";point=57;}
  if(stage.map==="peaceArk"&&stage.number==="1"){point=58;enterMs=4600;exitMs=4200;}
  if(stage.map==="peaceArk"&&stage.number==="9"){enterFrom=76;exitTo=76;enterMs=2600;exitMs=2300;}
  if(stage.map==="peaceArk"&&stage.number==="10"){enterFrom=72;exitTo=72;enterMs=2700;exitMs=2400;}
  let actions=override==="auto"?stage.actions:[override];
  const segments:RewardMotionSegment[]=[];
  const add=(label:string,sprite:RewardSpriteSheet,duration:number,from=point,to=point,flip=false,once=false)=>segments.push({label,sprite,duration,from,to,flip,once});
  if(mode==="walk"&&stage.map==="peaceArk"&&Number(stage.number)>=9){
    add("걷기",walk,enterMs,enterFrom,point);
    add("걷기",walk,exitMs,point,exitTo,true);
  }
  else if(mode==="walk"||actions[0]==="walkThrough") add("걷기",walk,slow?11000:9000,112,-14);
  else if(actions[0]==="lanternWalkThrough") add("등불 들고 이동",getActionSheet(avatar,actions[0]),9000,104,-12);
  else {
    const carry=override==="auto"&&["carryWood","carryStone"].includes(actions[0]);
    if(mode==="sequence") add("등장",carry?getActionSheet(avatar,actions[0]):walk,slow?6500:enterMs,enterFrom,point);
    if(carry&&actions[0]==="carryStone") actions=["placeStone"];
    else if(carry&&actions[0]==="carryWood") actions=["walk"];
    for(const action of actions){
      const sprite=action==="walk"?walk:getActionSheet(avatar,action,height);
      // Garden watering gets two full cycles so its stream is visible. Other
      // actions, frame cadence, walking stops and entry/exit timing stay unchanged.
      const loops=action==="walk"?(stage.map==="peaceArk"&&Number(stage.number)>=9?5:2):stage.map==="garden"&&action==="water"?2:1;
      const once=action==="sealedLetter"||action==="placeStone";
      const ms=carry&&action==="walk"?520:getSheetDuration(sprite)*loops+(once?250:0);
      add(ACTION_TITLES[action]??"돌 내려놓기",sprite,ms,point,point,false,once);
    }
    if(mode==="sequence") add("퇴장",walk,slow?6000:exitMs,point,exitTo,true);
  }
  return {segments,bottom,duration:segments.reduce((n,s)=>n+s.duration,0)};
}
export function getMotionPosition(motion:RewardMapMotion,time:number,repeat:boolean) {
  const cycle=motion.duration+900;
  if(!repeat&&time>=motion.duration) return null;
  let elapsed=repeat?time%cycle:time;
  if(elapsed>=motion.duration)return null;
  for(let index=0;index<motion.segments.length;index++){
    const segment=motion.segments[index];
    if(elapsed<segment.duration){const progress=Math.min(1,Math.max(0,elapsed/segment.duration));return {index,segment,elapsed,x:segment.from+(segment.to-segment.from)*progress,frame:getSheetFrame(segment.sprite,elapsed,segment.once)};}
    elapsed-=segment.duration;
  }
  return null;
}

