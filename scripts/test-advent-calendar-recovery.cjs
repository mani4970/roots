/* Offline state transitions against the real Advent client. No network or database writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const ROOT = path.resolve(__dirname, '..');
const USER = '11111111-1111-4111-8111-111111111111';
const RECORD = '22222222-2222-4222-8222-222222222222';
const OTHER_RECORD = '33333333-3333-4333-8333-333333333333';
const NativeDate = Date;
const ok = data => ({ data, error: null });
const failure = message => ({ data: null, error: { message } });
const plain = value => JSON.parse(JSON.stringify(value));
const proofKey = (date, userId = USER) => `roots_campaign_seen_${userId}_advent_2026_${date}`;
function deferred() { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }
function row(date = '2026-12-07', overrides = {}) {
  return { id: RECORD, user_id: USER, date, is_draft: false, completed_at: `${date}T12:00:00.000Z`, ...overrides };
}
function environment(options = {}) {
  const storage = options.storage ?? new Map();
  const clock = { now: NativeDate.parse(options.now ?? '2026-12-07T12:00:00Z'), offset: options.offset ?? -60 };
  const blocked = { get: false, set: false, remove: false, ...options.blocked };
  const timers = new Map(); let timerId = 0;
  class ClockDate extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [clock.now])); }
    static now() { return clock.now; }
    getTimezoneOffset() { return clock.offset; }
    getFullYear() { return new NativeDate(this.getTime() - clock.offset * 60000).getUTCFullYear(); }
    getMonth() { return new NativeDate(this.getTime() - clock.offset * 60000).getUTCMonth(); }
    getDate() { return new NativeDate(this.getTime() - clock.offset * 60000).getUTCDate(); }
  }
  const localStorage = {
    getItem(key) { if (blocked.get) throw Error('Injected storage read failure'); return storage.get(key) ?? null; },
    setItem(key, value) { if (blocked.set) throw Error('Injected storage write failure'); storage.set(key, String(value)); },
    removeItem(key) { if (blocked.remove) throw Error('Injected storage removal failure'); storage.delete(key); },
    clear() { storage.clear(); }, key(index) { return [...storage.keys()][index] ?? null; }, get length() { return storage.size; },
  };
  const sandbox = vm.createContext({ Date: ClockDate, AbortController, console, window: { localStorage },
    setTimeout(fn, ms) { const id = ++timerId; timers.set(id, { fn, ms }); return id; }, clearTimeout(id) { timers.delete(id); } });
  function loadFresh() {
    const modules = new Map();
    function load(relative) {
      const file = path.join(ROOT, relative);
      if (modules.has(file)) return modules.get(file).exports;
      const module = { exports: {} }; modules.set(file, module);
      const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
      vm.runInContext(`(function(require,module,exports){${code}\n})`, sandbox, { filename: file })(name => {
        if (name === '@/lib/clientStorage') return load('lib/clientStorage.ts');
        if (name === '@/lib/date') return load('lib/date.ts');
        throw Error(`Unexpected dependency ${name}`);
      }, module, module.exports);
      return module.exports;
    }
    return load('lib/adventCalendar.ts');
  }
  return { storage, clock, blocked, timers, loadFresh,
    setDate(iso, offset = clock.offset) { clock.now = NativeDate.parse(iso); clock.offset = offset; },
    localDate() { const date = new ClockDate(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; },
    expireTimeouts() { for (const [id, timer] of [...timers]) { timers.delete(id); timer.fn(); } },
  };
}
function abortable(operation, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(Error('Injected request timeout'));
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { once: true });
    Promise.resolve().then(operation).then(value => { signal?.removeEventListener('abort', abort); resolve(value); },
      error => { signal?.removeEventListener('abort', abort); reject(error); });
  });
}
function server(environment, options = {}) {
  const rows = options.rows ?? [];
  const state = { rpc: [], queries: [], eligible: new Set(options.eligible ?? []), claims: new Map(), claimWrites: 0 };
  const handlers = { record: options.record, query: options.query, claim: options.claim };
  const client = {
    rpc(name, params) {
      const call = { name, params: { ...params } }; state.rpc.push(call);
      return { abortSignal(signal) { return abortable(async () => {
        if (name === 'record_advent_completion') {
          if (handlers.record) return handlers.record(call);
          state.eligible.add(Number(params.p_completion_date.slice(-2))); return ok({ recorded: true });
        }
        if (name === 'get_advent_calendar') return ok({ local_date: environment.localDate(), completed_days: [...state.eligible].sort((a, b) => a - b), claims: [...state.claims.values()] });
        if (name === 'claim_advent_gift') {
          if (handlers.claim) return handlers.claim(call);
          const day = params.p_day;
          if (state.claims.has(day)) return ok(state.claims.get(day));
          if (!state.eligible.has(day)) return failure('not_eligible');
          const reward = day === 24
            ? state.eligible.size === 24
              ? { reward_type: 'badge', heart_count: null, awarded_hearts: 30, item_key: null }
              : { reward_type: 'hearts', heart_count: 5, awarded_hearts: 15, item_key: null }
            : day === 7 ? { reward_type: 'item', heart_count: null, item_key: 'advent_2026_bethlehem' }
              : { reward_type: 'hearts', heart_count: 5, item_key: null };
          assert.ok([1, 7, 24].includes(day), 'Only explicit fixture rewards should be requested');
          const claim = { day, ...reward, claimed_at: new NativeDate(environment.clock.now).toISOString() };
          state.claims.set(day, claim); state.claimWrites += 1; return ok(claim);
        }
        throw Error(`Unexpected RPC ${name}`);
      }, signal); } };
    },
    from(table) {
      assert.equal(table, 'qt_records', 'Recovery only reads existing QT records');
      const query = { table, columns: null, filters: [], order: null, limit: null, single: false };
      let executed, requestSignal;
      // Match the pinned SDK: abortSignal configures a filter builder, while
      // maybeSingle/single return a terminal thenable without abortSignal.
      const terminal = { then(resolve, reject) { return execute(requestSignal).then(resolve, reject); } };
      const chain = {
        select(columns) { query.columns = columns; return this; },
        eq(column, value) { query.filters.push(['eq', column, value]); return this; },
        gte(column, value) { query.filters.push(['gte', column, value]); return this; },
        gt(column, value) { query.filters.push(['gt', column, value]); return this; },
        lt(column, value) { query.filters.push(['lt', column, value]); return this; },
        lte(column, value) { query.filters.push(['lte', column, value]); return this; },
        not(column, operator, value) { query.filters.push(['not', column, operator, value]); return this; },
        is(column, value) { query.filters.push(['eq', column, value]); return this; },
        order(column, options) { query.order = [column, options]; return this; },
        limit(value) { query.limit = value; return this; },
        maybeSingle() { query.single = true; return terminal; }, single() { query.single = true; return terminal; },
        abortSignal(signal) { requestSignal = signal; return this; }, then(resolve, reject) { return execute(requestSignal).then(resolve, reject); },
      };
      function execute(signal) {
        if (executed) return executed;
        state.queries.push(query);
        executed = abortable(async () => {
          if (handlers.query) return handlers.query(query);
          let matches = rows.filter(candidate => query.filters.every(([operator, column, value, extra]) => {
            if (operator === 'not') { assert.equal(value, 'is'); return candidate[column] !== extra && candidate[column] !== undefined; }
            if (operator === 'eq') return candidate[column] === value;
            const actual = column === 'completed_at' ? NativeDate.parse(candidate[column]) : candidate[column];
            const expected = column === 'completed_at' ? NativeDate.parse(value) : value;
            if (operator === 'gte') return actual >= expected;
            if (operator === 'gt') return actual > expected;
            if (operator === 'lt') return actual < expected;
            if (operator === 'lte') return actual <= expected;
            throw Error(`Unexpected filter ${operator}`);
          }));
          if (query.order) { const [column, settings] = query.order; matches = matches.slice().sort((a, b) => (a[column] > b[column] ? 1 : a[column] < b[column] ? -1 : 0) * (settings?.ascending === false ? -1 : 1)); }
          if (query.limit !== null) matches = matches.slice(0, query.limit);
          return ok(query.single ? matches[0] ?? null : matches.map(candidate => ({ ...candidate })));
        }, signal);
        return executed;
      }
      return chain;
    },
  };
  return { client, rows, state, handlers };
}
function seedProof(environment, date, recordId = RECORD, offset = -60) {
  environment.storage.set(proofKey(date), JSON.stringify({ completionDate: date, qtRecordId: recordId, utcOffsetMinutes: offset }));
}
function calls(server, name) { return server.state.rpc.filter(call => call.name === name); }
function verifyLookup(query, date) {
  assert.ok(query.filters.some(item => item[0] === 'eq' && item[1] === 'user_id' && item[2] === USER), 'Lookup stays with the current owner');
  assert.ok(query.filters.some(item => item[0] === 'eq' && item[1] === 'date' && item[2] === date), 'Lookup stays with the captured QT date');
  assert.ok(query.filters.some(item => item[0] === 'eq' && item[1] === 'is_draft' && item[2] === false), 'Drafts are excluded');
  assert.ok(query.filters.some(item => item[0] === 'gte' && item[1] === 'completed_at'), 'Actual completion time has a lower bound');
  assert.ok(query.filters.some(item => item[0] === 'lt' && item[1] === 'completed_at'), 'Actual completion time has an exclusive upper bound');
}
async function run() {
  const results = []; const test = async (name, action) => { await action(); results.push(name); };
  await test('pure capture stays side-effect-free; begin persists only a current event-day intent', async () => {
    const e = environment(), a = e.loadFresh(); assert.equal(a.captureAdventCompletion(USER, '2026-12-07').completionDate, '2026-12-07'); assert.equal(e.storage.size, 0);
    assert.deepEqual(plain(a.beginAdventCompletionWrite(USER, '2026-12-07')), { completionDate: '2026-12-07', utcOffsetMinutes: -60 }); assert.ok(e.storage.size > 0);
    for (const date of ['2026-11-30', '2026-12-06', '2026-12-08', '2026-12-25']) { const other = environment(), b = other.loadFresh(); assert.equal(b.beginAdventCompletionWrite(USER, date), null); assert.equal(other.storage.size, 0); }
  });
  await test('saved body survives pre-hook shutdown and next-day reload through a captured intent', async () => {
    const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-08T09:00:00Z');
    const restarted = e.loadFresh(), s = server(e, { rows: [row()] }); const calendar = await restarted.loadAdventCalendar(s.client, USER);
    assert.equal(calendar.studiedDays.has(7), true); assert.equal(s.state.queries.length, 1); verifyLookup(s.state.queries[0], '2026-12-07'); assert.equal(calls(s, 'record_advent_completion').length, 1); assert.equal(calls(s, 'record_advent_completion')[0].params.p_qt_record_id, RECORD);
  });
  await test('failed body, draft, wrong owner/date, null completion and after-midnight body do not gain eligibility', async () => {
    for (const rows of [[], [row('2026-12-07', { is_draft: true })], [row('2026-12-07', { user_id: OTHER_RECORD })], [row('2026-12-06')], [row('2026-12-07', { completed_at: null })], [row('2026-12-07', { completed_at: '2026-12-07T23:00:00.000Z' })]]) {
      const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-08T09:00:00Z'); const b = e.loadFresh(), s = server(e, { rows });
      const calendar = await b.loadAdventCalendar(s.client, USER); assert.equal(calendar.studiedDays.has(7), false); assert.equal(calls(s, 'record_advent_completion').length, 0);
    }
  });
  await test('captured offset bounds accept local midnight start and exclude the following midnight', async () => {
    for (const [timestamp, accepted] of [['2026-12-06T23:00:00.000Z', true], ['2026-12-07T22:59:59.999Z', true], ['2026-12-07T23:00:00.000Z', false]]) {
      const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-08T09:00:00Z', 0);
      const s = server(e, { rows: [row('2026-12-07', { completed_at: timestamp })] }); const calendar = await e.loadFresh().loadAdventCalendar(s.client, USER);
      assert.equal(calendar.studiedDays.has(7), accepted); if (accepted) assert.equal(calls(s, 'record_advent_completion')[0].params.p_utc_offset_minutes, -60);
    }
  });
  await test('no intent means no historical scan or inferred timezone', async () => { const e = environment(), a = e.loadFresh(), s = server(e, { rows: [row()] }); await a.loadAdventCalendar(s.client, USER); assert.equal(s.state.queries.length, 0); assert.equal(calls(s, 'record_advent_completion').length, 0); });
  await test('legacy queued proof survives network failure and module reload', async () => {
    const e = environment(), a = e.loadFresh(), s = server(e, { record: () => failure('offline') }); assert.equal(await a.recordAdventCompletion(s.client, USER, '2026-12-07', RECORD, -60), false);
    e.setDate('2026-12-08T09:00:00Z'); s.handlers.record = null; const b = e.loadFresh(); assert.equal((await b.flushAdventCompletions(s.client, USER)).has(proofKey('2026-12-07')), true); assert.equal(s.state.queries.length, 0);
  });
  await test('empty outbox makes no eligibility or lookup request', async () => { const e = environment(), a = e.loadFresh(), s = server(e); assert.equal((await a.flushAdventCompletions(s.client, USER)).size, 0); assert.equal(s.state.rpc.length, 0); assert.equal(s.state.queries.length, 0); });
  await test('concurrent flushes share one discovery and one confirmation', async () => {
    const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); const gate = deferred(), s = server(e, { query: async () => { await gate.promise; return ok(row()); } });
    const first = a.flushAdventCompletions(s.client, USER), second = a.flushAdventCompletions(s.client, USER); assert.equal(first, second); await Promise.resolve(); assert.equal(s.state.queries.length, 1); gate.resolve(); await Promise.all([first, second]); assert.equal(calls(s, 'record_advent_completion').length, 1);
  });
  await test('lookup failure is retried using durable context after restart', async () => {
    const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); const s = server(e, { rows: [row()], query: () => failure('temporary lookup failure') }); await a.flushAdventCompletions(s.client, USER); assert.equal(calls(s, 'record_advent_completion').length, 0);
    e.setDate('2026-12-08T09:00:00Z'); s.handlers.query = null; const calendar = await e.loadFresh().loadAdventCalendar(s.client, USER); assert.equal(calendar.studiedDays.has(7), true);
  });
  await test('null and non-confirming RPC responses keep proof retryable', async () => {
    for (const response of [null, [], { recorded: 'true' }, { recorded: false, reason: 'temporary_unavailable' }]) { const e = environment(), a = e.loadFresh(), s = server(e, { record: () => ok(response) }); assert.equal(await a.recordAdventCompletion(s.client, USER, '2026-12-07', RECORD, -60), false); s.handlers.record = null; assert.equal((await a.flushAdventCompletions(s.client, USER)).has(proofKey('2026-12-07')), true); }
  });
  await test('explicit invalid-proof responses stop retrying the same legacy payload', async () => {
    for (const reason of ['outside_event', 'invalid_proof', 'reflection_not_found', 'not_completed', 'not_same_local_day']) { const e = environment(), a = e.loadFresh(), s = server(e, { record: () => ok({ recorded: false, reason }) }); assert.equal(await a.recordAdventCompletion(s.client, USER, '2026-12-07', RECORD, -60), false); await a.flushAdventCompletions(s.client, USER); assert.equal(calls(s, 'record_advent_completion').length, 1); }
  });
  await test('RPC timeout preserves proof and releases the active flush', async () => {
    const e = environment(), a = e.loadFresh(), s = server(e, { record: () => new Promise(() => {}) }); const pending = a.recordAdventCompletion(s.client, USER, '2026-12-07', RECORD, -60); e.expireTimeouts(); assert.equal(await pending, false); s.handlers.record = null; assert.equal((await a.flushAdventCompletions(s.client, USER)).size, 1);
  });
  await test('confirmed proof no longer blocks a gift when storage removal fails', async () => {
    const e = environment({ blocked: { remove: true } }), a = e.loadFresh(), s = server(e); assert.equal(await a.recordAdventCompletion(s.client, USER, '2026-12-07', RECORD, -60), true); assert.ok(e.storage.size > 0); assert.equal((await a.claimAdventGift(s.client, USER, 7)).reward.type, 'item'); assert.equal(s.state.claimWrites, 1);
  });
  await test('stale confirmed storage after app restart is reconfirmed and does not block claiming', async () => {
    const e = environment({ blocked: { remove: true } }), a = e.loadFresh(), s = server(e); await a.recordAdventCompletion(s.client, USER, '2026-12-07', RECORD, -60); const b = e.loadFresh(); await b.claimAdventGift(s.client, USER, 7); assert.equal(s.state.claimWrites, 1); await b.claimAdventGift(s.client, USER, 7); assert.equal(s.state.claimWrites, 1);
  });
  await test('a valid proof replacing a terminally rejected payload remains retryable', async () => {
    const e = environment({ blocked: { remove: true } }); seedProof(e, '2026-12-07'); const a = e.loadFresh(), gate = deferred(); let attempts = 0;
    const s = server(e, { record: async () => { if (++attempts === 1) { await gate.promise; return ok({ recorded: false, reason: 'not_completed' }); } return failure('new proof still offline'); } });
    const pending = a.flushAdventCompletions(s.client, USER); seedProof(e, '2026-12-07', OTHER_RECORD); gate.resolve(); await pending; await assert.rejects(a.claimAdventGift(s.client, USER, 7)); assert.equal(calls(s, 'record_advent_completion').at(-1).params.p_qt_record_id, OTHER_RECORD); assert.equal(calls(s, 'claim_advent_gift').length, 0);
  });
  await test('blocked persistent writes retain same-session recovery but cannot promise restart durability', async () => {
    const e = environment({ blocked: { set: true } }), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); const s = server(e, { rows: [row()] }); await a.flushAdventCompletions(s.client, USER); assert.equal(s.state.eligible.has(7), true);
    const lost = environment({ blocked: { set: true } }), b = lost.loadFresh(); b.beginAdventCompletionWrite(USER, '2026-12-07'); lost.setDate('2026-12-08T09:00:00Z'); const t = server(lost, { rows: [row()] }); await lost.loadFresh().flushAdventCompletions(t.client, USER); assert.equal(t.state.queries.length, 0); assert.equal(t.state.eligible.size, 0);
  });
  await test('corrupt storage does not invent an eligibility record', async () => { const e = environment(); e.storage.set(proofKey('2026-12-07'), '{corrupt'); const a = e.loadFresh(), s = server(e); await a.loadAdventCalendar(s.client, USER); assert.equal(s.state.eligible.size, 0); assert.equal(calls(s, 'record_advent_completion').length, 0); });
  await test('day24 recovers an eligible missing day before awarding the badge and 30 hearts once', async () => {
    const e = environment({ now: '2026-12-07T12:00:00Z' }), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-24T12:00:00Z'); const eligible = Array.from({ length: 24 }, (_, i) => i + 1).filter(day => day !== 7), s = server(e, { rows: [row()], eligible });
    const first = await e.loadFresh().claimAdventGift(s.client, USER, 24);
    assert.equal(first.reward.type, 'badge');
    assert.equal(first.reward.heartCount, 30);
    assert.equal(s.state.eligible.size, 24);
    const restarted = e.loadFresh();
    assert.deepEqual(plain(await restarted.claimAdventGift(s.client, USER, 24)), plain(first));
    const calendar = await restarted.loadAdventCalendar(s.client, USER);
    assert.deepEqual(plain(calendar.claimedRewards.get(24)), plain(first.reward));
    assert.equal(s.state.claimWrites, 1);
  });
  await test('day24 without a full calendar pays only 15 hearts and keeps the original claim on retry', async () => {
    const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-24T12:00:00Z'); const eligible = Array.from({ length: 24 }, (_, i) => i + 1).filter(day => day !== 7), s = server(e, { rows: [], eligible });
    const claim = await e.loadFresh().claimAdventGift(s.client, USER, 24);
    assert.deepEqual(plain(claim.reward), { type: 'hearts', count: 15 });
    assert.equal(s.state.eligible.has(7), false);
    s.state.eligible.add(7);
    const restarted = e.loadFresh();
    assert.deepEqual(plain(await restarted.claimAdventGift(s.client, USER, 24)), plain(claim));
    const calendar = await restarted.loadAdventCalendar(s.client, USER);
    assert.deepEqual(plain(calendar.claimedRewards.get(24)), plain(claim.reward));
    assert.equal(s.state.claimWrites, 1);
  });
  await test('only studying on day 24 qualifies for 15 hearts, but 1 through 23 alone do not qualify', async () => {
    const e = environment({ now: '2026-12-24T12:00:00Z' }), a = e.loadFresh();
    const lastOnly = server(e, { eligible: [24] });
    const claim = await a.claimAdventGift(lastOnly.client, USER, 24);
    assert.deepEqual(plain(claim.reward), { type: 'hearts', count: 15 });
    const noLast = server(e, { eligible: Array.from({ length: 23 }, (_, i) => i + 1) });
    await assert.rejects(a.claimAdventGift(noLast.client, USER, 24));
    assert.equal(noLast.state.claimWrites, 0);
  });
  await test('legacy claims do not invent extra hearts and day 1 still pays five', async () => {
    const e = environment({ now: '2026-12-24T12:00:00Z' }), a = e.loadFresh();
    const s = server(e, { eligible: [1, 24] });
    const old = { day: 24, item_key: null, claimed_at: '2026-12-24T10:00:00Z' };
    s.state.claims.set(24, { ...old, reward_type: 'hearts', heart_count: 5 });
    assert.deepEqual(plain((await a.loadAdventCalendar(s.client, USER)).claimedRewards.get(24)), { type: 'hearts', count: 5 });
    s.state.claims.set(24, { ...old, reward_type: 'badge', heart_count: null });
    const badge = (await a.loadAdventCalendar(s.client, USER)).claimedRewards.get(24);
    assert.equal(badge.type, 'badge');
    assert.equal(badge.heartCount, 0);
    assert.deepEqual(plain((await a.claimAdventGift(s.client, USER, 1)).reward), { type: 'hearts', count: 5 });
  });
  await test('day24 refuses inconsistent reward amounts', async () => {
    const e = environment({ now: '2026-12-24T12:00:00Z' }), a = e.loadFresh();
    const s = server(e, { eligible: [24] });
    for (const [reward_type, heart_count, awarded_hearts] of [['badge', null, 15], ['hearts', 5, 30], ['hearts', 5, '15']]) {
      s.state.claims.set(24, { day: 24, item_key: null, claimed_at: '2026-12-24T10:00:00Z', reward_type, heart_count, awarded_hearts });
      await assert.rejects(a.claimAdventGift(s.client, USER, 24), /Invalid Advent Calendar reward/);
    }
  });
  await test('day24 cannot irreversibly select fallback while an eligibility lookup is unresolved', async () => {
    const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-24T12:00:00Z'); const s = server(e, { rows: [row()], eligible: Array.from({ length: 24 }, (_, i) => i + 1).filter(day => day !== 7), query: () => failure('lookup offline') });
    const b = e.loadFresh(); await assert.rejects(b.claimAdventGift(s.client, USER, 24)); assert.equal(calls(s, 'claim_advent_gift').length, 0); s.handlers.query = null; assert.equal((await b.claimAdventGift(s.client, USER, 24)).reward.type, 'badge');
  });
  await test('server-confirmed calendar state retires stale proof even after a failed replay', async () => {
    const e = environment({ blocked: { remove: true } }), a = e.loadFresh(); seedProof(e, '2026-12-07'); const s = server(e, { eligible: [7], record: () => failure('response unavailable') });
    const calendar = await a.loadAdventCalendar(s.client, USER); assert.equal(calendar.studiedDays.has(7), true); await a.claimAdventGift(s.client, USER, 7); assert.equal(calls(s, 'record_advent_completion').length, 1); assert.equal(s.state.claimWrites, 1);
  });
  await test('lookup failure is bounded per flush while known record IDs can still confirm', async () => {
    const e = environment(), a = e.loadFresh();
    for (let day = 1; day <= 24; day++) { const date = `2026-12-${String(day).padStart(2, '0')}`; e.setDate(`${date}T12:00:00Z`); a.beginAdventCompletionWrite(USER, date); }
    seedProof(e, '2026-12-24'); const s = server(e, { query: () => failure('lookup unavailable') }); await a.flushAdventCompletions(s.client, USER);
    assert.equal(s.state.queries.length, 1, 'Do not multiply one failing lookup into 24 timeouts'); assert.equal(calls(s, 'record_advent_completion').length, 1); assert.equal(calls(s, 'record_advent_completion')[0].params.p_completion_date, '2026-12-24');
    await assert.rejects(a.claimAdventGift(s.client, USER, 24)); assert.equal(calls(s, 'claim_advent_gift').length, 0);
  });
  await test('an empty lookup in flight cannot settle a new same-day write attempt', async () => {
    const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); const gate = deferred(); let queries = 0;
    const s = server(e, { query: async () => { if (++queries === 1) { await gate.promise; return ok(null); } return ok(row()); } });
    const previous = a.flushAdventCompletions(s.client, USER); a.beginAdventCompletionWrite(USER, '2026-12-07'); gate.resolve(); await previous; await a.claimAdventGift(s.client, USER, 7);
    assert.equal(s.state.queries.length, 2); assert.equal(calls(s, 'record_advent_completion').length, 1); assert.equal(s.state.claimWrites, 1);
  });
  await test('blocked storage reads retain memory recovery and resume durable recovery when reads return', async () => {
    const e = environment({ blocked: { get: true } }), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); const sameSession = server(e, { rows: [row()] }); await a.flushAdventCompletions(sameSession.client, USER); assert.equal(sameSession.state.eligible.has(7), true);
    const other = environment(), b = other.loadFresh(); b.beginAdventCompletionWrite(USER, '2026-12-07'); other.blocked.get = true; other.setDate('2026-12-08T09:00:00Z'); const restarted = other.loadFresh(), transport = server(other, { rows: [row()] }); await restarted.flushAdventCompletions(transport.client, USER); assert.equal(transport.state.queries.length, 0); assert.equal(transport.state.eligible.size, 0); other.blocked.get = false; await restarted.flushAdventCompletions(transport.client, USER); assert.equal(transport.state.eligible.has(7), true);
  });
  await test('a repeated same-day begin preserves the original captured offset', async () => {
    const e = environment(), a = e.loadFresh(); assert.equal(a.beginAdventCompletionWrite(USER, '2026-12-07').utcOffsetMinutes, -60); e.setDate('2026-12-07T13:00:00Z', 0); assert.equal(a.beginAdventCompletionWrite(USER, '2026-12-07').utcOffsetMinutes, -60);
    const s = server(e, { rows: [row()] }); await a.flushAdventCompletions(s.client, USER); assert.equal(calls(s, 'record_advent_completion')[0].params.p_utc_offset_minutes, -60);
  });
  await test('malformed lookup responses keep the intent retryable rather than grant or discard it', async () => {
    for (const data of [undefined, [], {}, { id: 'invalid-record-id' }]) { const e = environment(), a = e.loadFresh(); a.beginAdventCompletionWrite(USER, '2026-12-07'); const s = server(e, { rows: [row()], query: () => ok(data) }); await a.flushAdventCompletions(s.client, USER); assert.equal(calls(s, 'record_advent_completion').length, 0); s.handlers.query = null; await a.flushAdventCompletions(s.client, USER); assert.equal(s.state.eligible.has(7), true); }
  });
  await test('a restarted intent remains pending if storage reads fail during its first lookup', async () => {
    const e = environment(), previous = e.loadFresh(); previous.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-24T12:00:00Z');
    const restarted = e.loadFresh(), eligible = Array.from({ length: 24 }, (_, i) => i + 1).filter(day => day !== 7);
    const s = server(e, { rows: [row()], eligible, query: () => { e.blocked.get = true; return failure('first lookup offline'); } });
    await assert.rejects(restarted.claimAdventGift(s.client, USER, 24), /awaiting confirmation/);
    assert.equal(s.state.queries.length, 1); assert.equal(s.state.eligible.has(7), false); assert.equal(calls(s, 'claim_advent_gift').length, 0); assert.equal(s.state.claimWrites, 0);
    e.blocked.get = false; s.handlers.query = null; const recovered = await restarted.claimAdventGift(s.client, USER, 24);
    assert.equal(recovered.reward.type, 'badge'); assert.equal(s.state.eligible.size, 24); assert.equal(s.state.claimWrites, 1);
  });
  await test('a restarted legacy proof remains pending if storage reads fail during its first RPC', async () => {
    const e = environment({ now: '2026-12-24T12:00:00Z' }); seedProof(e, '2026-12-07'); const restarted = e.loadFresh();
    const eligible = Array.from({ length: 24 }, (_, i) => i + 1).filter(day => day !== 7), s = server(e, { eligible, record: () => { e.blocked.get = true; return failure('first proof RPC offline'); } });
    await assert.rejects(restarted.claimAdventGift(s.client, USER, 24), /awaiting confirmation/);
    assert.equal(calls(s, 'record_advent_completion').length, 1); assert.equal(s.state.eligible.has(7), false); assert.equal(calls(s, 'claim_advent_gift').length, 0); assert.equal(s.state.claimWrites, 0);
    e.blocked.get = false; s.handlers.record = null; const recovered = await restarted.claimAdventGift(s.client, USER, 24);
    assert.equal(recovered.reward.type, 'badge'); assert.equal(s.state.eligible.size, 24); assert.equal(s.state.claimWrites, 1);
  });
  console.log(`PASS Advent calendar recovery: ${results.length} real-module state transitions; durable intents, verified completion windows, legacy retries, storage faults and day24 badge + 30 or 15 hearts. No service calls.`);
  return results;
}
module.exports = { ROOT, USER, RECORD, OTHER_RECORD, environment, server, row, ok, failure, plain, proofKey, seedProof, calls, deferred, ts };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
