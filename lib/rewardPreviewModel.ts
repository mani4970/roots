/** Local QA aliases for the same visual model used by the app. */
import {
  REWARD_VISUAL_STAGES as PREVIEW_STAGES,
  getRewardVisualBackground as getPreviewBackground,
  getRewardMapMotion as getPreviewMotion,
  NEW_ACTIONS,
  getNewSheet,
} from "./rewardMapVisuals";

export {
  REWARD_VISUAL_STAGES as PREVIEW_STAGES,
  normalizeRewardVisualDay as normalizePreviewDay,
  getRewardVisualStage as getPreviewStage,
  getRewardVisualBackground as getPreviewBackground,
  getRewardMapMotion as getPreviewMotion,
  MAP_TITLES, ACTION_TITLES, NEW_ACTIONS,
  getNewSheet, getActionSheet, getSheetDuration, getSheetFrame, getMotionPosition,
} from "./rewardMapVisuals";
export type {
  RewardVisualMap as PreviewMap,
  RewardVisualMode as PreviewMode,
  RewardVisualStage as PreviewStage,
  RewardSpriteSheet as PreviewSheet,
  RewardMotionSegment as PreviewSegment,
  RewardMapMotion as PreviewMotion,
  NewAction,
} from "./rewardMapVisuals";

export const PREVIEW_FRUIT_BADGES=[{name:"사랑",image:"/badge_love.webp"},{name:"화평",image:"/badge_peace.webp"},{name:"희락",image:"/badge_joy.webp"},{name:"양선",image:"/badge_goodness.webp"},{name:"자비",image:"/badge_kindness.webp"}];

export const ITEM_NAMES:Record<string,string>={jjaekjjaek:"짹짹이",hindungi:"흰둥이",choko:"쪼코",kkumdeuli:"꿈틀이",bamtoli:"밤톨이",mongsili:"몽실이",nabi:"나비",kkangchongi:"깡총이",salgeumi:"슬그미",ark_supplies:"나무통과 곡식",ark_workbench:"작업 책상",ark_lantern:"조명"};
export function getPreviewAssetList() {
  const assets=new Map<string,{src:string;width?:number;height?:number}>();
  for(const s of PREVIEW_STAGES) for(const night of [false,true])for(const avatar of ["rootsman","rootswoman"] as const){
    const src=getPreviewBackground(s,night,avatar);assets.set(src,{src});
    for(const mode of ["sequence","walk"] as const)for(const seg of getPreviewMotion(s,avatar,mode).segments)assets.set(seg.sprite.src,{src:seg.sprite.src,width:seg.sprite.sheetWidth,height:seg.sprite.sheetHeight});
  }
  for(const avatar of ["rootsman","rootswoman"] as const)for(const a of NEW_ACTIONS){const s=getNewSheet(avatar,a);assets.set(s.src,{src:s.src,width:s.sheetWidth,height:s.sheetHeight});}
  for(const src of ["/rootsman.webp","/rootswoman.webp",...PREVIEW_FRUIT_BADGES.map(b=>b.image)])assets.set(src,{src});
  return [...assets.values()];
}
