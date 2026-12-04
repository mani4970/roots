"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Play, Pause, RotateCcw, Sprout, Sun, Moon, Check, Maximize2, Layers, ScanLine } from "lucide-react";
import RewardMapDayBadge from "@/components/RewardMapDayBadge";
import HeartShopMapFriends from "@/components/HeartShopMapFriends";
import HeartShopFriendSprite from "@/components/HeartShopFriendSprite";
import PeaceArkStaticItems from "@/components/PeaceArkStaticItems";
import { HEART_SHOP_MAP_CATALOG } from "@/lib/heartShopCatalog";
import { HEART_SHOP_MAP_ITEM_IDS, type HeartShopMapItemId } from "@/lib/heartShopItems";
import type { RootsAvatarType } from "@/lib/avatar";
import {
  PREVIEW_STAGES, MAP_TITLES, ACTION_TITLES, ITEM_NAMES, NEW_ACTIONS, PREVIEW_FRUIT_BADGES,
  getPreviewStage,getPreviewBackground,getPreviewMotion,getPreviewAssetList,normalizePreviewDay,
  type PreviewStage,type PreviewMode,type PreviewMap,
} from "@/lib/rewardPreviewModel";
import PreviewActor,{SpriteStill} from "./PreviewActor";
import { RewardMapView } from "@/components/TreeGrowth";
import { GardenUpdatePopupView } from "@/components/GardenUpdatePopup";
import { RewardMapNoticePopupView } from "@/components/RewardMapNoticePopup";
import { getCurrentRewardMapCycle } from "@/lib/rewardMaps";

const MAPS:PreviewMap[]=["garden","peaceArk","nehemiahWall","galilee"];
const BOUNDARIES=[0,1,100,101,200,201,300,301,400,401,500];
const DEFAULT_ITEMS=[...HEART_SHOP_MAP_ITEM_IDS];
type AuditResult={done:number;total:number;failures:string[];running:boolean};
type Modal="stage"|"badge"|"journey"|null;

function MapScene({stage,day,night,avatar,items,playing,speed,repeat,runToken,mode,override,fixedFrame,guides,width,onStatus,showAction}:{
  stage:PreviewStage;day:number;night:boolean;avatar:RootsAvatarType;items:HeartShopMapItemId[];
  playing:boolean;speed:number;repeat:boolean;runToken:number;mode:PreviewMode;override:string;fixedFrame:number|null;guides:boolean;width:number;onStatus?:(value:string)=>void;showAction:boolean;
}){
  const host=useRef<HTMLDivElement>(null);const [size,setSize]=useState(398);const [imageError,setImageError]=useState(false);
  const motion=useMemo(()=>getPreviewMotion(stage,avatar,mode,override),[stage,avatar,mode,override]);
  const src=getPreviewBackground(stage,night,avatar);
  useEffect(()=>{setImageError(false);},[src]);
  useEffect(()=>{
    const node=host.current;if(!node)return;
    const measure=()=>setSize(node.getBoundingClientRect().width);
    measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
  },[]);
  // The entire scene, including companions and the actor, shares one 398px coordinate system.
  const mapKind=stage.map;
  return <section className="rp-map-card" data-map-kind={stage.map} data-avatar={avatar}>
    <div className="rp-map-caption"><span><img src={`/${avatar}.webp`} alt=""/>{avatar==="rootswoman"?"루츠우먼":"루츠맨"}</span><small>{night?"저녁":"아침"} · {day}일</small></div>
    <div className="rp-map-scroll"><div className="rp-viewport" ref={host} style={{width:width===0?"100%":width,maxWidth:"none"}}>
      <div className="rp-scene" data-preview-scene="" style={{transform:`scale(${size/398})`}}>
        <img className="rp-background" src={src} alt={stage.title} onError={()=>setImageError(true)} draggable={false}/>
        {stage.map==="peaceArk"&&<PeaceArkStaticItems stageNumber={Number(stage.number)} enabledItemIds={items}/>}
        <HeartShopMapFriends itemIds={items} mapKind={mapKind} stageNumber={Number.parseInt(stage.number,10)} animate={playing}/>
        {showAction&&<PreviewActor motion={motion} playing={playing} speed={speed} repeat={repeat} runToken={runToken} fixedFrame={fixedFrame} onStatus={onStatus}/>}
        {guides&&<div className="rp-guides" aria-hidden="true"><div className="rp-guide-vertical"/><div className="rp-guide-ground" style={{bottom:motion.bottom}}/><span>캐릭터 발 기준선</span></div>}
        {imageError&&<div className="rp-error" role="alert">배경 이미지를 불러오지 못했어요.<br/>{src}</div>}
      </div>
    </div></div>
    <div className="rp-map-footer"><span>{stage.start}–{stage.end}일 · {Math.round(size)}px</span><span>{stage.actions.map(a=>ACTION_TITLES[a]??a).join(" · ")}</span></div>
  </section>;
}

export default function RewardPreview(){
  const [day,setDay]=useState(0);const [night,setNight]=useState(false);const [avatar,setAvatar]=useState<RootsAvatarType>("rootsman");
  const [compare,setCompare]=useState(false);const [items,setItems]=useState<HeartShopMapItemId[]>(DEFAULT_ITEMS);
  const [playing,setPlaying]=useState(true);const [repeat,setRepeat]=useState(true);const [speed,setSpeed]=useState(1);
  const [mode,setMode]=useState<PreviewMode>("sequence");const [override,setOverride]=useState("auto");
  const [runToken,setRunToken]=useState(0);const [fixedFrame,setFixedFrame]=useState<number|null>(null);
  const [dayZeroAction,setDayZeroAction]=useState(false);
  const [guides,setGuides]=useState(false);const [width,setWidth]=useState(0);const [status,setStatus]=useState("이미지 준비 중");
  const [tab,setTab]=useState<"map"|"gallery"|"app">("map");const [modal,setModal]=useState<Modal>(null);
  const [audit,setAudit]=useState<AuditResult>({done:0,total:0,failures:[],running:false});
  const alive=useRef(true);const hydrated=useRef(false);const auditAbort=useRef<AbortController|null>(null);
  const stage=getPreviewStage(day);const index=PREVIEW_STAGES.indexOf(stage);
  const stageTotal=day===0?10:stage.end-stage.start+1;
  const stageCurrent=day===0?0:day-stage.start+1;
  const onStatus=useCallback((value:string)=>setStatus(value),[]);
  useEffect(()=>{
    alive.current=true;
    const p=new URLSearchParams(location.search);const d=p.get("day");
    if(d!==null)setDay(normalizePreviewDay(Number(d)));
    if(p.get("time")==="evening")setNight(true);
    if(p.get("avatar")==="rootswoman")setAvatar("rootswoman");
    hydrated.current=true;return()=>{alive.current=false;auditAbort.current?.abort();};
  },[]);
  useEffect(()=>{
    if(!hydrated.current)return;const u=new URL(location.href);
    u.searchParams.set("day",String(day));u.searchParams.set("time",night?"evening":"morning");u.searchParams.set("avatar",avatar);
    history.replaceState(null,"",u);
  },[day,night,avatar]);
  useEffect(()=>{setFixedFrame(null);setRunToken(n=>n+1);setDayZeroAction(false);},[day,avatar,night,mode,override]);
  useEffect(()=>{
    if(!modal)return;const previous=document.activeElement as HTMLElement|null;
    const handler=(event:KeyboardEvent)=>{if(event.key==="Escape")setModal(null);};
    document.addEventListener("keydown",handler);
    requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>(".rp-production-popup button")?.focus());
    return()=>{document.removeEventListener("keydown",handler);previous?.focus();};
  },[modal]);

  const activeMotion=useMemo(()=>getPreviewMotion(stage,avatar,mode,override),[stage,avatar,mode,override]);
  const actionSegment=activeMotion.segments.find(s=>!["등장","퇴장"].includes(s.label))??activeMotion.segments[0];
  const currentSheet=actionSegment.sprite;
  const availableItems=HEART_SHOP_MAP_CATALOG.filter(i=>i.mapKinds.includes(stage.map));
  const flood=stage.map==="peaceArk"&&stage.number==="9";
  const visibleCount=flood?0:availableItems.filter(i=>items.includes(i.id)).length;

  function chooseDay(value:number){setDay(normalizePreviewDay(value));}
  function replay(){setFixedFrame(null);setPlaying(true);setDayZeroAction(true);setRunToken(n=>n+1);}
  function stepFrame(delta:number){setPlaying(false);setDayZeroAction(true);setFixedFrame(n=>((n??0)+delta+currentSheet.frames)%currentSheet.frames);}
  function toggleItem(id:HeartShopMapItemId){setItems(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);}
  function rewardPopup(kind:"stage"|"badge"|"journey"){setModal(kind);}
  async function auditAssets(){
    if(audit.running)return;const abort=new AbortController();auditAbort.current?.abort();auditAbort.current=abort;
    const sources=new Map(getPreviewAssetList().map(a=>[a.src,a]));
    for(const i of HEART_SHOP_MAP_CATALOG)sources.set(i.sourceSpriteSheetPath,{src:i.sourceSpriteSheetPath,width:i.sheetWidth,height:i.sheetHeight});
    const list=[...sources.values()];let cursor=0;let done=0;const failures:string[]=[];
    setAudit({done:0,total:list.length,failures:[],running:true});
    const check=(asset:typeof list[number])=>new Promise<void>(resolve=>{
      const image=new Image();let settled=false;
      const finish=(error?:string)=>{if(settled)return;settled=true;clearTimeout(timer);image.onload=null;image.onerror=null;abort.signal.removeEventListener("abort",onAbort);if(error)failures.push(error);resolve();};
      const onAbort=()=>{image.src="";finish();};
      const timer=setTimeout(()=>finish(`${asset.src} · 불러오기 시간 초과`),12000);
      image.onload=()=>{
        if(!image.naturalWidth||!image.naturalHeight)finish(`${asset.src} · 이미지 손상`);
        else if(asset.width&&asset.height&&(image.naturalWidth!==asset.width||image.naturalHeight!==asset.height))finish(`${asset.src} · 규격 불일치 (${image.naturalWidth}×${image.naturalHeight})`);
        else finish();
      };
      image.onerror=()=>finish(`${asset.src} · 파일 없음 또는 불러오기 실패`);
      abort.signal.addEventListener("abort",onAbort,{once:true});if(abort.signal.aborted){onAbort();return;}image.src=asset.src;
    });
    await Promise.all(Array.from({length:6},async()=>{
      while(cursor<list.length&&!abort.signal.aborted){const asset=list[cursor++];await check(asset);done++;if(alive.current&&!abort.signal.aborted)setAudit({done,total:list.length,failures:[...failures],running:done<list.length});}
    }));
    if(alive.current&&!abort.signal.aborted)setAudit({done,total:list.length,failures:[...failures],running:false});
  }

  const showAction=day>0||override!=="auto"||dayZeroAction;
  const sceneProps={stage,day,night,items,playing,speed,repeat,runToken,mode,override,fixedFrame,guides,width,showAction};
  return <div className="rp-app">
    <header className="rp-header"><a className="rp-brand" href="/"><Sprout size={24}/><span>Christian Roots<small>말씀과 함께 자라는 여정</small></span></a><span className="rp-local"><span/>로컬 미리보기</span></header>
    <main className="rp-main">
      <div className="rp-heading"><div><p className="rp-eyebrow">ROOTS REWARD MAP</p><h1>보상 맵 미리보기</h1><p>처음 심은 씨앗부터 500일의 여정까지, 한 장면씩 확인해보세요.</p></div><div className="rp-day-total"><b>{day}</b><span>/ 500일</span></div></div>
      <div className="rp-layout">
        <aside className="rp-controls">
          <section className="rp-panel"><h2>어느 날로 가볼까요?</h2>
            <div className="rp-day-input"><button aria-label="이전 날짜" disabled={day===0} onClick={()=>chooseDay(day-1)}><ChevronLeft size={20}/></button><label><input aria-label="누적 말씀동행 일수" type="number" min="0" max="500" value={day} onChange={e=>chooseDay(Number(e.target.value))}/><span>일</span></label><button aria-label="다음 날짜" disabled={day===500} onClick={()=>chooseDay(day+1)}><ChevronRight size={20}/></button></div>
            <input className="rp-range" type="range" aria-label="0일부터 500일까지 이동" min="0" max="500" value={day} onChange={e=>chooseDay(Number(e.target.value))}/><div className="rp-range-labels"><span>0일</span><span>250일</span><span>500일</span></div>
            <label className="rp-field">장면 바로가기<select aria-label="장면 바로가기" value={stage.id} onChange={e=>chooseDay(PREVIEW_STAGES.find(s=>s.id===e.target.value)!.start)}>{MAPS.map(map=><optgroup key={map} label={MAP_TITLES[map]}>{PREVIEW_STAGES.filter(s=>s.map===map).map(s=><option key={s.id} value={s.id}>{s.start}–{s.end}일 · {s.title}</option>)}</optgroup>)}</select></label>
            <div className="rp-stage-nav"><button disabled={index===0} onClick={()=>chooseDay(PREVIEW_STAGES[index-1].start)}>이전 장면</button><button disabled={index===PREVIEW_STAGES.length-1} onClick={()=>chooseDay(PREVIEW_STAGES[index+1].start)}>다음 장면</button></div>
            <details className="rp-details"><summary>구간 경계 빠르게 확인</summary><div className="rp-chips">{BOUNDARIES.map(d=><button key={d} className={d===day?"selected":""} onClick={()=>chooseDay(d)}>{d}일</button>)}</div></details>
          </section>
          <section className="rp-panel"><h2>장면 설정</h2><label className="rp-label">시간</label><div className="rp-segment"><button aria-pressed={!night} className={!night?"selected":""} onClick={()=>setNight(false)}><Sun size={16}/>아침</button><button aria-pressed={night} className={night?"selected":""} onClick={()=>setNight(true)}><Moon size={16}/>저녁</button></div><label className="rp-label">함께할 캐릭터</label><div className="rp-segment">{(["rootsman","rootswoman"] as const).map(a=><button key={a} aria-pressed={a===avatar} className={a===avatar?"selected":""} onClick={()=>setAvatar(a)}><img src={`/${a}.webp`} alt=""/>{a==="rootsman"?"루츠맨":"루츠우먼"}</button>)}</div><label className="rp-check"><input type="checkbox" checked={compare} onChange={e=>setCompare(e.target.checked)}/>두 캐릭터 나란히 비교</label><label className="rp-field">화면 크기<select aria-label="미리보기 화면 크기" value={width} onChange={e=>setWidth(Number(e.target.value))}><option value="0">화면에 맞춤</option><option value="398">휴대폰 · 398px</option><option value="796">2배 확대 · 796px</option><option value="1194">3배 확대 · 1194px</option></select></label><label className="rp-check"><input type="checkbox" checked={guides} onChange={e=>setGuides(e.target.checked)}/><ScanLine size={15}/>위치 기준선 표시</label></section>
          <section className="rp-panel"><div className="rp-section-head"><h2>맵 아이템</h2><span>{visibleCount}/{availableItems.length}</span></div><div className="rp-item-actions"><button onClick={()=>setItems(DEFAULT_ITEMS)}>전체 켜기</button><button onClick={()=>setItems([])}>모두 끄기</button></div><div className="rp-item-list">{HEART_SHOP_MAP_CATALOG.map(item=>{
            const available=availableItems.some(a=>a.id===item.id);
            return <label className={`rp-item ${available?"":"unavailable"}`} key={item.id}><input type="checkbox" checked={items.includes(item.id)} disabled={!available} onChange={()=>toggleItem(item.id)}/><img src={item.previewPath} alt="" loading="lazy"/><span>{ITEM_NAMES[item.id]}{!available&&<small>방주 전용</small>}</span></label>;
          })}</div>{flood&&<p className="rp-note">홍수 장면에서는 지면이 없어 아이템이 잠시 숨겨집니다. 다음 장면에서 다시 나타납니다.</p>}</section>
        </aside>
        <div className="rp-workspace">
          <section className="rp-current"><div><p>{MAP_TITLES[stage.map]}</p><h2>{stage.title}</h2><span>{stage.start}–{stage.end}일 · {stage.actions.map(a=>ACTION_TITLES[a]??a).join(" 다음 ")}</span></div><div className="rp-tabs"><button className={tab==="map"?"selected":""} onClick={()=>setTab("map")}><Maximize2 size={16}/>맵 보기</button><button className={tab==="gallery"?"selected":""} onClick={()=>setTab("gallery")}><Layers size={16}/>전체 장면</button><button className={tab==="app"?"selected":""} onClick={()=>setTab("app")}>실제 앱 화면</button></div></section>
          {tab==="map"?<>
            <div className="rp-stage-progress"><div role="progressbar" aria-label="현재 장면 진행" aria-valuemin={0} aria-valuemax={stageTotal} aria-valuenow={stageCurrent}><span style={{width:`${stageCurrent/stageTotal*100}%`}}/></div><span>{stageCurrent}/{stageTotal}<span aria-hidden="true"> · </span><RewardMapDayBadge value={day} label={`${day}일째`} /></span></div>
            <div className={`rp-maps ${compare?"compare":""}`}><MapScene {...sceneProps} avatar={compare?"rootsman":avatar} onStatus={onStatus}/>{compare&&<MapScene {...sceneProps} avatar="rootswoman"/>}</div>
            <section className="rp-playback"><div className="rp-play-buttons"><button className="rp-primary" onClick={()=>{if(fixedFrame!==null){replay();return;}setPlaying(p=>!p);}}>{playing?<Pause size={17}/>:<Play size={17}/>} {playing?"일시정지":"재생"}</button><button onClick={replay}><RotateCcw size={16}/>처음부터</button><span className="rp-status">{!showAction?"0일 · 여정 시작 전":fixedFrame!==null?`${fixedFrame+1}/${currentSheet.frames}컷 확인 중`:status}</span></div><div className="rp-play-options"><label>캐릭터 속도<select aria-label="재생 속도" value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value="0.5">0.5배</option><option value="1">1배</option><option value="2">2배</option></select></label><label className="rp-check"><input type="checkbox" checked={repeat} onChange={e=>setRepeat(e.target.checked)}/>반복</label></div></section>
            <section className="rp-panel rp-motion-panel"><div className="rp-motion-fields"><label className="rp-field">재생 범위<select aria-label="재생 범위" value={mode} onChange={e=>setMode(e.target.value as PreviewMode)}><option value="sequence">걷기 등장 · 동작 · 걷기 퇴장</option><option value="action">장면 동작만</option><option value="walk">걷기만</option></select></label><label className="rp-field">동작 선택<select aria-label="동작 선택" value={override} onChange={e=>setOverride(e.target.value)}><option value="auto">날짜에 맞는 동작</option>{NEW_ACTIONS.map(a=><option value={a} key={a}>{ACTION_TITLES[a]}</option>)}<optgroup label="기존 동작"><option value="kneel">무릎 기도</option><option value="listen">경청·끄덕임</option><option value="carryWood">나무 운반</option><option value="hammer">망치질</option><option value="sealedLetter">왕의 명령 편지</option><option value="lanternWalkThrough">등불 들고 이동</option><option value="carryStone">돌 운반</option><option value="placeStone">돌 내려놓기</option><option value="tambourine">탬버린 찬양</option></optgroup></select></label></div>
              <details className="rp-details"><summary>스프라이트를 한 컷씩 확인</summary><div className="rp-frame-nav"><button onClick={()=>stepFrame(-1)}>이전 컷</button><span>{fixedFrame===null?`${currentSheet.frames}프레임`: `${fixedFrame+1} / ${currentSheet.frames}`}</span><button onClick={()=>stepFrame(1)}>다음 컷</button><button onClick={replay}>동작으로 보기</button></div><div className="rp-frame-strip">{Array.from({length:currentSheet.frames},(_,frame)=><button key={frame} className={fixedFrame===frame?"selected":""} aria-label={`${frame+1}번째 프레임`} onClick={()=>{setPlaying(false);setDayZeroAction(true);setFixedFrame(frame);}}><SpriteStill sprite={{...currentSheet,renderWidth:92}} frame={frame}/><small>{frame+1}컷</small></button>)}</div><p className="rp-file-name">{currentSheet.src.split("/").pop()} · {currentSheet.sheetWidth}×{currentSheet.sheetHeight}px</p></details>
            </section>
            <section className="rp-panel rp-reward-panel"><div><h2>보상 안내 화면 확인</h2><p>팝업 모양을 확인하는 테스트입니다. 배지나 기록은 저장되지 않습니다.</p></div><div><button onClick={()=>rewardPopup("stage")}>단계 안내</button><button onClick={()=>rewardPopup("badge")}>100일 배지</button><button onClick={()=>rewardPopup("journey")}>여정 안내</button></div></section>
            {stage.inferred&&<p className="rp-subtle-note">401–424일은 첨부 연결표의 미리보기 배분을 사용합니다.</p>}
          </>:tab==="app"?<section className="rp-panel"><p className="rp-note">실제 앱과 같은 맵·진행바·팝업입니다. 기록과 보상은 저장하지 않습니다.</p><ProductionMapCheck day={day} avatar={avatar} night={night} items={items} width={width} runToken={runToken}/><button onClick={replay}>동작 다시 보기</button><div className="rp-item-actions"><button onClick={()=>rewardPopup("stage")}>단계 안내</button><button onClick={()=>rewardPopup("badge")}>100일 배지</button><button onClick={()=>rewardPopup("journey")}>여정 안내</button></div></section>:<section className="rp-gallery">{MAPS.map(map=><div key={map}><h3>{MAP_TITLES[map]}</h3><div className="rp-gallery-grid">{PREVIEW_STAGES.filter(s=>s.map===map).map(s=><button key={s.id} className={s.id===stage.id?"selected":""} onClick={()=>{chooseDay(s.start);setTab("map");}}><img src={getPreviewBackground(s,night,avatar)} alt="" loading="lazy"/><span>{s.title}</span><small>{s.start}–{s.end}일</small></button>)}</div></div>)}</section>}
          <section className="rp-panel rp-audit"><div><h2>이미지·시트 전체 점검</h2><p>모든 날짜의 배경과 남녀 동작 시트, 맵 아이템 파일을 확인합니다.</p></div><button disabled={audit.running} onClick={()=>void auditAssets()}>{audit.running?`${audit.done} / ${audit.total} 확인 중`:<><Check size={16}/>전체 자산 점검</>}</button>{audit.total>0&&<div className={`rp-audit-result ${audit.failures.length?"failed":""}`} role="status">{audit.running?`${audit.done}/${audit.total}개 확인 중`:audit.failures.length?`${audit.failures.length}개 파일 확인 필요`:`${audit.total}개 파일 정상 · 0–500일 연결 확인`}{audit.failures.map(f=><p key={f}>{f}</p>)}</div>}</section>
          <details className="rp-panel rp-details rp-all-items"><summary>모든 맵 아이템 개별 확인</summary><div className="rp-item-gallery">{HEART_SHOP_MAP_CATALOG.map(item=><div key={item.id}><HeartShopFriendSprite itemId={item.id} renderWidth={item.frameCount===1?80:60} animate={playing}/><span>{ITEM_NAMES[item.id]}</span></div>)}</div></details>
        </div>
      </div>
      <footer className="rp-bottom"><Sprout size={17}/><span>말씀과 함께, 하루 한 걸음.</span><small>65개 단계 · 501개 날짜 · 아침·저녁 · 두 캐릭터</small></footer>
    </main>
    {modal&&<div className="rp-production-popup" role="dialog" aria-modal="true" aria-label="보상 안내 미리보기">
      {modal==="journey"?<RewardMapNoticePopupView notice={{kind:getCurrentRewardMapCycle(day).kind,days:day,type:[100,200,300,400,500].includes(day)?"complete":"start"}} avatarType={avatar} lang="ko" onClose={()=>setModal(null)}/>:<GardenUpdatePopupView show type={modal==="badge"?"badge":"garden"} streakDays={day} badgeIndex={Math.max(0,Math.floor(day/100)-1)} lang="ko" onClose={()=>setModal(null)}/>}
    </div>}
  </div>;
}


function ProductionMapCheck({day,avatar,night,items,width,runToken}:{day:number;avatar:RootsAvatarType;night:boolean;items:HeartShopMapItemId[];width:number;runToken:number}){
  useEffect(()=>{
    const root=document.documentElement;
    const previous=root.getAttribute("data-roots-desktop");
    const resize=()=>{if(window.innerWidth>=960)root.setAttribute("data-roots-desktop","wide");else root.removeAttribute("data-roots-desktop");};
    resize();window.addEventListener("resize",resize);
    return()=>{window.removeEventListener("resize",resize);if(previous===null)root.removeAttribute("data-roots-desktop");else root.setAttribute("data-roots-desktop",previous);};
  },[]);
  return <div className="rp-production-check"><div style={{width:width?width+32:"100%",maxWidth:"none"}}><RewardMapView key={`${day}:${avatar}:${night}:${runToken}`} days={day} lastCheckin={null} showRootsMan={day>0} ownerName="루츠" avatarType={avatar} heartShopItemIds={items} lang="ko" night={night}/></div></div>;
}
