/* Exercise receipt persistence and recovery without a browser account or database. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");

const values = new Map();
const storage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: key => values.delete(key),
  key: index => [...values.keys()][index] ?? null,
  get length() { return values.size; },
};
const context = vm.createContext({
  console, Map, Set, Date, JSON, Number, String, Array, Promise,
  window: { localStorage: storage, dispatchEvent() {} },
  CustomEvent: class CustomEvent { constructor(type, options) { this.type = type; this.detail = options?.detail; } },
});
const cache = new Map();
function load(relative) {
  const file = path.resolve(root, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const module = { exports: {} }; cache.set(file, module);
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const requireLocal = name => {
    if (name === "@/lib/clientStorage") return {
      storageGet: key => storage.getItem(key), storageSet: (key, value) => storage.setItem(key, value),
      storageRemove: key => storage.removeItem(key),
    };
    assert.ok(name.startsWith("@/lib/") || name.startsWith("."), `Unexpected runtime dependency: ${name}`);
    return load(name.startsWith("@/") ? `${name.slice(2)}.ts` : path.relative(root, path.resolve(path.dirname(file), name + ".ts")));
  };
  vm.runInContext(`(function(require,module,exports){${code}\n})`, context, { filename: file })(requireLocal, module, module.exports);
  return module.exports;
}
const m = load("lib/rewardPresentationReceipts.ts");
const { GALILEE_STAGES } = load("lib/galileeJourney.ts");
const plain = value => JSON.parse(JSON.stringify(value));
const receiptKeys = user => [...m.readLocalPendingRewardPresentations(user)].map(r => r.itemKey).sort();
const date = "2026-12-04";
const badgeKeys = ["fruit_badge_3", "invalid_badge"];

// Published pre-Galilee contract, checked through public persistence APIs.
const nehemiahStarts = new Set([8, 11, 16, 19, 31, 41, 51, 61, 70, 71, 81, 91]);
function oldKeys(days) {
  const keys = ["fruit_badge_3"];
  if (days % 100 === 0) keys.push("map_complete");
  else { keys.push("action"); if (days === 101 || days === 201) keys.push("map_start"); }
  const day = ((days - 1) % 100) + 1;
  if (days <= 200 ? day > 1 && day % 10 === 1 : nehemiahStarts.has(day)) keys.push("stage");
  return keys.sort();
}
for (let day = 1; day <= 300; day++) {
  for (const [label, preserve] of [["local", m.preserveLocalRewardPresentation], ["server", m.preserveServerRewardPresentation]]) {
    const user = `legacy-${label}-${day}`;
    preserve(user, date, day, badgeKeys);
    assert.deepEqual(receiptKeys(user), oldKeys(day), `Existing ${label} day ${day} changed`);
  }
}
const boundaryCases = [
  [301, ["action", "map_start"]], [307, ["action"]], [308, ["action", "stage"]],
  [324, ["action"]], [325, ["action", "stage"]], [400, ["action"]],
  [401, ["action", "stage"]], [493, ["action", "stage"]], [499, ["action"]],
  [500, ["map_complete"]], [501, []],
];
for (const [day, expected] of boundaryCases) {
  for (const [label, preserve] of [["local", m.preserveLocalRewardPresentation], ["server", m.preserveServerRewardPresentation]]) {
    const user = `galilee-${label}-${day}`;
    preserve(user, date, day, []);
    assert.deepEqual(receiptKeys(user), expected, `Unexpected ${label} boundary ${day}`);
  }
}
for (const day of [400, 500]) {
  const user = `milestone-${day}`;
  m.preserveServerRewardPresentation(user, date, day, [day === 400 ? "fruit_badge_3" : "fruit_badge_4"]);
  assert.deepEqual(receiptKeys(user), [day === 400 ? "action" : "map_complete", day === 400 ? "fruit_badge_3" : "fruit_badge_4"].sort());
}

function database() {
  const rows = new Map(); const calls = []; let failImport = false;
  const key = (user, receipt) => `${user}:${receipt.date}:${receipt.itemKey}`;
  const api = {
    rows, calls, set failImport(value) { failImport = value; },
    async rpc(name, args) {
      calls.push({ name, args: plain(args) });
      assert.ok(["import_reflection_reward_presentations", "acknowledge_reflection_reward_presentations"].includes(name), `Presentation attempted a progress or award RPC: ${name}`);
      if (name === "import_reflection_reward_presentations") {
        if (failImport) return { error: new Error("offline") };
        for (const receipt of args.p_receipts) {
          const id = key(args.p_user_id, receipt);
          if (!rows.has(id)) rows.set(id, { user_id: args.p_user_id, completion_date: receipt.date, streak_days: receipt.days, item_key: receipt.itemKey, acknowledged_at: null, superseded_at: null });
        }
      } else {
        for (const receipt of args.p_receipts) {
          const row = rows.get(key(args.p_user_id, receipt));
          if (row) row.acknowledged_at = date;
        }
      }
      return { error: null };
    },
    from(table) {
      assert.equal(table, "reflection_reward_presentations");
      const filters = [];
      const query = {
        select() { return query; }, eq(k, value) { filters.push([k, value]); return query; },
        is(k, value) { filters.push([k, value]); return query; },
        async order() { return { data: [...rows.values()].filter(r => filters.every(([k, value]) => r[k] === value)), error: null }; },
      };
      return query;
    },
  };
  return api;
}

async function main() {
  // SQL 165 has no 301+ server rows. New receipts must remain in the outbox
  // until a successful import; a failed network read cannot erase them.
  const db = database(); const user = "rolling-sql-165";
  m.preserveServerRewardPresentation(user, date, 308, []);
  m.preserveServerRewardPresentation(user, date, 308, []);
  const localKey = `${m.REWARD_PRESENTATIONS_STORAGE_PREFIX}${user}`;
  assert.equal(JSON.parse(storage.getItem(localKey)).pending.length, 2);
  db.failImport = true;
  assert.deepEqual(plain(await m.readPendingRewardPresentations(db, user)).map(r => r.itemKey).sort(), ["action", "stage"]);
  assert.equal(JSON.parse(storage.getItem(localKey)).pending.length, 2, "Offline import erased pending receipts");
  db.failImport = false;
  const pending = await m.readPendingRewardPresentations(db, user);
  assert.equal(db.rows.size, 2);
  assert.equal(JSON.parse(storage.getItem(localKey)).pending.length, 0);
  assert.deepEqual(plain(pending).map(r => r.itemKey).sort(), ["action", "stage"]);
  await m.acknowledgeRewardPresentations(db, user, pending);
  m.preserveServerRewardPresentation(user, date, 308, []);
  assert.equal(m.readLocalPendingRewardPresentations(user).length, 0, "A duplicate completion replayed acknowledged UI");
  assert.equal((await m.readPendingRewardPresentations(db, user)).length, 0);
  assert.equal(storage.getItem("galilee_stage_shown_308"), "true");
  assert.equal(storage.getItem("nehemiah_stage_shown_308"), null);
  assert.equal(m.getRewardPresentationStageStorageKey(211), "nehemiah_stage_shown_211");
  assert.equal(m.getRewardPresentationStageStorageKey(11), "garden_shown_11");
  assert.equal(m.readLocalPendingRewardPresentations("other-account").length, 0);

  // An old profile alone must not manufacture a newly introduced popup.
  for (const day of [301, 308, 400, 401, 500]) {
    const owner = `no-backfill-${day}`; const empty = database();
    await m.migrateLegacyRewardPresentations(empty, owner, { id: owner, streak_days: day, last_checkin: date });
    assert.equal(m.readLocalPendingRewardPresentations(owner).length, 0);
    assert.equal(empty.rows.size, 0);
  }
  const owner = "legacy-pending-301"; const legacyDb = database();
  const marker = `qt_completion_pending_watering_${owner}_${date}`;
  storage.setItem(marker, "true");
  await m.migrateLegacyRewardPresentations(legacyDb, owner, { id: owner, streak_days: 301, last_checkin: date });
  assert.deepEqual(receiptKeys(owner), ["action", "map_start"]);
  assert.equal(storage.getItem(marker), null);

  const sql = fs.readFileSync(path.join(root, "supabase/186_galilee_reward_presentations_2_2.sql"), "utf8");
  const sqlStages = sql.match(/if v_days in \((308,[\s\S]*?)\) then/)[1].split(",").map(n => Number(n.trim()));
  assert.deepEqual(sqlStages, [...GALILEE_STAGES].map(s => s.start).filter(day => day > 301 && day < 500), "Client and SQL scene boundaries differ");
  assert.equal((sql.match(/create or replace function/gi) ?? []).length, 1);
  assert.ok(sql.includes("security invoker") && sql.includes("set search_path = ''"));
  assert.equal((sql.match(/v_result := public\.record_bible_reflection_progress\(p_user_id, p_date\)/g) ?? []).length, 1);
  assert.ok(sql.includes("if coalesce((v_result ->> 'updated')::boolean, false) then"));
  assert.ok(!/update\s+public\.profiles|insert\s+into\s+public\.profiles|create\s+table|create\s+policy/i.test(sql));
  assert.ok(!/create or replace function public\.record_bible_reflection_progress\(/i.test(sql));
  const previousSql = fs.readFileSync(path.join(root, "supabase/165_reflection_reward_presentations_2_2.sql"), "utf8");
  const wrapperStart = "create or replace function public.record_bible_reflection_progress_with_receipts(";
  const oldWrapper = previousSql.slice(previousSql.indexOf(wrapperStart), previousSql.indexOf("create or replace function public.acknowledge_reflection_reward_presentations(" )).trim();
  const newWrapper = sql.slice(sql.indexOf(wrapperStart), sql.indexOf("-- Keep the existing invoker/authenticated-only boundary")).trim();
  const oldTail = oldWrapper.indexOf("    end if;\n    select coalesce(jsonb_agg");
  const newBranch = newWrapper.indexOf("    elsif v_days between 301 and 500 then");
  const newTail = newWrapper.indexOf("    select coalesce(jsonb_agg");
  assert.ok(oldTail > 0 && newBranch > 0 && newTail > newBranch);
  assert.equal(newWrapper.slice(0, newBranch), oldWrapper.slice(0, oldTail), "SQL 165 completion and pre-301 receipt logic changed");
  assert.equal(newWrapper.slice(newTail), oldWrapper.slice(oldTail + "    end if;\n".length), "SQL import or returned progress response changed");
  console.log("PASS: all 600 pre-301 persistence cases unchanged; Galilee boundaries, 400/500 badges, offline outbox, import retry, duplicate acknowledgement and no profile backfill.");
  console.log("PASS: SQL 186 matches all 28 intermediate scene boundaries and replaces only the authenticated invoker presentation wrapper; no database was contacted.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
