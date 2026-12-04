import { lstatSync, readlinkSync, symlinkSync, unlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const project=join(root,"preview/rewards");
const publicLink=join(project,"public");
const publicSource=join(root,"public");
const linkInfo=lstatSync(publicLink,{throwIfNoEntry:false});
if(linkInfo){
  if(!linkInfo.isSymbolicLink()){
    console.error("preview/rewards/public 경로가 이미 사용 중입니다. 기존 파일은 변경하지 않았습니다.");process.exit(1);
  }
  if(resolve(project,readlinkSync(publicLink))!==publicSource){unlinkSync(publicLink);symlinkSync(publicSource,publicLink,process.platform==="win32"?"junction":"dir");}
}else symlinkSync(publicSource,publicLink,process.platform==="win32"?"junction":"dir");

const require=createRequire(import.meta.url);
let next;try{next=require.resolve("next/dist/bin/next");}catch{console.error("먼저 Roots 폴더에서 npm install을 실행해주세요.");process.exit(1);}
const args=process.argv.slice(2).filter(a=>a!=="--strictPort").map(a=>a==="--host"?"--hostname":a);
const hasPort=args.some(a=>a==="--port"||a==="-p"||a.startsWith("--port="));
if(!hasPort)args.push("--port",process.env.PORT||"3001");
console.log("Roots 보상 미리보기 · 0–500일 / 아침·저녁 / 두 캐릭터 / 전체 맵 아이템");
console.log("미리보기 전용 화면입니다. 로그인이나 Supabase 설정 없이 확인할 수 있습니다.");
const child=spawn(process.execPath,[next,"dev",project,...args],{cwd:root,stdio:"inherit",env:process.env});
child.on("error",error=>{console.error(error.message);process.exitCode=1;});
child.on("exit",code=>{process.exitCode=code??0;});
for(const signal of ["SIGINT","SIGTERM"])process.on(signal,()=>child.kill(signal));
