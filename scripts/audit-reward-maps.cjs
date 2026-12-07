/* Production reward-map visual contracts: day coverage, artwork compatibility and playback boundaries. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const root=path.resolve(__dirname,"..");
const cache=new Map();
function load(file){
  file=path.resolve(file);
  if(cache.has(file))return cache.get(file).exports;
  if(file.endsWith(".json"))return JSON.parse(fs.readFileSync(file,"utf8"));
  const module={exports:{}};cache.set(file,module);
  const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true,resolveJsonModule:true}}).outputText;
  const localRequire=name=>{
    if(!name.startsWith(".")&&!name.startsWith("@/"))return require(name);
    let dest=name.startsWith("@/")?path.join(root,name.slice(2)):path.resolve(path.dirname(file),name);
    if(!fs.existsSync(dest))for(const extension of [".ts",".tsx",".json"]){if(fs.existsSync(dest+extension)){dest+=extension;break;}}
    return load(dest);
  };
  new Function("require","module","exports",code)(localRequire,module,module.exports);
  return module.exports;
}
const m=load(path.join(root,"lib/rewardMapVisuals.ts"));
const existing=load(path.join(root,"lib/rewardMaps.ts"));
const catalog=load(path.join(root,"lib/heartShopCatalog.ts"));
const fileAt=src=>path.join(root,"public",src.split("?")[0]);
// Inventory the live visual model directly; the removed local UI is not required.
function getRewardMapAssetList(){
  const assets=new Set();
  for(const stage of m.REWARD_VISUAL_STAGES)for(const night of [false,true])for(const avatar of ["rootsman","rootswoman"]){
    assets.add(m.getRewardVisualBackground(stage,night,avatar));
    for(const mode of ["sequence","walk"])for(const segment of m.getRewardMapMotion(stage,avatar,mode).segments)assets.add(segment.sprite.src);
  }
  for(const avatar of ["rootsman","rootswoman"])for(const action of m.NEW_ACTIONS)assets.add(m.getNewSheet(avatar,action).src);
  for(const src of ["/rootsman.webp","/rootswoman.webp",... ["love","peace","joy","goodness","kindness"].map(name=>`/badge_${name}.webp`)])assets.add(src);
  return [...assets];
}
const mapAssets=getRewardMapAssetList();
let stateChecks=0;let actionChecks=0;
assert.equal(m.REWARD_VISUAL_STAGES.length,65);
for(let day=0;day<=500;day++){
  const matches=m.REWARD_VISUAL_STAGES.filter(s=>day>=s.start&&day<=s.end);assert.equal(matches.length,1,`Day ${day} must belong to exactly one scene`);
  const stage=m.getRewardVisualStage(day);
  assert.equal(stage.map,day<=100?"garden":day<=200?"peaceArk":day<=300?"nehemiahWall":"galilee");
  for(const night of [false,true])for(const avatar of ["rootsman","rootswoman"]){
    const src=m.getRewardVisualBackground(stage,night,avatar);assert.ok(fs.existsSync(fileAt(src)),`Missing background: ${day}, ${src}`);
    if(day>0&&day<=300){const before=existing.getRewardMapBackground(existing.getCurrentRewardMapCycle(day),night).split("?")[0];assert.equal(src.split("?")[0],before,`Existing background changed at day ${day}`);}
    const motion=m.getRewardMapMotion(stage,avatar,"sequence");assert.ok(motion.duration>0);
    for(const segment of motion.segments){
      assert.ok(fs.existsSync(fileAt(segment.sprite.src)),`Missing sprite: ${segment.sprite.src}`);
      assert.ok(segment.duration>0);assert.ok(Number.isFinite(segment.from)&&Number.isFinite(segment.to));
      const s=segment.sprite;assert.equal(s.sheetWidth/s.frames,s.frameWidthPx??s.sheetWidth/s.frames);
      for(const sample of [0,1,m.getSheetDuration(s)-1,m.getSheetDuration(s),segment.duration-1]){const frame=m.getSheetFrame(s,sample,segment.once);assert.ok(frame>=0&&frame<s.frames,`Out-of-bounds frame for ${s.src}`);}
      if(!["등장","퇴장","걷기","등불 들고 이동"].includes(segment.label)){
        const cycle=m.getSheetDuration(s);
        const gardenWater=stage.map==="garden"&&s.src.endsWith("_water_sheet.webp");
        assert.equal(segment.duration,cycle*(gardenWater?2:1)+(segment.once?250:0),`Unexpected stationary action duration: ${day}, ${avatar}, ${segment.label}`);
        assert.ok(segment.duration<=(gardenWater?3360:2500),`Stationary action is too long: ${day}, ${segment.label}`);
        if(gardenWater){
          assert.equal(segment.duration,3360,"Garden watering must last 3.36 seconds");
          assert.equal(cycle,1680,"Watering must keep its authored frame cadence");
          assert.equal(m.getSheetFrame(s,cycle,segment.once),0,"The second watering cycle must restart at its first frame");
          assert.equal(m.getSheetFrame(s,segment.duration-1,segment.once),s.frames-1,"The second watering cycle must retain its last frame");
        }
        assert.equal(m.getSheetFrame(s,cycle-1,segment.once),s.frames-1,"A full action must retain its last frame");
        if(segment.once)assert.equal(m.getSheetFrame(s,segment.duration-1,true),s.frames-1,"One-shot hold must keep the last frame");
        actionChecks++;
      }
    }
    assert.equal(m.getMotionPosition(motion,motion.duration,false),null);
    stateChecks++;
  }
}
for(const avatar of ["rootsman","rootswoman"])for(const action of m.NEW_ACTIONS){
  const s=m.getNewSheet(avatar,action);const walk=action==="walk";
  assert.equal(s.frames,6);assert.equal(s.sheetWidth,walk?2172:1152);
  assert.equal(s.sheetHeight,walk?724:192);assert.equal(s.anchorX,walk?181:96);
  assert.equal(s.anchorY,walk?582:176);assert.ok(fs.existsSync(fileAt(s.src)));
}
// Approved v3 artwork has different native cells. Transitions must keep its
// visible body size, including a manual walk stop and the carry-wood stop.
const spriteBounds=JSON.parse(fs.readFileSync(path.join(root,"lib/rewardPreviewSpriteBounds.json"),"utf8"));
const visibleBodyHeight=s=>Math.max(...spriteBounds[s.src].boxes.filter(Boolean).map(b=>b[3]-b[1]))*s.renderWidth/(s.frameWidthPx??s.sheetWidth/s.frames);
const expectedWalkHeights={
  rootsman:{hammer:47.293,carryWood:53.411,listen:54.315,sealedLetter:54.270,carryStone:54.500,tambourine:54.315,kneel:47.293},
  rootswoman:{hammer:46.961,carryWood:48.667,listen:49.725,sealedLetter:47.995,carryStone:47.906,tambourine:48.960,kneel:46.961},
};
for(const avatar of ["rootsman","rootswoman"]){
  const walkSource=m.getNewSheet(avatar,"walk").src;
  const checkWalks=(motion,height)=>{
    const walks=motion.segments.filter(s=>s.sprite.src===walkSource);
    assert.ok(walks.length,"Expected the v3 walking sheet");
    for(const segment of walks)assert.ok(Math.abs(visibleBodyHeight(segment.sprite)-height)<0.002,`Walk/action size mismatch: ${avatar}, ${segment.label}`);
  };
  for(const [action,height] of Object.entries(expectedWalkHeights[avatar]))
    checkWalks(m.getRewardMapMotion(m.getRewardVisualStage(111),avatar,"sequence",action),height);
  checkWalks(m.getRewardMapMotion(m.getRewardVisualStage(111),avatar,"sequence","walk"),expectedWalkHeights[avatar].hammer);
  checkWalks(m.getRewardMapMotion(m.getRewardVisualStage(101),avatar,"sequence"),expectedWalkHeights[avatar].carryWood);
  checkWalks(m.getRewardMapMotion(m.getRewardVisualStage(1),avatar,"sequence"),76);
  checkWalks(m.getRewardMapMotion(m.getRewardVisualStage(181),avatar,"walk"),45);
  assert.equal(m.getRewardMapMotion(m.getRewardVisualStage(463),avatar,"walk").segments[0].sprite.intervalMs,190);
}
// Every manual action keeps its approved duration across every scene. Only
// watering on Garden scenes repeats twice, matching the date-selected action.
const actionTimings={
  water:1680,smallWave:1680,largeWave:1680,clap:740,awe:1940,serve:1810,confess:2120,
  hammer:2040,listen:2160,listenNod:2160,kneel:1800,pray:1800,wave:1680,
  carryWood:1860,carryStone:960,tambourine:1800,tambourineLong:1800,sealedLetter:2170,placeStone:2170,
};
for(const avatar of ["rootsman","rootswoman"]){
  for(const stage of m.REWARD_VISUAL_STAGES)for(const [action,duration] of Object.entries(actionTimings)){
    const motion=m.getRewardMapMotion(stage,avatar,"action",action);
    assert.equal(motion.segments.length,1,`Manual ${action} must keep one complete action`);
    const expectedDuration=stage.map==="garden"&&action==="water"?3360:duration;
    const segment=motion.segments[0];assert.equal(segment.duration,expectedDuration,`Unexpected ${action} duration: ${stage.id}, ${avatar}`);
    if(action==="water"){
      assert.equal(segment.sprite.frames,6,"Watering must retain all six frames");
      assert.equal(segment.sprite.intervalMs,280,"Watering must retain its 280ms pose cadence");
    }
    const once=["sealedLetter","placeStone"].includes(action);assert.equal(segment.once,once);
    if(once){
      const position=m.getMotionPosition(motion,expectedDuration-1,false);
      assert.equal(position.frame,segment.sprite.frames-1,"One-shot hold must not restart the action");
    }
    assert.equal(m.getMotionPosition(motion,expectedDuration,false),null);
  }
  const twoActions=m.getRewardMapMotion(m.getRewardVisualStage(425),avatar,"action");
  assert.deepEqual(twoActions.segments.map(s=>s.duration),[1940,1680],"Both actions must retain their own full cycle");

  // Approved walking paths, entry/exit times and pose cadence are unchanged.
  const travelCases=[
    [1,1980,112,62,2160,116],[101,4600,104,58,4200,104],
    [111,4400,104,57,4000,104],[181,2600,76,66,2300,76],
    [191,2700,72,57,2400,72],[201,4300,104,57,5400,104],
    [301,4300,112,57,4000,116],[463,6500,112,57,6000,116],
  ];
  for(const [day,enterMs,from,point,exitMs,to] of travelCases){
    const motion=m.getRewardMapMotion(m.getRewardVisualStage(day),avatar,"sequence");
    const travel=motion.segments.filter(s=>["등장","퇴장"].includes(s.label));
    assert.deepEqual(travel.map(s=>[s.duration,s.from,s.to,Boolean(s.flip)]),[[enterMs,from,point,false],[exitMs,point,to,true]],`Travel changed at day ${day}`);
    for(const segment of motion.segments.filter(s=>s.sprite.src===m.getNewSheet(avatar,"walk").src)){
      assert.equal(segment.sprite.intervalMs,day===463?190:135);
      assert.equal(segment.sprite.anchorX,181);assert.equal(segment.sprite.anchorY,582);
    }
  }
  for(const [day,duration] of [[111,1620],[181,4050],[463,2280]])
    assert.equal(m.getRewardMapMotion(m.getRewardVisualStage(day),avatar,"action","walk").duration,duration,"Manual walking stop timing changed");
  assert.equal(m.getRewardMapMotion(m.getRewardVisualStage(101),avatar,"sequence").segments[1].duration,520,"Carry-wood walking stop changed");
  for(const [day,duration] of [[1,9000],[211,9000],[463,11000]]){
    const motion=m.getRewardMapMotion(m.getRewardVisualStage(day),avatar,"walk");
    assert.deepEqual(motion.segments.map(s=>[s.duration,s.from,s.to]),[[duration,112,-14]],"Walk-only travel changed");
  }
  const lanternStage=m.REWARD_VISUAL_STAGES.find(s=>s.actions[0]==="lanternWalkThrough");
  const lantern=m.getRewardMapMotion(lanternStage,avatar,"sequence");
  assert.deepEqual(lantern.segments.map(s=>[s.duration,s.from,s.to,s.sprite.intervalMs]),[[9000,104,-12,300]],"Lantern walking changed");
}
for(const day of [356,393,493])assert.deepEqual(m.getRewardVisualStage(day).actions,["confess"]);
assert.equal(m.getRewardVisualStage(324).number,"04");assert.equal(m.getRewardVisualStage(325).number,"04b");
assert.equal(m.getRewardVisualStage(400).number,"15");assert.equal(m.getRewardVisualStage(401).number,"16");assert.equal(m.getRewardVisualStage(500).number,"29");
assert.deepEqual(m.getRewardVisualStage(425).actions,["awe","smallWave"]);
const flood=m.getRewardMapMotion(m.getRewardVisualStage(181),"rootsman","sequence");
assert.equal(flood.segments[0].from,76);assert.equal(flood.segments.at(-1).to,76);assert.ok(flood.bottom.includes("39%"));
const floodWalk=m.getRewardMapMotion(m.getRewardVisualStage(181),"rootswoman","walk");
for(const s of floodWalk.segments)assert.ok(s.from>=66&&s.from<=76&&s.to>=66&&s.to<=76,"Walking must stay on the ark deck");
for(const avatar of ["rootsman","rootswoman"])for(const action of [...m.NEW_ACTIONS,"kneel","listen","carryWood","hammer","sealedLetter","lanternWalkThrough","carryStone","placeStone","tambourine"]){
  const sheet=m.getActionSheet(avatar,action);assert.ok(fs.existsSync(fileAt(sheet.src)));assert.ok(m.getSheetDuration(sheet)>0);
}
for(const item of catalog.HEART_SHOP_MAP_CATALOG)assert.ok(fs.existsSync(fileAt(item.sourceSpriteSheetPath)),`Missing map item: ${item.id}`);
for(const badge of ["love","peace","joy","goodness","kindness"])assert.ok(fs.existsSync(path.join(root,"public",`badge_${badge}.webp`)));
for(const src of mapAssets)assert.ok(fs.existsSync(fileAt(src)),`Missing asset ${src}`);
// The visual model and asset inventory must stay independent of progress/auth writes.
assert.ok(![...cache.keys()].some(p=>/supabase|reflectionProgress|rewardPresentationReceipts|heartShop\.ts$/.test(p)));
console.log(`PASS: ${stateChecks} day/time/avatar states; 65 non-overlapping scenes; 16 updated sheets; ${catalog.HEART_SHOP_MAP_CATALOG.length} map items; variable frame timing; 300/301, 324/325, 400/401 and 499/500 boundaries.`);
console.log(`PASS: ${mapAssets.length} map/actor assets exist; original 1–300 day backgrounds preserved; flood motion stays on the ark; no progress/auth dependencies.`);
console.log(`PASS: ${actionChecks} stationary action checks; Garden watering plays two full cycles (3360ms); all other actions keep their approved duration; one-shot holds remain 250ms; v3 walking cadence, anchors and travel timing preserved.`);
