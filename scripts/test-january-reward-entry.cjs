/* node scripts/test-january-reward-entry.cjs — isolated client and server receipts. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const vm = require("node:vm");
const storage = new Map();
const localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
};
const today = "2027-01-11";
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const owner = id(1), other = id(2);
const row = { award_id: id(3), challenge_id: "january-2027-new-year", reward_hearts: 30 };
const previous = { award_id: id(4), challenge_id: "november-2026-gratitude", reward_hearts: 20 };

function start() {
  const modules = new Map([["react", {}]]);
  function load(name) {
    if (modules.has(name)) return modules.get(name);
    assert.match(name, /^@\/lib\/\w+$/);
    const filename = path.resolve(__dirname, "..", name.slice(2) + ".ts");
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    });
    const exports = {};
    vm.runInNewContext(outputText, {
      exports, require: load, window: { localStorage }, AbortController, setTimeout, clearTimeout, console,
    }, { filename });
    modules.set(name, exports);
    return exports;
  }
  return { ...load("@/lib/personalReflectionChallenges"), ...load("@/lib/januaryChallengeEntry") };
}

async function run() {
  let api = start(), reads = 0, acknowledgements = 0, loseReply = true;
  const server = {
    async rpc(name, args) {
      if (name === "mark_personal_challenge_reward_seen") {
        assert.equal(args.p_expected_user_id, owner);
        assert.equal(args.p_award_id, row.award_id);
        acknowledgements++;
        return { error: loseReply ? "response lost" : null };
      }
      assert.equal(name, "sync_personal_challenge");
      assert.equal(args.p_expected_user_id, owner);
      assert.equal(args.p_today, today);
      reads++;
      return { data: { status: { has_challenge: false }, rewards: [previous, row, row] } };
    },
  };
  const sync = () => api.syncPersonalChallenge(server, owner, today);
  const [a, b] = await Promise.all([sync(), sync()]);
  assert.equal(reads, 1);
  assert.equal(a.status, null);
  assert.equal(a.rewards.length, 2);
  assert.equal(api.januaryAward(a.rewards, "2027-01-10"), null);
  assert.equal(api.needsJanuaryFirstCheck(owner, "2027-01-10"), false);
  assert.equal(api.needsJanuaryFirstCheck(owner, today), true);
  const prize = api.januaryAward(b.rewards, today);
  assert.equal(prize.awardId, row.award_id);
  assert.equal(prize.rewardHearts, 30);
  assert.equal(api.januaryAward(a.rewards, "2028-01-01").awardId, prize.awardId);
  assert.equal(api.januaryAward([a.rewards[0]], today), null);
  api = start(); // Force-close before either button. The unseen reward is still available.
  assert.equal(api.januaryAward((await sync()).rewards, today).awardId, prize.awardId);
  assert.equal(acknowledgements, 0);
  assert.equal(await api.acknowledgePersonalChallengeReward(server, owner, prize), false);
  assert.equal(api.personalChallengeRewardSeen(other, prize.awardId), false);
  loseReply = false;
  api = start();
  const after = await sync();
  assert.equal(acknowledgements, 2);
  assert.equal(api.januaryAward(after.rewards, today), null);
  assert.equal(after.rewards.length, 1);
  assert.equal(after.rewards[0].awardId, previous.award_id);
  await sync();
  assert.equal(acknowledgements, 2);
  console.log("PASS January entry: single in-flight sync, old rewards, late login, interrupted screen, lost ACK and account isolation");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
