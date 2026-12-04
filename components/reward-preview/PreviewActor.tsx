"use client";
import { useEffect, useRef, useState } from "react";
import { getMotionPosition, type PreviewMotion, type PreviewSheet } from "@/lib/rewardPreviewModel";
import { prepareRewardMapImages } from "@/lib/rewardMapImageReady";

export function SpriteStill({sprite,frame=0,zoom=1}:{sprite:PreviewSheet;frame?:number;zoom?:number}) {
  const width=sprite.renderWidth*zoom;
  const scale=width/(sprite.frameWidthPx??sprite.sheetWidth/sprite.frames);
  return <div style={{width,height:sprite.sheetHeight*scale,overflow:"hidden",position:"relative",imageRendering:"pixelated"}}>
    <img src={sprite.src} alt="" draggable={false} style={{display:"block",maxWidth:"none",width:sprite.sheetWidth*scale,height:sprite.sheetHeight*scale,transform:`translate3d(${-frame*width}px,0,0)`,imageRendering:"pixelated"}}/>
  </div>;
}

/** One rAF clock moves the actor AND advances its pose. No timer-driven travel. */
export default function PreviewActor({motion,playing,speed,repeat,runToken,fixedFrame,onStatus}:{motion:PreviewMotion;playing:boolean;speed:number;repeat:boolean;runToken:number;fixedFrame:number|null;onStatus?:(value:string)=>void}) {
  const actor=useRef<HTMLDivElement>(null);
  const groups=useRef<(HTMLDivElement|null)[]>([]);
  const strips=useRef<(HTMLImageElement|null)[]>([]);
  const controls=useRef({playing,speed,repeat,fixedFrame});
  const statusCallback=useRef(onStatus);
  const elapsed=useRef(0);
  const [state,setState]=useState<"loading"|"ready"|"error">("loading");
  const [failure,setFailure]=useState("");
  useEffect(()=>{controls.current={playing,speed,repeat,fixedFrame};statusCallback.current=onStatus;},[playing,speed,repeat,fixedFrame,onStatus]);
  useEffect(()=>{
    const abort=new AbortController();let images:HTMLImageElement[]=[];
    elapsed.current=0;setState("loading");setFailure("");statusCallback.current?.("이미지 준비 중");
    void prepareRewardMapImages(motion.segments.map(s=>s.sprite.src),abort.signal).then(result=>{
      if(abort.signal.aborted)return;images=result;setState("ready");
    }).catch(error=>{if(!abort.signal.aborted){setFailure(String(error.message??error));setState("error");statusCallback.current?.("이미지를 불러오지 못했어요");}});
    return()=>{abort.abort();images=[];};
  },[motion,runToken]);
  useEffect(()=>{
    if(state!=="ready")return;
    let handle=0;let previous:number|null=null;let lastStatus="";
    const actionIndex=motion.segments.findIndex(s=>!["등장","퇴장"].includes(s.label));
    const tick=(now:number)=>{
      const c=controls.current;
      const delta=previous===null?0:Math.min(now-previous,80);previous=now;
      if(c.playing&&c.fixedFrame===null)elapsed.current+=delta*c.speed;
      let position=getMotionPosition(motion,elapsed.current,c.repeat);
      if(c.fixedFrame!==null){const index=Math.max(0,actionIndex);const segment=motion.segments[index];position={index,segment,elapsed:0,x:segment.to,frame:Math.min(segment.sprite.frames-1,Math.max(0,c.fixedFrame))};}
      const outer=actor.current;
      if(outer)outer.style.visibility=position?"visible":"hidden";
      groups.current.forEach((g,i)=>{if(g)g.style.display=position?.index===i?"block":"none";});
      if(position&&outer){
        outer.style.transform=`translate3d(${position.x}%,0,0)`;
        const strip=strips.current[position.index];
        if(strip)strip.style.transform=`translate3d(${-position.frame*position.segment.sprite.renderWidth}px,0,0)`;
      }
      const label=position?`${position.segment.label} · ${position.frame+1}/${position.segment.sprite.frames}컷`:c.repeat?"다시 시작 대기":"재생 완료";
      // Frame labels can update without re-rendering the moving actor.
      const coarse=position?position.segment.label:label;
      if(coarse!==lastStatus){lastStatus=coarse;statusCallback.current?.(coarse);}
      if(outer)outer.dataset.frame=position?String(position.frame):"";
      if(outer)outer.dataset.phase=position?.segment.label??"done";
      handle=requestAnimationFrame(tick);
    };
    handle=requestAnimationFrame(tick);return()=>cancelAnimationFrame(handle);
  },[motion,state,runToken]);
  if(state==="error")return <div className="rp-error" role="alert">동작 이미지 오류: {failure}</div>;
  return <div ref={actor} data-preview-actor="" aria-hidden="true" style={{position:"absolute",inset:0,zIndex:4,pointerEvents:"none",visibility:state==="ready"?"visible":"hidden",willChange:"transform"}}>
    {motion.segments.map((seg,i)=>{
      const s=seg.sprite;const scale=s.renderWidth/(s.frameWidthPx??s.sheetWidth/s.frames);
      return <div key={`${i}:${s.src}`} ref={node=>{groups.current[i]=node;}} style={{display:"none",position:"absolute",left:0,bottom:motion.bottom}}>
        <div style={{transform:seg.flip?"scaleX(-1)":"none",transformOrigin:"0 0"}}>
          <div style={{position:"absolute",left:0,top:0,width:s.renderWidth,height:s.sheetHeight*scale,overflow:"hidden",transform:`translate3d(${-(s.anchorX??(s.frameWidthPx??s.sheetWidth/s.frames)/2)*scale}px,${-(s.anchorY??s.sheetHeight)*scale}px,0)`,imageRendering:"pixelated"}}>
            <img ref={node=>{strips.current[i]=node;}} src={s.src} alt="" draggable={false} style={{display:"block",width:s.sheetWidth*scale,height:s.sheetHeight*scale,maxWidth:"none",imageRendering:"pixelated",willChange:"transform"}}/>
          </div>
        </div>
      </div>;
    })}
  </div>;
}
