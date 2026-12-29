// Local-only. Run with node scripts/test-noah-badge-recovery.cjs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const owner = id(1), other = id(2), prayer = id(3), second = id(4);
const noah = "badge_noah", text = "testimony should not enter storage";
const offline = {error: new Error("offline")};
const compiled = new Map();
function load(name, deps = {}, window = {}) {
  if (!compiled.has(name)) {
    const source = fs.readFileSync(path.join(__dirname, "..", "lib", name + ".ts"), "utf8");
    const js = ts.transpileModule(source, {compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
    }}).outputText;
    compiled.set(name, new Function("exports", "require", "window", "console", js));
  }
  const out = {};
  compiled.get(name)(out, key => {
    if (!Object.hasOwn(deps, key)) throw new Error("Unexpected module: " + key);
    return deps[key];
  }, window, {warn() {}});
  return out;
}

function fixture() {
  const values = new Map();
  const state = {
    values, writes: 0, notifications: 0, calls: [], scopes: [], granted: 0, receipt: null,
    user: owner, mode: "success", saved: true, failFaith: false,
  };
  const window = {
    localStorage: {getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v)},
    setTimeout: (callback, ms) => setTimeout(callback, state.mode === "timeout" ? 1 : ms),
    clearTimeout, dispatchEvent() {},
  };
  const reply = reason => ({data: {badge_key: noah, awarded: reason === "awarded", reason}});
  const db = {
    auth: {getUser: async () => ({data: {user: {id: state.user}}})},
    from(table) {
      if (table === "prayer_items") return {
        update() { state.writes++; return this; }, eq() { return this; },
        or() { return this; }, select() { return this; },
        single() { return state.saved ? {data: {id: prayer, visibility: "private"}} : offline; },
      };
      if (table === "prayer_item_recipients") return {
        select() { return this; }, eq() { return this; }, data: [],
      };
      assert.equal(table, "activity_badge_presentations");
      return {
        select() { return this; }, eq() { return this; },
        order() { return {data: state.receipt ? [state.receipt] : []}; },
      };
    },
    async rpc(name, args) {
      assert.equal(args.p_user_id, owner);
      if (name === "sync_own_faith_badges") {
        state.scopes.push(args.p_scope);
        return state.failFaith ? offline : {data: {awarded_badges: [], owned_badges: []}};
      }
      if (name === "acknowledge_activity_badge_presentations") {
        state.receipt.acknowledged_at = new Date().toISOString();
        return {};
      }
      assert.equal(name, "award_own_noah_badge");
      state.calls.push(args.p_prayer_item_id);
      if (state.mode === "offline") return offline;
      if (state.mode === "throw") throw offline.error;
      if (state.mode === "timeout") return new Promise(() => {});
      if (state.mode === "malformed") return {data: {awarded: true}};
      if (state.mode === "invalid") return reply("not_eligible");
      if (state.mode === "legacy" || state.granted) return reply("already_awarded");
      state.granted++;
      state.receipt = {user_id: owner, badge_key: noah, awarded_at: new Date().toISOString(), acknowledged_at: null};
      return state.mode === "lost" ? offline : reply("awarded");
    },
  };
  function reload() {
    const badges = load("activityBadgePresentations", {
      "@/lib/clientStorage": load("clientStorage", {}, window),
      "@/lib/activityBadgeMetadata": load("activityBadgeMetadata", {"@/lib/i18n": {}}),
      "@/lib/qtDraftSync": load("qtDraftSync", {}, window),
    }, window);
    const {savePrayerTestimony} = load("savePrayerTestimony", {
      "@/lib/activityBadgePresentations": badges,
      "@/lib/appObservation": {beginObservation: () => ({userId: owner}), observe() {}, observationError: () => ({})},
      "@/lib/supabase": {createClient: () => db},
      "@/lib/notifications/create": {createAnsweredPrayerNotificationsBestEffort: async () => {
        state.notifications++;
        await state.onNotify?.();
      }},
    }, window);
    return {
      ...badges, db, reload, state, window,
      save: (source = "prayer_page") => savePrayerTestimony({source, userId: owner, testimony: text, prayer: {id: prayer, user_id: owner}}),
      retry: (user = owner) => badges.retryPendingActivityBadgeAwards(db, user),
      pending: () => badges.readActivityBadgeAwardRetries(owner),
      read: () => badges.readPendingActivityBadges(db, owner),
    };
  }
  return reload();
}

async function main() {
  for (const mode of ["success", "legacy", "invalid"]) {
    const f = fixture();
    f.state.mode = mode;
    const saved = await f.save();
    assert.equal(saved.ok, true);
    assert.deepEqual(saved.awardedBadges, mode === "success" ? [noah] : []);
    assert.deepEqual(f.pending(), []);
    assert.deepEqual(await f.read(), saved.awardedBadges);
    await f.retry();
    assert.deepEqual(f.state.calls, [prayer]);
  }
  for (const mode of ["offline", "throw", "timeout", "malformed", "lost"]) {
    const f = fixture(), s = f.state;
    s.mode = mode;
    const saved = await f.save("prayer_popup");
    assert.equal(saved.ok, true);
    assert.deepEqual(saved.awardedBadges, []);
    assert.deepEqual(f.pending(), ["noah"]);
    assert(!JSON.stringify([...s.values]).includes(text));
    const home = f.reload();
    await home.retry(other);
    assert.deepEqual(s.calls, [prayer]);
    s.mode = "success";
    const [awarded] = await Promise.all([home.retry(), home.retry()]);
    assert.deepEqual(awarded, mode === "lost" ? [] : [noah]);
    assert.deepEqual(await home.read(), [noah]);
    await home.acknowledgeActivityBadges(home.db, owner, [noah]);
    assert(s.receipt.acknowledged_at);
    assert.deepEqual(await f.reload().read(), []);
    await home.retry();
    assert.deepEqual(s.calls, [prayer, prayer]);
    assert.deepEqual(s.scopes, ["answer"]);
    assert.deepEqual([s.granted, s.writes, s.notifications], [1,1,1]);
    assert.deepEqual(home.pending(), []);
  }
  for (const failure of [{saved: false}, {user: other}]) {
    const f = fixture();
    Object.assign(f.state, failure);
    assert.equal((await f.save()).ok, false);
    assert.deepEqual(f.pending(), []);
    assert.deepEqual(f.state.calls, []);
  }
  {
    const f = fixture();
    f.state.onNotify = () => { f.state.beforeNotify = f.pending(); return new Promise(() => {}); };
    void f.save();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.state.beforeNotify, ["noah"]);
    assert.deepEqual(await f.reload().retry(), [noah]);
    assert.equal(f.state.writes, 1);
  }
  {
    const f = fixture();
    f.window.localStorage.setItem = () => { throw Error("storage denied"); };
    Object.assign(f.state, {mode: "offline", failFaith: true});
    await f.save();
    assert.deepEqual(f.pending(), ["answer", "noah"]);
    await f.retry();
    assert.deepEqual(f.pending(), ["answer", "noah"]);
    Object.assign(f.state, {mode: "success", failFaith: false});
    assert.deepEqual(await f.retry(), [noah]);
    assert.deepEqual(f.pending(), []);
    assert.deepEqual(f.state.scopes, ["answer", "answer", "answer"]);
  }
  {
    const f = fixture();
    for (const key of ["bad-id", prayer, prayer, second]) f.queueNoahBadgeCheck(owner, key);
    f.state.mode = "invalid";
    await f.checkNoahBadge(f.db, owner, prayer);
    f.state.mode = "success";
    assert.deepEqual(await f.retry(), [noah]);
    assert.deepEqual(f.state.calls, [prayer, second]);
    assert.deepEqual(f.pending(), []);
  }
  for (const mode of ["success", "legacy"]) {
    const f = fixture();
    f.state.mode = mode;
    f.queueNoahBadgeCheck(owner, prayer);
    f.queueNoahBadgeCheck(owner, second);
    await f.retry();
    assert.deepEqual(f.state.calls, [prayer]);
    assert.deepEqual(f.pending(), []);
  }
  console.log("PASS Noah: save, interrupted delivery, retry, lost reply, receipt ACK, ownership, isolation and storage");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
