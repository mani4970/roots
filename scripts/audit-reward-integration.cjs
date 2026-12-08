/* Production reward-map contracts. No baseline ZIP, database or browser required. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");

function createLoader() {
  const cache = new Map();
  function load(file) {
    file = path.resolve(file);
    if (cache.has(file)) return cache.get(file).exports;
    const module = {exports:{}};
    cache.set(file,module);
    if (file.endsWith(".json")) {
      module.exports = JSON.parse(fs.readFileSync(file,"utf8"));
      return module.exports;
    }
    const code = ts.transpileModule(fs.readFileSync(file,"utf8"), {
      compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true,resolveJsonModule:true},
    }).outputText;
    const localRequire = name => {
      if (!name.startsWith(".") && !name.startsWith("@/")) return require(name);
      let dest = name.startsWith("@/") ? path.join(root,name.slice(2)) : path.resolve(path.dirname(file),name);
      if (!fs.existsSync(dest)) dest = [".ts",".tsx",".json"].map(ext => dest + ext).find(candidate => fs.existsSync(candidate)) ?? dest;
      return load(dest);
    };
    new Function("require","module","exports",code)(localRequire,module,module.exports);
    return module.exports;
  }
  return load;
}

// Golden ranges intentionally do not come from the implementation under test.
const NEHEMIAH = [
  [1,7,"pray"], [8,10,"sealedLetter"], [11,15,"walkThrough"], [16,18,"lanternWalkThrough"],
  [19,30,"carryStone"], [31,40,"carryStone"], [41,50,"carryStone"], [51,60,"hammer"],
  [61,69,"carryStone"], [70,70,"wave"], [71,80,"wave"], [81,90,"listenNod"],
  [91,99,"tambourine"], [100,100,"tambourineLong"],
];
const GALILEE = [
  [301,307,"01",["smallWave"]], [308,314,"02",["kneel"]], [315,321,"03",["clap"]],
  [322,324,"04",["kneel"]], [325,328,"04b",["clap"]], [329,333,"05",["smallWave"]],
  [334,338,"06",["serve"]], [339,343,"07",["listen"]], [344,348,"08",["clap"]],
  [349,355,"09",["listen"]], [356,362,"10",["confess"]], [363,370,"11",["clap"]],
  [371,377,"12",["listen"]], [378,384,"13",["largeWave"]], [385,392,"14",["serve"]],
  [393,400,"15",["confess"]], [401,408,"16",["serve"]], [409,416,"17",["listen"]],
  [417,424,"18",["smallWave"]], [425,432,"19",["awe","smallWave"]], [433,440,"20",["largeWave"]],
  [441,448,"21",["serve"]], [449,456,"22",["kneel"]], [457,462,"23",["kneel"]],
  [463,469,"24",["kneel"]], [470,477,"25",["kneel"]], [478,484,"26",["awe"]],
  [485,492,"27",["clap"]], [493,499,"28",["confess"]], [500,500,"29",["awe"]],
];

function goldenLegacyCycle(index,progress,isCurrent) {
  return {cycleIndex:index,sequenceIndex:index,kind:["garden","peaceArk","nehemiahWall"][index],
    startDay:index * 100 + 1,endDay:(index + 1) * 100,progressDay:progress,
    isCurrent,isComplete:!isCurrent || progress === 100};
}

function goldenLegacyStage(cycle) {
  const day = cycle.progressDay;
  if (cycle.kind === "garden") {
    const stage = Math.ceil(day / 10);
    return {stageNumber:stage,labelKey:`tree_stage_${stage}`,descKey:`tree_desc_${stage}`,action:"gardenWater"};
  }
  if (cycle.kind === "peaceArk") {
    const stage = Math.max(1,Math.ceil(day / 10));
    return {stageNumber:stage,labelKey:`peace_ark_stage_${stage}`,descKey:`peace_ark_desc_${stage}`,
      action:stage === 1 ? "arkCarryWood" : stage < 9 ? "arkHammer" : stage === 9 ? "arkWaveBird" : "arkPray"};
  }
  return {stageNumber:NEHEMIAH.findIndex(([start,end]) => day >= start && day <= end) + 1,
    labelKey:"reward_map_future_stage",descKey:"reward_map_future_desc",action:"nehemiah"};
}

function readWebpSize(file) {
  const data = fs.readFileSync(file);
  assert.equal(data.toString("ascii",0,4),"RIFF",`Not a WebP RIFF: ${file}`);
  assert.equal(data.toString("ascii",8,12),"WEBP",`Not a WebP image: ${file}`);
  for (let offset = 12; offset + 8 <= data.length;) {
    const tag = data.toString("ascii",offset,offset + 4);
    const size = data.readUInt32LE(offset + 4);
    const start = offset + 8;
    assert.ok(start + size <= data.length,`Truncated WebP chunk: ${file}`);
    if (tag === "VP8X" && size >= 10) return [data.readUIntLE(start + 4,3) + 1,data.readUIntLE(start + 7,3) + 1];
    if (tag === "VP8L" && size >= 5) {
      assert.equal(data[start],0x2f,`Invalid lossless WebP header: ${file}`);
      const bits = data.readUInt32LE(start + 1);
      return [(bits & 0x3fff) + 1,((bits >>> 14) & 0x3fff) + 1];
    }
    if (tag === "VP8 " && size >= 10) return [data.readUInt16LE(start + 6) & 0x3fff,data.readUInt16LE(start + 8) & 0x3fff];
    offset = start + size + (size % 2);
  }
  assert.fail(`Missing WebP image dimensions: ${file}`);
}

function checkProductionImports() {
  const files = new Set();
  const pending = [path.join(root,"components/RewardMapAction.tsx")];
  while (pending.length) {
    const file = pending.pop();
    if (files.has(file)) continue;
    files.add(file);
    const text = fs.readFileSync(file,"utf8");
    assert.doesNotMatch(text,/\/images\/reward-maps\/[^\s"'`]+\.png\b/,`Active production source still references a legacy map PNG: ${file}`);
    const source = ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      if (statement.isTypeOnly || statement.importClause?.isTypeOnly) continue;
      const name = statement.moduleSpecifier.text;
      if (!name.startsWith(".") && !name.startsWith("@/")) continue;
      const base = name.startsWith("@/") ? path.join(root,name.slice(2)) : path.resolve(path.dirname(file),name);
      const dependency = [base,base + ".ts",base + ".tsx"].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      if (dependency && /\.tsx?$/.test(dependency)) pending.push(dependency);
    }
  }
  assert.ok(files.has(path.join(root,"components/RewardMapActor.tsx")),"Production must use the shared reward actor");
  assert.ok(files.has(path.join(root,"lib/rewardMapVisuals.ts")),"Production must use the shared visual model");
}

function runRewardIntegrationAudit() {
  checkProductionImports();
  const load = createLoader();
  const maps = load(path.join(root,"lib/rewardMaps.ts"));
  const galilee = load(path.join(root,"lib/galileeJourney.ts"));
  const nehemiah = load(path.join(root,"lib/nehemiahWall.ts"));
  const visual = load(path.join(root,"lib/rewardMapVisuals.ts"));
  const catalog = load(path.join(root,"lib/heartShopCatalog.ts"));
  const fileAt = src => path.join(root,"public",src.split("?")[0]);
  const assets = new Map();
  function checkWebp(src,width,height) {
    assert.match(src.split("?")[0],/\.webp$/,`Active reward-map image must use WebP: ${src}`);
    const file = fileAt(src);
    assert.ok(fs.existsSync(file),`Missing active asset: ${src}`);
    if (!assets.has(file)) assets.set(file,readWebpSize(file));
    if (width !== undefined) assert.deepEqual(assets.get(file),[width,height],`Sprite metadata differs from WebP: ${src}`);
  }
  assert.equal(maps.REWARD_MAP_CYCLE_DAYS,100,"Hundred-day award unit changed");
  for (let day = 0; day <= 1500; day++) {
    const index = day === 0 ? 0 : Math.floor((day - 1) / 100);
    const progress = day === 0 ? 0 : ((day - 1) % 100) + 1;
    assert.equal(maps.getRewardMapCycleIndexForDays(day),index);
    assert.equal(maps.getRewardMapProgressDay(day),progress);
    assert.equal(maps.isRewardMapStartDay(day),day > 100 && day % 100 === 1);
    assert.equal(maps.isRewardMapCompletionDay(day),day > 0 && day % 100 === 0);
    const current = maps.getCurrentRewardMapCycle(day);
    const cards = maps.getVisibleRewardMapCycles(day);
    assert.deepEqual(cards.at(-1),current);
    assert.equal(cards.filter(card => card.isCurrent).length,1);
    assert.equal(new Set(cards.map(card => card.cycleIndex)).size,cards.length);
    assert.equal(cards[0].startDay,1);
    assert.ok(current.startDay <= Math.max(1,day) && current.endDay >= day);
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      assert.equal(maps.getRewardMapKind(card.cycleIndex),card.kind);
      if (i > 0) assert.equal(card.startDay,cards[i - 1].endDay + 1,`Visible range gap at day ${day}`);
      if (!card.isCurrent) {
        assert.equal(card.isComplete,true);
        assert.equal(card.progressDay,card.endDay - card.startDay + 1);
      }
    }
    if (day > 500) {
      assert.equal(current.kind,"futureJourney");
      assert.equal(maps.getRewardMapStage(current).action,"none");
      const completed = cards.filter(card => card.kind === "galilee");
      assert.equal(completed.length,1);
      assert.deepEqual([completed[0].startDay,completed[0].endDay,completed[0].progressDay,completed[0].isComplete],[301,500,200,true]);
      assert.equal(galilee.getGalileeStageForCycle(completed[0]).number,"29");
    }
  }

  for (let day = 0; day <= 300; day++) {
    const index = day === 0 ? 0 : Math.floor((day - 1) / 100);
    const progress = day === 0 ? 0 : ((day - 1) % 100) + 1;
    const expected = Array.from({length:index + 1},(_,i) => goldenLegacyCycle(i,i === index ? progress : 100,i === index));
    assert.deepEqual(maps.getCurrentRewardMapCycle(day),expected.at(-1),`Legacy current card changed: ${day}`);
    assert.deepEqual(maps.getVisibleRewardMapCycles(day),expected,`Legacy visible cards changed: ${day}`);
    for (const card of expected) {
      const stage = goldenLegacyStage(card);
      assert.deepEqual(maps.getRewardMapStage(card),stage,`Legacy stage changed: ${day}`);
      const neo = card.kind === "nehemiahWall" ? NEHEMIAH[stage.stageNumber - 1] : null;
      const current = neo ? card.progressDay - neo[0] + 1 : card.progressDay === 0 ? 0 : ((card.progressDay - 1) % 10) + 1;
      const total = neo ? neo[1] - neo[0] + 1 : 10;
      assert.equal(maps.getRewardMapProgressInTen(card),current);
      assert.equal(maps.getRewardMapProgressPercent(card),current / total * 100);
      if (neo) {
        assert.equal(nehemiah.getNehemiahWallStage(card.progressDay).action,neo[2]);
        assert.deepEqual(nehemiah.getNehemiahStageProgress(card.progressDay),{current,total,percent:current / total * 100});
      }
      for (const night of [false,true]) {
        const time = night ? "evening" : "morning";
        const src = card.kind === "garden" ? `/${night ? "dark" : "tree"}${stage.stageNumber + 1}.webp`
          : card.kind === "peaceArk" ? `/images/reward-maps/peace-ark/backgrounds/ark_stage${String(stage.stageNumber).padStart(2,"0")}_${time}.webp`
          : `/images/reward-maps/nehemiah-wall/backgrounds/nehemiah_stage${String(stage.stageNumber).padStart(2,"0")}_${time}.webp`;
        assert.equal(maps.getRewardMapBackground(card,night).split("?")[0],src);
        checkWebp(src);
      }
    }
  }

  assert.equal(galilee.GALILEE_STAGES.length,30);
  assert.deepEqual(galilee.GALILEE_STAGES.map(s => [s.start,s.end,s.number,[...s.actions]]),GALILEE);
  assert.equal(new Set(galilee.GALILEE_STAGES.map(s => s.number)).size,30);
  assert.deepEqual([...new Set(galilee.GALILEE_STAGES.map(s => s.end - s.start + 1))].sort((a,b) => a - b),[1,3,4,5,6,7,8]);
  for (let day = 301; day <= 500; day++) {
    const row = GALILEE.find(([start,end]) => day >= start && day <= end);
    const scene = galilee.getGalileeStage(day);
    const card = maps.getCurrentRewardMapCycle(day);
    assert.equal(galilee.GALILEE_STAGES.filter(s => day >= s.start && day <= s.end).length,1);
    assert.deepEqual([card.cycleIndex,card.kind,card.startDay,card.endDay,card.progressDay,card.isComplete],[3,"galilee",301,500,day - 300,day === 500]);
    assert.equal(maps.getVisibleRewardMapCycles(day).length,4);
    assert.equal(scene.number,row[2]);assert.deepEqual(scene.actions,row[3]);
    assert.deepEqual(galilee.getGalileeStageForCycle(card),scene);
    assert.equal(maps.getRewardMapStage(card).stageNumber,scene.index + 1);
    assert.equal(maps.getRewardMapStage(card).action,"galilee");
    const current = day - row[0] + 1,total = row[1] - row[0] + 1;
    assert.deepEqual(galilee.getGalileeProgress(day),{current,total,percent:current / total * 100});
    assert.equal(maps.getRewardMapProgressInTen(card),current);
    assert.equal(maps.getRewardMapProgressPercent(card),current / total * 100);
    for (const night of [false,true]) {
      const src = `/images/reward-maps/galilee/backgrounds/galilee_stage${row[2]}_${night ? "evening" : "morning"}.webp`;
      assert.equal(maps.getRewardMapBackground(card,night),src);checkWebp(src);
    }
  }
  assert.equal(maps.getCurrentRewardMapCycle(400).isComplete,false);
  assert.equal(maps.getCurrentRewardMapCycle(401).progressDay,101);
  assert.equal(galilee.getGalileeStage(324).number,"04");
  assert.equal(galilee.getGalileeStage(325).number,"04b");
  assert.deepEqual(galilee.getGalileeStage(500).actions,["awe"]);

  let motions = 0;
  const actionNames = ["walk","water","smallWave","largeWave","clap","awe","serve","confess","kneel","listen","carryWood","hammer","pray","sealedLetter","lanternWalkThrough","carryStone","placeStone","wave","listenNod","tambourine","tambourineLong"];
  for (const avatar of ["rootsman","rootswoman"]) {
    for (const action of actionNames) {
      const sprite = visual.getActionSheet(avatar,action);
      checkWebp(sprite.src,sprite.sheetWidth,sprite.sheetHeight);
    }
    for (let day = 0; day <= 500; day++) {
      const scene = visual.getRewardVisualStage(day);
      for (const night of [false,true]) checkWebp(visual.getRewardVisualBackground(scene,night,avatar));
      const motion = visual.getRewardMapMotion(scene,avatar,"sequence");
      assert.equal(motion.duration,motion.segments.reduce((sum,s) => sum + s.duration,0));
      assert.equal(visual.getMotionPosition(motion,motion.duration,false),null);
      for (const segment of motion.segments) {
        const sprite = segment.sprite;
        checkWebp(sprite.src,sprite.sheetWidth,sprite.sheetHeight);
        assert.ok(Number.isFinite(sprite.renderWidth) && sprite.renderWidth > 0);
        assert.ok(Number.isFinite(sprite.anchorX) && Number.isFinite(sprite.anchorY));
        assert.equal(visual.getSheetFrame(sprite,visual.getSheetDuration(sprite) - 1,segment.once),sprite.frames - 1);
      }
      motions++;
    }
  }
  const animals = ["jjaekjjaek","hindungi","choko","kkumdeuli","bamtoli","mongsili","nabi","kkangchongi","salgeumi","honeybee","ttochi","duck"];
  const arkItems = ["ark_supplies","ark_workbench","ark_lantern"];
  assert.deepEqual(catalog.HEART_SHOP_MAP_CATALOG.filter(item => catalog.isHeartShopItemAvailableOnMap(item.id,"galilee")).map(item => item.id).sort(),[...animals].sort());
  for (const id of arkItems) {
    assert.equal(catalog.isHeartShopItemAvailableOnMap(id,"galilee"),false);
    assert.equal(catalog.isHeartShopItemAvailableOnMap(id,"peaceArk"),true);
  }
  for (const map of ["garden","peaceArk","nehemiahWall","galilee"]) {
    assert.equal(catalog.isHeartShopItemAvailableOnMap("duck",map),true);
  }
  for (const item of catalog.HEART_SHOP_MAP_CATALOG) {
    assert.ok(fs.existsSync(fileAt(item.sourceSpriteSheetPath)),`Missing map item: ${item.id}`);
    assert.ok(fs.existsSync(fileAt(item.previewPath)),`Missing item preview: ${item.id}`);
    if (item.previewFrameCount !== undefined) {
      assert.ok(Number.isInteger(item.previewFrameCount) && item.previewFrameCount > 0 && item.previewFrameCount <= item.frameCount,`Invalid preview frame count: ${item.id}`);
    }
    if (item.id === "duck") {
      checkWebp(item.sourceSpriteSheetPath,item.sheetWidth,item.sheetHeight);
      assert.equal(item.sheetWidth % item.frameCount,0,"Uneven duck sprite cells");
    }
  }
  console.log("PASS: 0–1500 hundred-day award helpers; contiguous visual cards; original 0–300 stages, backgrounds and irregular Nehemiah progress.");
  console.log("PASS: 30 Galilee scenes; 04/04b; one 301–500 card; no 400 reset; 500 awe/completion; 501+ future with completed Galilee retained.");
  console.log(`PASS: ${motions} production motion plans; ${assets.size} active WebP assets and sprite dimensions; ${animals.length} Galilee animals and 3 Ark-only items.`);
  return {motions,assets:assets.size};
}

module.exports = {runRewardIntegrationAudit};
if (require.main === module) runRewardIntegrationAudit();
