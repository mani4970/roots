/* Run with node scripts/test-personal-challenge-january-2027.cjs.
 * Uses the app's completion code with a local clock, in-memory storage and fake RPCs.
 * No accounts, network, SQL execution or production credentials are required.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const read = file => fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
const store = new Map();
const localStorage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
  removeItem: key => store.delete(key),
};
let time;
const at = local => { time = Date.parse(local); };
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [time])); }
  static now() { return time; }
}

const modules = new Map();
function load(name) {
  if (modules.has(name)) return modules.get(name);
  assert.match(name, /^@\/lib\/\w+$/);
  const file = name.slice(2) + ".ts";
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require: load, window: { localStorage }, Date: Clock,
    AbortController, setTimeout, clearTimeout, console,
  }, { filename: file });
  modules.set(name, exports);
  return exports;
}

const challenge = load("@/lib/personalReflectionChallenges");
const { getPersonalCampaignText } = load("@/lib/personalReflectionChallengeText");
const jan = challenge.JANUARY_PERSONAL_CHALLENGE;
const nov = challenge.NOVEMBER_PERSONAL_CHALLENGE_ID;
const uuid = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const user = uuid(101);

function checkCopy() {
  const sql = read("supabase/194_personal_reflection_challenge_january_2027_2_2.sql");
  for (const value of [jan.id, "2026-12-28", jan.startDate, jan.endDate, jan.badgeImagePath,
    "말씀으로 여는 새해", "새해 첫 결단"]) assert.ok(sql.includes("'" + value + "'"), value);
  const badge = fs.readFileSync(path.resolve(__dirname, "../public" + jan.badgeImagePath));
  assert.equal(badge.subarray(8, 12).toString(), "WEBP");
  assert.equal(jan.requiredDays, 10);
  const ko = getPersonalCampaignText("ko", jan.id);
  assert.equal(ko.title, "말씀으로 여는 새해");
  assert.equal(ko.badgeName, "새해 첫 결단");
  assert.equal(ko.period, "2027년 1월 1일 ~ 10일");
  assert.equal(ko.ruleFor(10), "10일간 매일 묵상 완료 시,");
  assert.equal(ko.rewardFor(30), "스페셜 배지와 하트 30개가 지급됩니다!");
  assert.equal(ko.detailsPeriod, "2027년 1월 1일-10일");
  assert.equal(ko.awarded(30), "스페셜 배지와 하트 30개를 선물 받았어요!");
  for (const lang of ["ko", "en", "de", "fr", "es"]) {
    const current = getPersonalCampaignText(lang, jan.id);
    const previous = getPersonalCampaignText(lang, nov);
    assert.notEqual(current.title, previous.title);
    assert.notEqual(current.badgeName, previous.badgeName);
    assert.equal(current.rewardIntro, undefined);
    assert.equal(previous.detailsPeriod, undefined);
    assert.equal(current.detailsPeriod, lang === "ko" ? "2027년 1월 1일-10일" : current.period);
    assert.ok(current.period.includes("2027") && current.rule.includes("10"));
    assert.ok(current.awarded(30).includes("30"));
  }
  assert.equal(getPersonalCampaignText("ko", nov).badgeName, "감사의 편지");
  assert.equal(getPersonalCampaignText("ko", "other"), undefined);
}

async function checkDates(zone) {
  process.env.TZ = zone;
  const capture = date => challenge.capturePersonalChallengeCompletion(user, date);
  const record = challenge.recordPersonalChallengeReflectionCompletedBestEffort;
  const sent = [];
  let retry = false;
  const client = {
    async rpc(name, params) {
      sent.push({ name, ...params });
      return { data: retry ? { recorded: false, reason: "owner_changed" } : { recorded: true } };
    },
  };
  for (const date of ["2026-11-20", "2026-12-28", "2026-12-31", "2027-01-11"]) {
    at(date + "T12:00:00");
    assert.equal(capture(date), null);
    assert.equal(await record(client, user, date, uuid(1)), false);
  }
  assert.equal(sent.length, 0);
  at("2026-11-09T12:00:00");
  assert.ok(capture("2026-11-09"));
  at("2027-01-02T00:00:00");
  assert.equal(capture("2027-01-01"), null);
  assert.equal(await record(client, user, "2027-01-01", uuid(1)), false);

  const firstId = zone === "Europe/Berlin" ? 1000 : 2000;
  for (let day = 1; day <= 10; day++) {
    const date = "2027-01-" + String(day).padStart(2, "0");
    at(date + (day === 10 ? "T23:59:59.999" : "T00:00:00"));
    const proof = capture(date);
    assert.ok(proof);
    const recordId = uuid(firstId + day);
    if (day === 10) {
      // Saving finished after midnight; replay must keep the original day and offset.
      at("2027-01-11T00:00:01");
      retry = true;
      assert.equal(await record(client, user, date, recordId, proof), false);
      retry = false;
      await challenge.flushPersonalChallengeCompletions(client, user);
    }
    assert.equal(await record(client, user, date, recordId, proof), true);
    assert.equal(await record(client, user, date, recordId, proof), true);
    assert.deepEqual(sent.at(-1), {
      name: "record_personal_challenge_completion", p_completion_date: date,
      p_qt_record_id: recordId, p_expected_user_id: user,
      p_utc_offset_minutes: new Date(time).getTimezoneOffset(),
    });
  }
  assert.equal(sent.length, 11); // 10 dates plus one retry
  assert.equal(new Set(sent.map(row => row.p_completion_date)).size, 10);
}

(async () => {
  checkCopy();
  for (const zone of ["Europe/Berlin", "America/Los_Angeles"]) await checkDates(zone);
  console.log("PASS January 2027: 5 languages, November isolation, local dates, duplicates, midnight retry");
})().catch(error => { console.error(error); process.exitCode = 1; });
