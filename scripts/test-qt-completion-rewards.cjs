/* Run with node scripts/test-qt-completion-rewards.cjs. Local receipts and RPC fixtures only. */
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

function storage() {
  const values = new Map();
  return {
    get length() { return values.size; }, key: i => [...values.keys()][i] ?? null,
    getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
}
global.window = { localStorage: storage(), sessionStorage: storage(), dispatchEvent() {}, setTimeout, clearTimeout };
const load = createLoader();
const lib = name => load(path.join(root, "lib", name + ".ts"));
const rewards = lib("qtCompletionRewards");
const progress = lib("reflectionProgress");
const receipts = lib("rewardPresentationReceipts");
const activity = lib("activityBadgePresentations");
const home = lib("postReflectionHome");
const hearts = lib("dailyReflectionHearts");
const today = lib("date").getLocalDateString();
const proof = userId => ({ userId, date: today, qtRecordId: "record-" + userId });
const queue = userId => rewards.readCompletionSequence(proof(userId), "ko");
const ids = userId => queue(userId).map(row => row.id);
const tick = () => new Promise(resolve => setImmediate(resolve));
const labels = new Map([[7,"badge_rootsman"], [40,"badge_mose"], [52,"badge_rootsman_bible"],
  [111,"badge_david"], [1000,"badge_angel"]]);
for (let n = 1; n <= 9; n++) labels.set(100*n, "fruit_badge_" + (n-1));

async function maps() {
  for (let day = 1; day <= 1001; day++) {
    const user = "map" + day, badge = labels.get(day);
    const client = { rpc: async (name, args) => {
      assert.equal(name, "record_bible_reflection_progress_with_receipts");
      assert.deepEqual(args, { p_user_id: user, p_date: today });
      return { data: { updated: true, profile: { id: user, streak_days: day, last_checkin: today },
        awarded_badges: badge ? [badge, badge] : [] } };
    }};
    await progress.recordBibleReflectionProgress(client, user, today);
    const expected = badge ? [badge] : [];
    if ([101,201,301].includes(day)) expected.push("map_start");
    if (receipts.isRewardPresentationStageDay(day)) expected.push("stage");
    if (day <= 500) expected.push([100,200,300,500].includes(day) ? "map_complete" : "action");
    assert.deepEqual(ids(user), expected, "sequence for day " + day);
    const play = queue(user).filter(row => row.playback);
    assert.equal(play.length, Number(day <= 500 && ![100,200].includes(day)));
    const action = play[0]?.playback ?? null;
    if (action) assert.equal(action.days, day);
    const entry = { ...proof(user), rewardDisplay: { action } };
    home.markPostReflectionHomeReturn(entry);
    assert.deepEqual(home.consumePostReflectionHomeEntry(user, today, entry.qtRecordId), entry);
    assert.equal(home.consumePostReflectionHomeEntry(user, today, entry.qtRecordId), null);
  }
  for (const [user, record] of [["different","record-map7"], ["map7","other"], ["map7",null]]) {
    home.markPostReflectionHomeReturn(proof("map7"));
    assert.equal(home.consumePostReflectionHomeEntry(user, today, record), null);
    assert.equal(home.consumePostReflectionHomeEntry("map7", today, "record-map7"), null);
  }
  assert.equal(rewards.isCurrentCompletion(proof("map7"), "different"), false);
  assert.deepEqual(rewards.readCompletionSequence({ ...proof("map7"), date: "2001-01-01" }, "ko"), []);
  assert.deepEqual(rewards.readCompletionSequence({ ...proof("map7"), qtRecordId: "" }, "ko"), []);
  assert.deepEqual(ids("no-receipt"), []);
  console.log("PASS days 1–1001, duplicate award keys, map boundaries, single-use Home and owner/date/record isolation");
}

async function recovery() {
  const user = "retry", calls = [];
  let offline = true;
  const client = {
    from: () => { throw Error("offline"); },
    rpc: async (name, args) => { calls.push([name, args]); return { error: offline ? Error("offline") : null }; },
  };
  receipts.preserveServerRewardPresentation(user, "2001-01-01", 52, ["badge_rootsman_bible"]);
  receipts.preserveServerRewardPresentation(user, today, 111, ["badge_david", "badge_rootsman_bible"]);
  const initial = queue(user);
  assert.deepEqual(initial.map(row => row.id), ["badge_rootsman_bible","badge_david","stage","action"]);
  assert.equal(initial[0].receipts.length, 2);
  assert.deepEqual(calls, []);
  rewards.confirmCompletionReward(client, user, initial[0]);
  assert.deepEqual(ids(user), ["badge_david","stage","action"]);
  await tick();
  const afterRestart = createLoader()(path.join(root, "lib/qtCompletionRewards.ts"));
  assert.deepEqual(afterRestart.readCompletionSequence(proof(user), "ko").map(row => row.id), ids(user));
  offline = false;
  await receipts.readPendingRewardPresentations(client, user);
  assert(calls.some(([name,args]) => name.startsWith("acknowledge_") && args.p_receipts.length === 2));
  rewards.confirmCompletionReward(client, user, initial.at(-1));
  assert.deepEqual(ids(user), ["badge_david","stage","action"]);
  assert(calls.every(([name,args]) => /^(import|acknowledge)_reflection_reward_presentations$/.test(name)
    && args.p_receipts.every(r => r.itemKey === "badge_rootsman_bible")));
  console.log("PASS failed ACK, restart, retry and unseen badges/stage/action preserved");
}

async function wordBadges() {
  for (const [day, key] of [[180,"badge_word_fruit"],[365,"badge_word_peace"],[730,"badge_qt_bird"]]) {
    const user = "word" + day;
    const profile = { id: user, streak_days: day, last_checkin: today, avatar_type: "rootswoman",
      badge_word_fruit:true, badge_word_peace:true, badge_qt_bird:true, [key]: null };
    let syncs = 0, avatar;
    const calls = [];
    const client = {
      from(table) {
        return { select(){return this;}, eq(){return this;}, is(){return this;},
          single: async () => ({ data: table === "profiles" ? profile : null }),
          order: async () => ({data:[]}) };
      },
      async rpc(name, args) {
        calls.push([name, args]);
        if (name === "sync_own_faith_badges") {
          syncs++;
          await tick();
          return {data:{awarded_badges:[key,key], owned_badges:[key,"badge_paul"], legacy_badges:[]}};
        }
        return {error:null};
      },
    };
    const prepare = () => rewards.prepareCompletionRewards(client, proof(user), () => true, value => {avatar=value;});
    activity.recordActivityBadgeAwards(client, user, ["badge_noah","badge_prayer_cheer","badge_roots_together"]);
    await Promise.all([prepare(),prepare()]);
    assert.equal(avatar,"rootswoman");
    assert.equal(syncs,1);
    assert.deepEqual(calls[0],["sync_own_faith_badges",{p_user_id:user,p_scope:"reflection"}]);
    assert.deepEqual(ids(user),[key]);
    for (const lang of lib("i18n").SUPPORTED_LANGS) {
      const row = rewards.readCompletionSequence(proof(user),lang)[0];
      assert(row.step.label.includes(String(day)) && row.step.title && row.step.msg);
    }
    rewards.confirmCompletionReward(client, user, queue(user)[0]);
    assert.deepEqual(ids(user),[]);
    assert.deepEqual(activity.readLocalPendingActivityBadges(user), ["badge_noah","badge_prayer_cheer","badge_roots_together"]);
    profile[key] = true;
    await prepare();
    assert.equal(syncs,1);
    assert.deepEqual(calls.map(([name])=>name),["sync_own_faith_badges","acknowledge_activity_badge_presentations"]);
  }
  const key = "badge_word_peace";
  activity.recordActivityBadgeAwards({}, "legacy", [key]);
  assert.deepEqual(ids("legacy"), []);
  await activity.readLegacyFaithBadges({rpc:async()=>({data:[key]})},"legacy");
  assert.equal(queue("legacy")[0].step.label, undefined);
  console.log("PASS 180/365/730, 5 languages, joined RPC, separate prayer/gratitude/challenge, legacy copy");
}

async function dailyHeart() {
  const user = "heart", record = proof(user).qtRecordId;
  let calls = 0;
  const client = {
    auth: { getSession: async () => ({data:{session:{user:{id:user}}}}) },
    rpc: async name => {
      calls++;
      assert.equal(name,"award_daily_reflection_heart");
      await tick();
      if (calls === 1) return {error:Error("lost reply")};
      return {data:{qt_record_id:record, completion_date:today, eligible:true, already_awarded:true, balance:8}};
    },
  };
  const ctx = hearts.captureDailyReflectionHeart(user,today);
  hearts.recordDailyReflectionHeart(client,ctx,record);
  await Promise.all(Array.from({length:8},()=>hearts.flushPendingDailyReflectionHearts(client,user)));
  assert.equal(calls,1);
  assert.equal(hearts.getDailyReflectionHeartReceipt(user,record),null);
  await hearts.flushPendingDailyReflectionHearts(client,user);
  assert.equal(hearts.getDailyReflectionHeartReceipt(user,record).balance,8);
  assert.equal(hearts.getDailyReflectionHeartReceipt("another",record),null);
  assert.equal(hearts.getDailyReflectionHeartReceipt(user,"another"),null);
  hearts.recordDailyReflectionHeart(client,ctx,record);
  await hearts.flushPendingDailyReflectionHearts(client,user);
  assert.equal(calls,2);
  console.log("PASS daily heart in-flight sharing, lost response, confirmed retry, cross-account/record isolation");
}

(async () => { await maps(); await recovery(); await wordBadges(); await dailyHeart(); })()
  .catch(error => { console.error(error); process.exitCode = 1; });
