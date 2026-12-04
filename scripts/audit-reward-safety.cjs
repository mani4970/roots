/* Client reward safety audit. All RPCs/storage are isolated fixtures; no database is contacted. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(__dirname, "..");
const plain = value => JSON.parse(JSON.stringify(value));
const store = new Map(); const events = [];
const storage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: key => store.delete(key),
  key: index => [...store.keys()][index] ?? null,
  get length() { return store.size; },
};
const context = vm.createContext({
  console, Map, Set, Date, JSON, Number, String, Array, Promise,
  window: { localStorage: storage, dispatchEvent: event => events.push(event) },
  CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
});
const modules = new Map();
function load(file) {
  file = path.resolve(root, file);
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} }; modules.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const requireLocal = name => {
    if (name === "@/lib/clientStorage") return {
      storageGet: key => storage.getItem(key), storageSet: (key, value) => storage.setItem(key, value), storageRemove: key => storage.removeItem(key),
    };
    if (name === "@/lib/useLang") return { useLang: () => "ko" };
    if (name === "@/components/ConfettiBurst") return { __esModule: true, default: () => null };
    if (!name.startsWith(".") && !name.startsWith("@/")) return require(name);
    const base = name.startsWith("@/") ? path.join(root, name.slice(2)) : path.resolve(path.dirname(file), name);
    const dependency = [base, base + ".ts", base + ".tsx", base + ".json"].find(p => fs.existsSync(p) && fs.statSync(p).isFile());
    assert.ok(dependency, `Missing module: ${name}`);
    if (dependency.endsWith(".json")) return JSON.parse(fs.readFileSync(dependency, "utf8"));
    return load(dependency);
  };
  vm.runInContext(`(function(require,module,exports){${code}\n})`, context, { filename: file })(requireLocal, module, module.exports);
  return module.exports;
}
const progress = load("lib/reflectionProgress.ts");
const receipts = load("lib/rewardPresentationReceipts.ts");
const { GardenUpdatePopupView } = load("components/GardenUpdatePopup.tsx");
const fruits = [
  ["love", "Love", "사랑"], ["peace", "Peace", "화평"], ["joy", "Joy", "희락"],
  ["goodness", "Goodness", "양선"], ["kindness", "Kindness", "자비"], ["patience", "Patience", "오래참음"],
  ["faithfulness", "Faithfulness", "충성"], ["gentleness", "Gentleness", "온유"], ["self_control", "Self-Control", "절제"],
];

// Models only the SQL 165 transport contract. Award decisions are explicit
// fixtures, not a replacement implementation of the production SQL rules.
function fixtureBackend(user) {
  const rows = new Map(); const calls = [];
  let response = null; let duplicate = false; let offline = false; let firstImport;
  const rowKey = receipt => `${receipt.date}:${receipt.itemKey}`;
  const seed = receipt => {
    const key = rowKey(receipt);
    if (!rows.has(key)) rows.set(key, { user_id: user, completion_date: receipt.date, streak_days: receipt.days,
      item_key: receipt.itemKey, acknowledged_at: null, superseded_at: null });
  };
  const api = {
    rows, calls,
    set offline(value) { offline = value; },
    set firstImport(value) { firstImport = value; },
    next(days, date, badgeKeys = []) {
      response = { updated: true, awarded_badges: badgeKeys,
        profile: { id: user, streak_days: days, total_days: days, last_checkin: date } };
      duplicate = false;
    },
    async rpc(name, args) {
      calls.push({ name, args: plain(args) });
      assert.equal(args.p_user_id, user, "RPC crossed account boundaries");
      if (name === "record_bible_reflection_progress_with_receipts") {
        assert.ok(response, "Missing explicit progress response fixture");
        assert.equal(args.p_date, response.profile.last_checkin);
        if (duplicate) return { data: { ...response, updated: false, awarded_badges: [] }, error: null };
        duplicate = true;
        const { streak_days: days, last_checkin: date } = response.profile;
        for (const itemKey of response.awarded_badges) seed({ date, days, itemKey });
        if (days <= 300) {
          if (days % 100 === 0) seed({ date, days, itemKey: "map_complete" });
          else seed({ date, days, itemKey: "action" });
        }
        return { data: plain(response), error: null };
      }
      assert.ok(["import_reflection_reward_presentations", "acknowledge_reflection_reward_presentations"].includes(name), `Unexpected write RPC: ${name}`);
      if (offline) return { error: new Error("offline fixture") };
      if (name === "import_reflection_reward_presentations") {
        if (firstImport) { const barrier = firstImport; firstImport = null; await barrier(); }
        args.p_receipts.forEach(seed);
      } else {
        for (const receipt of args.p_receipts) {
          const row = rows.get(rowKey(receipt));
          if (row) row.acknowledged_at = "acknowledged fixture";
        }
      }
      return { data: null, error: null };
    },
    from(table) {
      assert.equal(table, "reflection_reward_presentations", "Receipt read targeted a progress/award table");
      const filters = []; const query = {
        select() { return query; },
        eq(key, value) { filters.push([key, value]); return query; },
        is(key, value) { filters.push([key, value]); return query; },
        async order() {
          if (offline) return { data: null, error: new Error("offline fixture") };
          return { data: [...rows.values()].filter(row => filters.every(([key, value]) => row[key] === value)), error: null };
        },
      };
      return query;
    },
  };
  return api;
}

async function main() {
  for (let index = 0; index < fruits.length; index++) {
    const day = (index + 1) * 100; const user = `fruit-milestone-${day}`; const date = "2026-12-04";
    const backend = fixtureBackend(user); const key = `fruit_badge_${index}`;
    backend.next(day, date, [key]);
    const result = await progress.recordBibleReflectionProgress(backend, user, date);
    assert.deepEqual(plain(result.awardedBadges), [key]);
    assert.equal(result.updated, true);
    assert.equal(result.profile.streak_days, day);
    const pending = await receipts.readPendingRewardPresentations(backend, user);
    const expected = day <= 300 || day === 500 ? [key, "map_complete"] : day === 400 ? [key, "action"] : [key];
    assert.deepEqual(plain(pending).map(item => item.itemKey).sort(), expected.sort(), `Wrong ${day}-day presentations`);
    const markup = renderToStaticMarkup(React.createElement(GardenUpdatePopupView, {
      show: true, type: "badge", streakDays: day, badgeIndex: index, lang: "ko", onClose() {},
    }));
    assert.ok(markup.includes(fruits[index][1]) && markup.includes(fruits[index][2]), `Wrong fruit popup for ${day} days`);
    assert.ok(markup.includes(String(day)), `Popup lost its earned ${day}-day snapshot`);
    assert.ok(fs.existsSync(path.join(root, "public", `badge_${fruits[index][0]}.webp`)), `Missing earned fruit image for ${day}`);
    const again = await progress.recordBibleReflectionProgress(backend, user, date);
    assert.equal(again.updated, false);
    assert.deepEqual(plain(again.awardedBadges), []);
    assert.equal((await receipts.readPendingRewardPresentations(backend, user)).length, pending.length);
    await receipts.acknowledgeRewardPresentations(backend, user, pending);
    await progress.recordBibleReflectionProgress(backend, user, date);
    assert.equal((await receipts.readPendingRewardPresentations(backend, user)).length, 0, "Duplicate completion replayed a closed milestone");
    assert.equal(progress.readPendingAwardedBadges(user, date).length, 0);
    assert.ok(events.some(event => event.type === receipts.REWARD_PRESENTATIONS_EVENT && event.detail.userId === user));
    assert.ok(backend.calls.every(call => !/^award_|wallet|heart/.test(call.name)), "Presentation changed reward amounts");
  }

  // Closing a Galilee popup offline is durable even before SQL 186 is installed.
  const user = "sql165-offline-close"; const backend = fixtureBackend(user); const date = "2026-12-04";
  backend.next(401, date);
  await progress.recordBibleReflectionProgress(backend, user, date);
  backend.offline = true;
  const pending = await receipts.readPendingRewardPresentations(backend, user);
  assert.deepEqual(plain(pending).map(item => item.itemKey).sort(), ["action", "stage"]);
  await receipts.acknowledgeRewardPresentations(backend, user, pending);
  assert.equal(receipts.readLocalPendingRewardPresentations(user).length, 0);
  backend.offline = false;
  assert.equal((await receipts.readPendingRewardPresentations(backend, user)).length, 0, "Offline close replayed after reconnect");
  assert.equal(receipts.readLocalPendingRewardPresentations("other-account").length, 0);

  // In-flight imports must keep the earned 400-day badge and newest 401-day action.
  const racedUser = "sql165-race"; const raced = fixtureBackend(racedUser);
  let startImport; const started = new Promise(resolve => { startImport = resolve; });
  let finishImport; const release = new Promise(resolve => { finishImport = resolve; });
  raced.firstImport = async () => { startImport(); await release; };
  raced.next(400, "2026-12-04", ["fruit_badge_3"]);
  await progress.recordBibleReflectionProgress(raced, racedUser, "2026-12-04");
  const firstRead = receipts.readPendingRewardPresentations(raced, racedUser);
  await started;
  raced.next(401, "2026-12-05");
  await progress.recordBibleReflectionProgress(raced, racedUser, "2026-12-05");
  const secondRead = receipts.readPendingRewardPresentations(raced, racedUser);
  finishImport();
  await firstRead;
  const combined = plain(await secondRead);
  assert.deepEqual(combined.map(item => item.itemKey).sort(), ["action", "fruit_badge_3", "stage"]);
  assert.equal(combined.find(item => item.itemKey === "action").days, 401);
  assert.equal(combined.find(item => item.itemKey === "fruit_badge_3").days, 400);

  // Only a missing receipt wrapper permits the old progress RPC fallback.
  const fallbackCalls = []; const fallbackUser = "missing-wrapper";
  const fallback = { async rpc(name, args) {
    fallbackCalls.push(name);
    if (name === "record_bible_reflection_progress_with_receipts") return { data: null, error: { code: "PGRST202", message: "record_bible_reflection_progress_with_receipts not found" } };
    return { data: { updated: true, awarded_badges: ["fruit_badge_3"], profile: { id: fallbackUser, streak_days: 400, last_checkin: date } }, error: null };
  } };
  await progress.recordBibleReflectionProgress(fallback, fallbackUser, date);
  assert.deepEqual(fallbackCalls, ["record_bible_reflection_progress_with_receipts", "record_bible_reflection_progress"]);
  assert.deepEqual(plain(receipts.readLocalPendingRewardPresentations(fallbackUser)).map(item => item.itemKey).sort(), ["action", "fruit_badge_3"]);
  const failureCalls = [];
  await assert.rejects(() => progress.recordBibleReflectionProgress({ async rpc(name) {
    failureCalls.push(name); return { data: null, error: new Error("real database error") };
  } }, "failed-completion", date), /real database error/);
  assert.deepEqual(failureCalls, ["record_bible_reflection_progress_with_receipts"]);
  assert.equal(receipts.readLocalPendingRewardPresentations("failed-completion").length, 0);

  // Inspect the real Home queue boundary: badges are resolved before map notices/actions.
  const home = fs.readFileSync(path.join(root, "app/page.tsx"), "utf8");
  const badgeLoop = home.indexOf("for (let index = 0; index < 9; index++)");
  const stageNotice = home.indexOf('const stage = takeRewardReceipt(candidate => candidate.itemKey === "stage")');
  const gate = home.indexOf("if (showNextProgressPopup() || badgePopup || gardenPopup.show) return;");
  const mapNotice = home.indexOf('const notice = takeRewardReceipt(candidate => candidate.itemKey === "map_start" || candidate.itemKey === "map_complete")');
  const action = home.indexOf('const action = takeRewardReceipt(candidate => candidate.itemKey === "action")');
  assert.ok(badgeLoop > 0 && badgeLoop < stageNotice && gate > stageNotice && mapNotice > gate && action > mapNotice);
  assert.ok(home.includes("streakDays={gardenPopup.receipt?.days ?? rewardMapDisplayDays}"), "Earned badge popup uses a newer day instead of its receipt");
  console.log("PASS: all nine 100–900 fruit milestones flow through the real progress callback, retained badge images and real popup view; duplicate confirmations stay closed.");
  console.log("PASS: SQL 165 compatible 301–500 outbox, offline close/reconnect, concurrent 400→401 recovery, account boundaries and missing-wrapper-only fallback. RPC fixtures only; no live award or database write.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
