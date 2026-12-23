/* Offline regression checks for the real Advent finish hook. No network or DB. */
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { ROOT, USER, RECORD: OTHER, ts, ok, failure } = require("./test-advent-calendar-recovery.cjs");
const settle = () => new Promise(resolve => setImmediate(resolve));

function compile(name) {
  const file = path.join(ROOT, "lib", name + ".ts");
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new vm.Script(`(function(require,exports){${code}\n})`, { filename: file });
}
const sources = ["clientStorage", "userCampaignImpressions", "useAdventFinish2026"].map(compile);

function server(reward) {
  return { reward, now: Date.parse("2026-12-25T10:00:00Z"), calls: [], credits: 0, done: false, until: 0 };
}
function makeDevice(db, storage = new Map()) {
  const slots = [], timers = new Map(), frames = new Map();
  let cursor, effects, id = 0, auth;
  const h = { db, storage, user: USER, day: "2026-12-25", allowed: true, covered: false };
  const client = {
    auth: { onAuthStateChange(fn) {
      auth = fn;
      fn("INITIAL_SESSION", { user: { id: h.user } });
      return { data: { subscription: { unsubscribe() { auth = null; } } } };
    } },
    rpc(name, args) {
      db.calls.push({ name, ...args });
      return { async abortSignal() {
        if (args.p_expected_user_id !== USER || h.user !== USER) return failure("owner_changed");
        if (name === "sync_advent_finish_2026") {
          if (args.p_present !== false) return failure("premature presentation");
          if (!db.reward) return ok(false);
          if (!db.credits) db.credits++;
          return ok(!db.done);
        }
        if (name !== "advent_finish_notice_2026" || !args.p_token) return failure("bad request");
        if (db.done) return ok("done");
        if (args.p_ack) {
          if (h.stallAck) return new Promise(() => {}); // Simulate a client ignoring abort.
          if (h.offline) return failure("offline");
          if (db.token !== args.p_token) return ok("stale");
          db.done = true;
          return ok("done");
        }
        if (db.token !== args.p_token && db.until > db.now) return ok("busy");
        db.token = args.p_token;
        db.until = db.now + 45_000;
        return h.loseReply ? failure("reservation response lost") : ok("reserved_" + db.reward);
      } };
    },
  };
  const dialog = {
    getBoundingClientRect: () => ({ left: 10, top: 10, width: 300, height: 360 }),
    contains: node => node === dialog,
  };
  const content = {
    isConnected: true, getClientRects: () => [1], closest: () => dialog,
    checkVisibility: () => !h.transparent,
  };
  const document = h.document = Object.assign(new EventTarget(), {
    visibilityState: "visible", querySelector: () => h.blocker ? {} : null,
    elementFromPoint: () => h.covered ? {} : dialog,
  });
  const window = h.window = Object.assign(new EventTarget(), {
    localStorage: {
      getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    setTimeout(fn, ms) { timers.set(++id, { fn, at: db.now + ms }); return id; },
    clearTimeout(key) { timers.delete(key); },
    requestAnimationFrame(fn) { frames.set(++id, fn); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
  });
  const sandbox = vm.createContext({
    window, document, AbortController, ...window,
    MutationObserver: class { observe() {} disconnect() {} },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [db.now])); }
      static now() { return db.now; }
    },
  });
  const deps = {
    react: {
      useRef(initial) { return slots[cursor++] ??= { current: initial }; },
      useState(initial) {
        const s = slots[cursor++] ??= { value: initial };
        return [s.value, v => { s.value = typeof v === "function" ? v(s.value) : v; }];
      },
      useEffect(fn, next) {
        const s = slots[cursor++] ??= {};
        if (s.deps && next?.every((v, i) => v === s.deps[i])) return;
        s.deps = next;
        effects.push(() => { s.cleanup?.(); s.cleanup = fn(); });
      },
    },
    "@capacitor/app": { App: { async addListener(name, fn) {
      h.native = isActive => fn({ isActive });
      return { async remove() {} };
    } } },
    "@capacitor/core": { Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true } },
    "@/lib/adventCalendar": { flushAdventCompletions: async () => {} },
    "@/lib/heartShopGifts": { createGiftRequestId: randomUUID },
    "@/lib/supabase": { createClient: () => client }, "@/lib/date": { getLocalDateString: () => h.day },
    "@/lib/clientStorage": {}, "@/lib/userCampaignImpressions": {},
  };
  const hook = {};
  [deps["@/lib/clientStorage"], deps["@/lib/userCampaignImpressions"], hook].forEach((exports, i) =>
    sources[i].runInContext(sandbox)(name => deps[name], exports));

  h.render = () => {
    cursor = 0; effects = [];
    const view = hook.useAdventFinish2026(h.user, h.day, h.allowed);
    if (view.contentRef) view.contentRef.current = view.visible ? content : null;
    effects.forEach(run => run());
    return view;
  };
  h.paint = () => {
    for (const [key, fn] of [...frames]) { frames.delete(key); fn(); }
  };
  h.open = async (afterMs = 0, paint = true) => {
    db.now += afterMs;
    h.render();
    for (const [key, timer] of [...timers]) {
      if (timer.at > db.now || !timers.has(key)) continue;
      timers.delete(key); timer.fn();
    }
    await settle();
    const view = h.render();
    if (paint) { h.paint(); h.paint(); }
    return view;
  };
  h.signOut = () => auth("SIGNED_OUT", null);
  h.unmount = () => slots.forEach(s => s.cleanup?.());
  h.acks = () => db.calls.filter(c => c.p_ack || c.p_present);
  return h;
}

async function testReward(reward) {
  const device = (db = server(reward), storage) => makeDevice(db, storage);
  for (const day of ["2026-12-24", "2026-12-27"]) {
    const h = device(); h.day = day;
    assert.equal((await h.open()).visible, false);
    assert.equal(h.db.calls.length, 0);
  }
  const blocked = device(); blocked.blocker = true;
  assert.equal((await blocked.open()).visible, false);
  assert.equal(blocked.acks().length, 0);
  assert.equal(blocked.db.credits, 1);
  const h = device(); h.allowed = false;
  assert.equal((await h.open()).visible, false);
  assert.equal(h.db.credits, 1, "payment must not wait for a free screen");
  h.allowed = true;
  const view = await h.open(0, false);
  assert.ok(view.visible && view.credited);
  assert.equal(view.settled, false, "decoration must wait for the reward dialog");
  assert.equal(view.reward, reward);
  assert.equal(view.dismiss(), false, "Back before paint must not confirm");
  h.paint();
  assert.equal(view.dismiss(), false, "one callback does not prove a rendered frame");
  h.paint();
  assert.equal(h.acks().length, 0, "painting does not acknowledge the notice");
  assert.equal((await device(h.db).open()).visible, false, "another device cannot steal the lease");
  // Both destinations, close and Android Back use the same guarded dismissal.
  assert.equal(view.dismiss(), true);
  assert.equal(view.dismiss(), false);
  await settle();
  assert.equal(h.acks().length, 1);
  assert.equal(h.db.done, true);
  assert.equal(h.render().settled, true);
  assert.equal((await device(h.db).open()).visible, false);
  assert.equal(h.db.credits, 1);

  const a = device(), b = device(a.db);
  assert.ok((await a.open()).visible);
  assert.equal((await b.open()).visible, false);
  assert.ok((await a.open(20_000)).visible);
  assert.equal((await b.open(25_200)).visible, false, "renewal protects the visible dialog");
  a.unmount();
  assert.ok((await b.open(45_200)).visible, "a stopped device releases its lease");
  assert.equal(b.acks().length, 0);

  for (const interrupt of [h => h.native(false), h => { h.covered = true; }, h => { h.transparent = true; },
    h => { h.document.visibilityState = "hidden"; }, h => h.signOut()]) {
    const h = device(), view = await h.open();
    assert.ok(view.visible);
    interrupt(h);
    assert.equal(view.dismiss(), false);
    await settle();
    assert.equal(h.acks().length, 0);
  }
  for (const lost of [true, false]) {
    const h = device(); h.loseReply = lost;
    assert.equal((await h.open()).visible, !lost);
    h.unmount();
    assert.equal(h.acks().length, 0);
    h.db.now += 46_000;
    const retry = device(h.db, h.storage); retry.day = "2026-12-26";
    assert.equal((await retry.open()).reward, reward);
    assert.equal(h.db.credits, 1);
  }
  const offline = device(), popup = await offline.open();
  offline.offline = true;
  assert.ok(popup.dismiss());
  await settle();
  assert.equal(offline.db.done, false);
  offline.unmount();
  const beforeSwitch = offline.acks().length;
  const other = device(offline.db, offline.storage); other.user = OTHER;
  await other.open();
  assert.equal(offline.db.done, false);
  assert.equal(offline.acks().length, beforeSwitch, "never replay another account's confirmation");
  const resumed = device(offline.db, offline.storage);
  assert.equal((await resumed.open()).visible, false);
  assert.equal(offline.db.done, true, "an offline confirmation should survive navigation");
  assert.equal(offline.db.credits, 1);
  const memory = device(), visible = await memory.open();
  memory.window.localStorage.setItem = () => { throw Error("blocked storage"); };
  memory.offline = true;
  assert.ok(visible.dismiss());
  await settle();
  memory.offline = false;
  memory.window.dispatchEvent(new Event("online"));
  await settle();
  assert.equal(memory.db.done, true, "reconnect must retry even when storage is denied");
  const stalled = device(), modal = await stalled.open();
  stalled.stallAck = true;
  assert.ok(modal.dismiss());
  await stalled.open(7_000);
  stalled.stallAck = false;
  stalled.offline = true;
  await stalled.open(1_500);
  assert.equal(stalled.acks().length, 2, "a stuck request must not lock out the retry");
  assert.equal(stalled.db.done, false);
  stalled.native(false);
  stalled.offline = false;
  stalled.native(true);
  await settle();
  assert.equal(stalled.acks().length, 3);
  assert.equal(stalled.db.done, true, "foreground must retry after both attempts fail");
  assert.equal(stalled.db.credits, 1);
  console.log("PASS Advent " + reward + " delivery, visible dismissal, account isolation and retry.");
}

async function run() {
  for (const reward of ["badge", "hearts"]) await testReward(reward);
  const none = makeDevice(server(null));
  assert.equal((await none.open()).visible, false);
  assert.equal(none.db.credits, 0);
  assert.equal(none.db.calls.length, 1, "manual or ineligible users never reserve a popup");
  assert.equal(none.render().settled, true);
  none.native(false);
  assert.equal(none.render().settled, false);
  none.db.reward = "hearts";
  none.native(true);
  assert.equal(none.render().settled, false);
  await settle();
  assert.ok(none.render().visible && !none.render().settled);
  assert.equal(none.db.credits, 1);
  const invalid = makeDevice(server("unexpected"));
  assert.equal((await invalid.open()).reward, null, "unknown reward must never default to a badge");
  assert.equal(invalid.acks().length, 0);
  assert.equal(invalid.render().settled, false);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
