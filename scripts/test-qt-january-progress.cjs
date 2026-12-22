/* node scripts/test-qt-january-progress.cjs — local dates, existing completion proof and read-only RPC fixtures. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
let now;
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
}
const at = date => { now = Date.parse(date + "T12:00:00"); };
const storage = new Map(), modules = new Map();
const localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
function load(name) {
  if (modules.has(name)) return modules.get(name);
  assert.match(name, /^@\/lib\/\w+$/);
  const filename = path.resolve(__dirname, "..", name.slice(2) + ".ts");
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require: load, window: { localStorage }, Date: Clock, setTimeout, clearTimeout, AbortController, console,
  }, { filename });
  modules.set(name, exports);
  return exports;
}
const { readQtJanuaryProgress: read } = load("@/lib/qtJanuaryProgress");
const { JANUARY_PERSONAL_CHALLENGE: campaign, recordPersonalChallengeReflectionCompletedBestEffort: record } =
  load("@/lib/personalReflectionChallenges");
const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const dateFor = day => "2027-01-" + String(day).padStart(2, "0");
const user = uuid(200);
function proof(day) { return { userId: user, date: dateFor(day), qtRecordId: uuid(day) }; }
const active = () => true;
const tick = () => new Promise(resolve => setImmediate(resolve));
const reads = [], writes = [];
let overrides = {};
const client = { async rpc(name, { p_today: date }) {
  assert.equal(name, "get_personal_challenge_status");
  reads.push(date);
  const days = Number(date.slice(-2));
  return { data: {
    has_challenge: true, challenge_id: campaign.id, start_date: campaign.startDate, end_date: campaign.endDate,
    required_days: 10, today_completed: true, completed_days: days, consecutive_days: days,
    completed_dates: Array.from({length: days}, (_, i) => dateFor(i+1)),
    status: days === 10 ? "completed" : "active", is_complete: days === 10, ...overrides,
  }};
}};
async function run() {
  for (let day = 1; day <= 10; day++) {
    const item = proof(day);
    at(item.date);
    let finish;
    const writer = { async rpc(name, params) {
      writes.push(name);
      assert.equal(name, "record_personal_challenge_completion");
      assert.equal(params.p_qt_record_id, item.qtRecordId);
      assert.equal(params.p_completion_date, item.date);
      return new Promise(resolve => {finish = resolve;});
    }};
    const saved = record(writer, user, item.date, item.qtRecordId);
    const display = read(client, item, active);
    await tick();
    assert.equal(reads.length, day - 1); // No status read while the proof is unconfirmed.
    finish({ data: { recorded: true } });
    assert.equal(await saved, true);
    assert.equal(await display, day);
    assert.equal(reads.at(-1), item.date);
    assert.equal(writes.length, day);
  }
  for (const item of [proof(9), proof(11), { ...proof(10), qtRecordId: uuid(222) },
    { ...proof(10), userId: uuid(333) }, { ...proof(10), date: "2026-12-31" }]) {
    assert.equal(await read(client, item, active), null);
  }
  assert.equal(reads.length, 10);
  for (overrides of [{ has_challenge: false }, { challenge_id: "different" }, { has_missed_day: true },
    { today_completed: false }, { required_days: 9 }, { completed_days: 9 }, { consecutive_days: 9 },
    { completed_dates: Array(10).fill(dateFor(10)) }, { is_complete: false }, { awarded: true }]) {
    assert.equal(await read(client, proof(10), active), null);
  }
  overrides = {};
  let current = true;
  const changedOwner = { async rpc(...args) { current = false; return client.rpc(...args); } };
  assert.equal(await read(changedOwner, proof(10), () => current), null);
  const midnight = { async rpc(...args) { at(dateFor(11)); return client.rpc(...args); } };
  assert.equal(await read(midnight, proof(10), active), null);
  const count = reads.length;
  assert.equal(await read(client, proof(11), active), null);
  assert.equal(reads.length, count);
  assert.equal(writes.length, 10);
  console.log("PASS January progress 1–10, proof ordering, owner/record/date isolation, missed days, malformed response, midnight, no grants");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
