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

const campaign = "advent_2026_unopened_" + today;
const localKey = "roots_campaign_seen_" + campaign + "_" + USER;
const settle = () => new Promise(resolve => setImmediate(resolve));
const server = () => ({ receipts: new Set(), leases: new Map(), now: 0 });

function device(db = server(), local = new Map()) {
  const timers = new Map(), frames = new Map(), hooks = [], events = new Map();
  let cursor, effects, id = 0;
  const options = { userId: USER, date: today, visit: 0, ready: true, blocked: false, welcomeBack: false, hasUnopened: true };
  const env = { db, local, calls: [], date: today, covered: false, mounted: true, failure: "", onRequest: null };
  const dialog = {
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 300, height: 360 }),
    contains: node => node === dialog,
  };
  const content = {
    isConnected: true, getClientRects: () => [1], closest: () => dialog,
    checkVisibility: () => !env.transparent,
  };
  const doc = env.doc = {
    visibilityState: "visible", querySelector: () => null,
    elementFromPoint: () => env.covered ? {} : dialog,
  };
  const browser = {
    localStorage: { getItem: key => local.get(key), setItem: (key, value) => local.set(key, value) },
    setTimeout(fn, delay) { timers.set(++id, { fn, delay }); return id; },
    clearTimeout(key) { timers.delete(key); },
    addEventListener(name, fn) { events.set(name, fn); },
    removeEventListener(name) { events.delete(name); },
  };
  const client = new PostgrestClient("https://offline.invalid", {
    fetch: async (target, init) => {
      const row = JSON.parse(init.body), url = new URL(target);
      env.calls.push({ url, init, row });
      if (env.failure === url.pathname) return Response.json({ message: "offline" }, { status: 403 });
      if (url.pathname === "/rpc/reserve_advent_reminder_2026") {
        const user = row.p_expected_user_id;
        const key = user + ":advent_2026_unopened_" + row.p_local_date;
        if (db.receipts.has(key)) return Response.json("seen");
        if (db.leases.get(user) > db.now) return Response.json("busy");
        db.leases.set(user, db.now + 12_000);
        env.onRequest?.();
        return Response.json(env.result ?? "reserved");
      }
      if (url.pathname !== "/user_campaign_impressions") throw Error("Unexpected request");
      db.receipts.add(row.user_id + ":" + row.campaign_key);
      return new Response(null, { status: 201 });
    },
  });
  const sandbox = vm.createContext({
    window: browser, document: doc, AbortController,
    Date: class extends Date { static now() { return db.now; } },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
  });
  const deps = {
    react: {
      useRef(initial) { return hooks[cursor++] ??= { current: initial }; },
      useState(initial) {
        const slot = hooks[cursor++] ??= { value: initial };
        return [slot.value, value => { slot.value = value; }];
      },
      useEffect(fn, next) {
        const slot = hooks[cursor++] ??= {};
        if (slot.deps && next.every((value, i) => value === slot.deps[i])) return;
        slot.deps = next;
        effects.push(() => { slot.cleanup?.(); slot.cleanup = fn(); });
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
    cursor = 0; effects = [];
    const view = hook.useAdventGiftReminder(Object.assign(options, update));
    view.reminderRef.current = view.visible && env.mounted ? content : null;
    effects.forEach(run => run());
    return view;
  };
  env.fire = async delay => {
    for (const [key, timer] of [...timers]) {
      if (timer.delay !== delay) continue;
      timers.delete(key);
      await timer.fn();
    }
    await settle();
    return env.render().visible;
  };
  env.enter = update => { env.render(update); return env.fire(350); };
  env.paint = async (count = 2) => {
    for (let i = 0; i < count; ++i) {
      for (const [key, fn] of [...frames]) { frames.delete(key); fn(); }
      await settle();
      env.render();
    }
  };
  env.online = async () => { events.get("online")?.(); await settle(); };
  env.unmount = () => hooks.forEach(slot => slot.cleanup?.());
  return env;
}

function untouched(d) {
  assert.equal(d.db.receipts.size, 0);
  assert.equal(d.local.size, 0);
  assert.ok(d.calls.every(c => c.url.pathname === "/rpc/reserve_advent_reminder_2026"));
}

async function run() {
  const welcome = device();
  assert.equal(await welcome.enter({ welcomeBack: true, ready: false, blocked: true }), false);
  assert.equal(await welcome.enter({ welcomeBack: false, blocked: true }), false);
  assert.equal(welcome.calls.length, 0);
  assert.equal(await welcome.enter({ ready: true, blocked: false }), true);
  untouched(welcome);
  await welcome.paint(1);
  untouched(welcome);
  await welcome.paint(1);
  assert.equal(welcome.local.get(localKey), "true");
  assert.deepEqual([...welcome.db.receipts], [USER + ":" + campaign]);
  const [{ row: request }, { url, init, row }] = welcome.calls;
  assert.equal(request.p_expected_user_id, USER);
  assert.equal(request.p_local_date, today);
  assert.equal(request.p_utc_offset_minutes, new Date().getTimezoneOffset());
  assert.deepEqual(row, { user_id: USER, campaign_key: campaign });
  assert.equal(url.pathname, "/user_campaign_impressions");
  assert.equal(init.method, "POST");
  assert.equal(url.searchParams.get("on_conflict"), "user_id,campaign_key");
  assert.match(new Headers(init.headers).get("prefer"), /resolution=ignore-duplicates/);
  welcome.render().dismiss();
  assert.equal(await welcome.enter({ visit: 1 }), false);
  assert.equal(welcome.calls.length, 2);
  assert.equal(await device(welcome.db).enter(), false);
  assert.equal(await welcome.enter({ userId: "another-account" }), true);
  welcome.date = "2026-12-18";
  welcome.db.now += 86_400_000;
  assert.equal(await welcome.enter({ date: welcome.date, userId: USER }), true);

  for (const [date, eligible] of [["2026-11-30", false], ["2026-12-01", true],
    ["2026-12-24", true], ["2026-12-25", false], ["2027-12-17", false]]) {
    const d = device(); d.date = date;
    assert.equal(await d.enter({ date }), eligible);
    assert.equal(d.calls.length, Number(eligible));
    untouched(d);
  }
  for (const options of [{ userId: null }, { ready: false }, { hasUnopened: false }, { blocked: true }, { welcomeBack: true }]) {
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
  for (const result of ["ineligible", "unexpected", "error"]) {
    const d = device();
    if (result === "error") d.failure = "/rpc/reserve_advent_reminder_2026";
    else d.result = result;
    assert.equal(await d.enter(), false);
    untouched(d);
  }
  for (const change of [d => d.render({ userId: null }), d => d.render({ blocked: true }),
    d => d.render({ ready: false }), d => d.render({ hasUnopened: false }), d => d.render({ visit: 1 }),
    d => { d.date = "2026-12-25"; }, d => { d.doc.visibilityState = "hidden"; },
    d => { d.doc.querySelector = () => ({}); }, d => { d.db.now += 6000; }]) {
    const d = device();
    d.onRequest = () => change(d);
    assert.equal(await d.enter(), false);
    assert.equal(d.calls.length, 1);
    untouched(d);
  }
  for (const change of [d => d.unmount(), d => { d.covered = true; }, d => { d.transparent = true; },
    d => { d.mounted = false; d.render(); }, d => { d.doc.visibilityState = "hidden"; },
    d => d.render({ userId: null }), d => d.render({ ready: false }), d => { d.db.now += 12_000; },
    d => d.render({ blocked: true }), d => { d.date = "2026-12-18"; }]) {
    const d = device();
    assert.equal(await d.enter(), true);
    await d.paint(1);
    change(d);
    await d.paint(2);
    untouched(d);
  }
  for (const interrupt of [true, false]) {
    const db = server(), a = device(db), b = device(db);
    const views = await Promise.all([a.enter(), b.enter()]);
    assert.equal(views.filter(Boolean).length, 1);
    const [winner, waiting] = views[0] ? [a, b] : [b, a];
    untouched(winner); untouched(waiting);
    if (interrupt) winner.unmount();
    else await winner.paint();
    db.now += 12_100;
    assert.equal(await waiting.fire(12_100), interrupt);
    await waiting.paint();
    assert.equal(db.receipts.size, 1);
    assert.equal([...a.calls, ...b.calls].filter(c => c.url.pathname === "/user_campaign_impressions").length, 1);
  }
  const early = device();
  await early.enter();
  early.render().dismiss();
  await settle();
  assert.equal(early.db.receipts.size, 1);
  const failed = device();
  failed.failure = "/user_campaign_impressions";
  await failed.enter();
  await failed.paint();
  assert.equal(failed.local.get(localKey), "pending");
  assert.equal(failed.db.receipts.size, 0);
  failed.render().dismiss();
  await failed.fire(750);
  assert.equal(failed.calls.length, 3);
  assert.equal(await failed.enter({ visit: 1 }), false);
  failed.failure = "";
  await failed.online();
  assert.equal(failed.db.receipts.size, 1);
  assert.equal(failed.local.get(localKey), "true");
  console.log("PASS Advent reminder: welcome handoff, painted frames, account/day, competing devices, expiry, interruptions and retry. Offline.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
