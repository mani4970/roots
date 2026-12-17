/* Offline. Run the actual reminder against an in-memory unique key and mock browser. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { PostgrestClient } = require("@supabase/postgrest-js");
const { ROOT, USER, environment, ts } = require("./test-advent-calendar-recovery.cjs");

const advent = environment().loadFresh();
function compile(name) {
  const file = path.join(ROOT, "lib", name + ".ts");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new vm.Script(`(function(require,exports){${code}\n})`, { filename: file });
}
const modules = ["useAdventGiftReminder", "userCampaignImpressions", "clientStorage"].map(compile);
const today = "2026-12-17";

function device(db = new Set()) {
  const local = new Map(), timers = new Map(), calls = [];
  let effect, cleanup, dependencies, shown = "", id = 0;
  const skipped = { current: "" };
  const doc = { visibilityState: "visible", querySelector: () => null };
  const browser = {
    localStorage: { getItem: key => local.get(key), setItem: (key, value) => local.set(key, value) },
    setTimeout(fn) { timers.set(++id, fn); return id; },
    clearTimeout(key) { timers.delete(key); },
  };
  const options = { userId: USER, date: today, visit: 0, ready: true, blocked: false, hasUnopened: true };
  const env = { doc, options, calls, local, date: today, failure: false, onRequest: null };
  const client = new PostgrestClient("https://offline.invalid", {
    fetch: async (url, init) => {
      const row = JSON.parse(init.body);
      const key = row.user_id + ":" + row.campaign_key;
      calls.push({ url: new URL(url), init, row });
      if (env.failure) return Response.json({ message: "offline" }, { status: 403 });
      const duplicate = db.has(key);
      db.add(key);
      env.onRequest?.();
      return Response.json(duplicate ? [] : [{ campaign_key: row.campaign_key }], { status: 201 });
    },
  });
  const sandbox = vm.createContext({ window: browser, document: doc, AbortController });
  const deps = {
    react: {
      useRef: () => skipped, useState: () => [shown, value => { shown = value; }],
      useEffect(fn, next) {
        if (dependencies && next.every((value, i) => value === dependencies[i])) return;
        dependencies = next;
        effect = fn;
      },
    },
    "@/lib/adventCalendar": advent, "@/lib/date": { getLocalDateString: () => env.date },
    "@/lib/supabase": { createClient: () => client },
    "@/lib/userCampaignImpressions": {}, "@/lib/clientStorage": {},
  };
  const hook = {};
  [hook, deps["@/lib/userCampaignImpressions"], deps["@/lib/clientStorage"]].forEach((exports, i) =>
    modules[i].runInContext(sandbox)(name => deps[name], exports));
  env.render = (update = {}) => {
    const view = hook.useAdventGiftReminder(Object.assign(options, update));
    if (effect) { cleanup?.(); cleanup = effect(); effect = null; }
    return view;
  };
  env.enter = async update => {
    env.render(update);
    for (const [key, fn] of [...timers]) { timers.delete(key); await fn(); }
    return env.render().visible;
  };
  return env;
}

async function run() {
  const db = new Set(), a = device(db), b = device(db);
  const seen = await Promise.all([a.enter(), b.enter()]);
  assert.equal(seen.filter(Boolean).length, 1);
  assert.deepEqual([...db], [USER + ":advent_2026_unopened_" + today]);
  for (const d of [a, b]) {
    const [{ url, init }] = d.calls;
    assert.equal(url.pathname, "/user_campaign_impressions");
    assert.equal(init.method, "POST");
    assert.equal(url.searchParams.get("on_conflict"), "user_id,campaign_key");
    assert.match(new Headers(init.headers).get("prefer"), /resolution=ignore-duplicates/);
    d.render().dismiss();
    assert.equal(await d.enter({ visit: 1 }), false);
    assert.equal(d.calls.length, 1);
  }
  assert.equal(await device(db).enter(), false);
  assert.equal(await a.enter({ userId: "another-account" }), true);
  a.date = "2026-12-18";
  assert.equal(await a.enter({ date: a.date, userId: USER }), true);
  for (const [date, eligible] of [["2026-11-30", false], ["2026-12-01", true],
    ["2026-12-24", true], ["2026-12-25", false], ["2027-12-17", false]]) {
    const d = device(); d.date = date;
    assert.equal(await d.enter({ date }), eligible);
    assert.equal(d.calls.length, Number(eligible));
  }
  for (const options of [{ userId: null }, { ready: false }, { hasUnopened: false }, { blocked: true }]) {
    const d = device();
    assert.equal(await d.enter(options), false);
    assert.equal(d.calls.length, 0);
  }
  const busy = device();
  busy.render({ blocked: true });
  assert.equal(await busy.enter({ blocked: false }), false);
  assert.equal(await busy.enter({ visit: 1 }), true);
  const hidden = device();
  hidden.doc.visibilityState = "hidden";
  assert.equal(await hidden.enter(), false);
  assert.equal(hidden.calls.length, 0);
  const failed = device();
  failed.failure = true;
  assert.equal(await failed.enter(), false);
  assert.equal(failed.local.size, 0);
  failed.failure = false;
  assert.equal(await failed.enter({ visit: 1 }), true);
  for (const change of [d => d.render({ userId: null }), d => d.render({ blocked: true }),
    d => { d.date = "2026-12-25"; }, d => { d.doc.visibilityState = "hidden"; },
    d => { d.doc.querySelector = () => ({}); }]) {
    const d = device();
    d.onRequest = () => change(d);
    assert.equal(await d.enter(), false);
    assert.equal(d.calls.length, 1);
  }
  console.log("PASS Advent reminder: account/day uniqueness, concurrent devices, visit gates, dates and late responses. Offline.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
