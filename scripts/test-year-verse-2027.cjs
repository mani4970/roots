'use strict';
// Local tests only. No Supabase connection or production credentials are used.
//   node scripts/test-year-verse-2027.cjs
// To include the SQL and client integration suite, install PGlite outside the app:
//   npm install --prefix /tmp/roots-year-verse-test --no-save @electric-sql/pglite@0.3.14
//   NODE_PATH=/tmp/roots-year-verse-test/node_modules node scripts/test-year-verse-2027.cjs --sql
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const withSQL = process.argv.includes('--sql');

const project = path.resolve(__dirname, '..');
const ts = require('typescript');
const read = f => fs.readFileSync(path.join(project, f), 'utf8');
const sql = read('supabase/192_year_verse_cards_2_2.sql');
const fakeTimeSQL = sql.replaceAll('statement_timestamp()', 'public.fixture_time()');
assert.notEqual(sql, fakeTimeSQL);
const db = withSQL ? new (require('@electric-sql/pglite').PGlite)() : null;

const execute = sql => db.exec(sql);
const one = async (sql, vals = []) => (await db.query(sql, vals)).rows[0];
const value = async (sql, vals = []) => (await one(sql, vals)).v;
const uid = i => '10000000-0000-4000-8000-' + String(i).padStart(12, '0');
const now = async (s) => execute("set fixture.time='" + s + "'");
const login = async (id) => execute("reset role; set fixture.uid='" + (id ? uid(id) : '') + "'; set role authenticated;");
const get = id => value('select public.get_year_verse_2027($1) as v', [id]);
const list = id => value('select public.list_year_verse_cards($1) as v', [id]);
const draw = (id, trans, offset) => value('select public.claim_year_verse_2027($1, $2, $3) as v', [id, trans, offset]);
const rejects = async (promise, code) => assert.rejects(promise, e => e.code === code);
let calls = 0, mode = 'db', offset = 0, signalReceived;

const client = {
  rpc(name, args) {
    calls++;
    return {
      abortSignal(signal) {
        signalReceived = signal;
        if (mode === 'hang')
          return new Promise(() => { });
        if (mode === 'fail')
          return Promise.resolve({ error: new Error('offline'), data: null });
        if (mode === 'reject')
          return Promise.reject(new Error('offline'));
        if (mode !== 'db')
          return Promise.resolve({ error: null, data: mode });
        const sql = 'select public.' + name + '(' + Object.keys(args).map((a, i) => a + '=> $' + (i + 1)).join(',') + ') as v';
        return value(sql, Object.values(args)).then(data => ({ data, error: null }), error => ({ data: null, error }));
      }
    };
  }
};

const load = (file, mocks = {}) => {
  const js = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const m = { exports: {} };
  const clock = class extends Date {
    getTimezoneOffset() { return offset; }
  };
  const init = new Function('module', 'exports', 'require', 'Date', 'setTimeout', js);
  const lookup = key => { assert(key in mocks, key); return mocks[key]; };
  init(m, m.exports, lookup, clock, (f, t) => setTimeout(f, mode === 'hang' ? 30 : t));
  return m.exports;
};
const bible = load('lib/bibleData.ts');
const api = load('lib/yearVerse2027.ts', { '@/lib/bibleData': bible, '@/lib/supabase': { createClient: () => client } });
const claim = api.claimYearVerse, status = api.loadYearVerse, archive = api.loadYearVerseArchive;
const versions = bible.TRANSLATIONS.flatMap(group => group.items.map(item => item.id));

function tscheck() {
  const src = path.join(project, 'lib/yearVerse2027.ts');
  const tsconfig = ts.readConfigFile(path.join(project, 'tsconfig.json'), ts.sys.readFile).config;
  const parsed = ts.parseJsonConfigFileContent({ ...tsconfig, include: ['lib/yearVerse2027.ts'] }, ts.sys, project, { noEmit: true, incremental: false });
  const program = ts.createProgram([src], parsed.options);
  const diags = ts.getPreEmitDiagnostics(program).filter(d => d.file?.fileName === src);
  if (diags.length)
    throw Error(ts.formatDiagnostics(diags, { getCurrentDirectory: () => project, getNewLine: () => '\n', getCanonicalFileName: f => f }));
  console.log('TypeScript project settings: PASS');
}

// Exercise the actual Home expressions with a returning user and pending rewards.
function checkHomeQueue() {
  const page = ts.createSourceFile('page.tsx', read('app/page.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const names = ['deferCampaignsForVerse', 'deferHomePopups', 'rewardDialogBlocked',
    'visibleWelcomeBack', 'visibleCompanionAcceptanceNotice', 'canShowProgressPopups',
    'visibleYearVerse', 'monthlyBadgeAwardPopupBlocked', 'visibleMonthlyBadgeAward', 'personalNoticeEligible'];
  const expressions = new Map();
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.initializer && names.includes(node.name.getText(page))) {
      expressions.set(node.name.getText(page), node.initializer.getText(page));
    }
    ts.forEachChild(node, visit);
  }
  visit(page);
  assert.equal(expressions.size, names.length);
  const base = {
    homePopupsReady: true, homePanelOpen: false, effectiveUpdatePrompt: null,
    generalHomePopupsAllowed: true, yearVerse: { offered: true }, rewardCampaignPopupBlocked: false,
    openingChallengeProfile: false, openingPersonalChallengeProfile: false, openingYearVerseProfile: false,
    challengeRewardActionInFlightRef: { current: false }, handlingCompanionAcceptanceNotice: false,
    showRootsMan: false, verseMapFinished: false, monthlyBadgeAward: {},
    christmas: { pending: false }, showWelcomeBack: false, requiredUpdatePrompt: null,
    companionAcceptanceCheckReady: true, companionAcceptanceNotice: null, companionNoticeGateReady: true,
    isDirectRewardHome: false, isGiftNotificationHome: false, rewardPresentationsReady: true,
    profile: { id: 'a' }, verifiedHomeWalletUser: { current: 'a' }, homeRevealed: true,
    preparingHome: false, januaryEntryActive: false, homeShopEntryBlocked: false, toast: null,
  };
  const evalQueue = new Function(...Object.keys(base), names.map(n => 'const ' + n + '=' + expressions.get(n) + ';').join('\n')
    + 'return {' + names.join(',') + '}');
  const evaluate = args => evalQueue(...Object.values({ ...base, ...args }));
  const check = (args, expected) => {
    const state = evaluate(args);
    assert.deepEqual([!!state.visibleYearVerse, !!state.visibleMonthlyBadgeAward], expected);
  };
  check({}, [true, false]);
  check({ yearVerse: { checking: true } }, [false, false]);
  check({ yearVerse: { offered: false } }, [false, true]);
  check({ yearVerse: {}, openingYearVerseProfile: true }, [false, false]);
  check({ generalHomePopupsAllowed: false }, [false, false]);
  check({ rewardCampaignPopupBlocked: true }, [true, false]);
  check({ showRootsMan: true }, [false, false]);
  check({ showRootsMan: true, verseMapFinished: true }, [true, false]);
  check({ yearVerse: { active: true }, rewardCampaignPopupBlocked: true }, [true, false]);
  check({ yearVerse: { active: true }, effectiveUpdatePrompt: { mandatory: true }, rewardCampaignPopupBlocked: true }, [false, false]);
  check({ homePanelOpen: true }, [false, false]);
  check({ effectiveUpdatePrompt: { mandatory: false } }, [true, false]);
  check({ handlingCompanionAcceptanceNotice: true }, [false, false]);
  const returning = { showWelcomeBack: true, rewardCampaignPopupBlocked: true };
  for (const yearVerse of [{ checking: true }, { offered: true }, { active: true }]) {
    const state = evaluate({ ...returning, yearVerse });
    assert.equal(!!state.visibleYearVerse, !yearVerse.checking);
    assert.equal(state.visibleWelcomeBack, false);
    assert.equal(state.visibleMonthlyBadgeAward, false);
    assert.equal(evaluate({ yearVerse }).canShowProgressPopups, false);
    assert.equal(evaluate({ yearVerse, companionAcceptanceNotice: {} }).visibleCompanionAcceptanceNotice, false);
    // A personal notice can otherwise time out before the verse lookup finishes.
    assert.equal(evaluate({ yearVerse }).personalNoticeEligible, false);
  }
  // Claimed, dismissed, failed and out-of-season reads all release the same queue.
  const released = { yearVerse: { checking: false, offered: false, active: false } };
  assert.equal(evaluate({ ...returning, ...released }).visibleWelcomeBack, true);
  check({ ...returning, ...released }, [false, false]);
  check(released, [false, true]);
  assert.equal(evaluate(released).canShowProgressPopups, true);
  assert.equal(evaluate(released).personalNoticeEligible, true);
  console.log('New Year first, returning visits, queued notices, reward animation and profile hand-off: PASS');
}

async function run() {
  tscheck();
  checkHomeQueue();
  assert.equal(versions.length, 14);
  for (const d of ['2027-01-01', '2027-01-02', '2027-01-03'])
    assert(api.isYearVerseOpen(d));
  for (const d of ['2027-01-00', '2027-1-2', '2027-01-01T00:00:00', '2027-01-04', '2026-12-31', '2028-01-01', '2027-01-01\n', ''])
    assert(!api.isYearVerseOpen(d));

  const cards = load('lib/yearVerse2027Cards.ts', { '@/lib/bibleData': bible });
  const ids = Array.from({ length: 50 }, (_, i) => i + 1);
  for (const version of versions) {
    const refs = ids.map(id => cards.yearVerseReference(id, version));
    assert.equal(new Set(refs.map(ref => ref.title)).size, 50);
    assert(refs.every(ref => ref.book && ref.chapter > 0 && ref.startVerse > 0 && ref.startVerse <= ref.endVerse));
  }
  const refs = [3, 34, 36, 38, 42, 50].map(id => cards.yearVerseReference(id, 92).title);
  assert.deepEqual(refs, ['예레미야애가 3:22–23', '시편 16:8', '시편 126:5', '이사야 58:11', '요한복음 8:12', '고린도전서 15:58']);
  for (const id of [0, 1.5, 51])
    assert.throws(() => cards.yearVerseReference(id, 92));
  assert.throws(() => cards.yearVerseReference(1, 24));
  // The selected card must never silently show a different passage or edition.
  const originalFetch = global.fetch;
  try {
    const payload = { version: '92', reference: '예레미야애가 3:22-23', verses: [{ num: '22', text: 'a' }, { num: '23', text: 'b' }] };
    global.fetch = async () => ({ ok: true, json: async () => payload });
    assert.equal((await cards.fetchYearVersePassage(3, 92)).text, 'a b');
    payload.version = '89';
    await assert.rejects(cards.fetchYearVersePassage(3, 92));
    payload.version = '92';
    payload.verses.pop();
    await assert.rejects(cards.fetchYearVersePassage(3, 92));
  }
  finally {
    global.fetch = originalFetch;
  }
  console.log('Date rules, 50 fixed card IDs × 14 versions and passage checks: PASS');

  const first = { card_id: 36, translation_id: 92, claimed_on: '2027-01-03' };
  const later = { card_id: 3, translation_id: 97, claimed_on: '2028-01-01' };
  mode = { claims: [first, later] };
  assert.deepEqual(await archive(uid(1)), [
    { cardId: 3, translationId: 97, claimedOn: '2028-01-01' },
    { cardId: 36, translationId: 92, claimedOn: '2027-01-03' }
  ]);
  mode = { claim: later };
  await assert.rejects(status(uid(1)));
  await assert.rejects(claim(uid(1), 92));
  for (const response of [
    'fail', 'reject', null, [], {}, { claims: null }, { claims: [null] },
    { claims: [first, { ...first, claimed_on: '2027-01-02' }] },
    { claims: [first, { ...later, card_id: 51 }] },
    { claims: [{ ...later, translation_id: 31 }] },
    ...['2026-01-01', '2027-01-04', '2028-02-01', '2028-01-02Z', '2028-01-01\n'].map(
      claimed_on => ({ claims: [{ ...first, claimed_on }] })
    )
  ]) {
    mode = response;
    await assert.rejects(archive(uid(1)));
  }
  const beforeRead = calls;
  await assert.rejects(archive(uid(1), AbortSignal.abort()), e => e.name === 'AbortError');
  await assert.rejects(archive(''));
  assert.equal(calls, beforeRead);
  mode = 'hang';
  const stop = new AbortController();
  const readArchive = archive(uid(1), stop.signal);
  stop.abort();
  await assert.rejects(readArchive, e => e.name === 'AbortError');
  assert(signalReceived.aborted);
  await assert.rejects(archive(uid(1)), /timed out/);
  assert(signalReceived.aborted);
  mode = 'db';
  console.log('Archive sorting, edition retention, year isolation, validation, abort and timeout: PASS');

  if (!withSQL) {
    console.log('SQL suite skipped. Run with --sql and local PGlite to include it.');
    return;
  }
  await execute(`
 create role anon; create role authenticated; create role service_role;
 create schema auth; grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('fixture.uid',true),'')::uuid $$;
 create table public.profiles(id uuid primary key);
 create function public.fixture_time() returns timestamptz language sql stable as $$ select current_setting('fixture.time')::timestamptz $$;
 set timezone='America/Los_Angeles';
 insert into public.profiles(id) select ('10000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid from generate_series(1,100) i;
 `);
  await execute(sql);
  await execute(sql);
  await execute(fakeTimeSQL);
  assert.equal(await value("select relrowsecurity as v from pg_class where oid='roots_year_verse_private.claims'::regclass"), true);
  for (const role of ['anon', 'authenticated', 'service_role']) {
    for (const permission of ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) {
      assert.equal(await value("select has_table_privilege($1,'roots_year_verse_private.claims',$2) as v", [role, permission]), false);
    }
    for (const schema of ['public', 'roots_year_verse_private']) {
      for (const fn of ['get_year_verse_2027(uuid)', 'list_year_verse_cards(uuid)', 'claim_year_verse_2027(uuid,integer,integer)']) {
        assert.equal(await value("select has_function_privilege($1,$2,'execute') as v", [role, schema + '.' + fn]), role === 'authenticated');
      }
    }
    await execute('set role ' + role);
    await rejects(one('select * from roots_year_verse_private.claims'), '42501');
    if (role !== 'authenticated') {
      await rejects(get(uid(1)), '42501');
      await rejects(list(uid(1)), '42501');
      await rejects(draw(uid(1), 92, -60), '42501');
    }
    await execute('reset role');
  }
  await now('2027-01-02T00:00:00Z');
  await login(null);
  await rejects(get(uid(1)), '28000');
  await rejects(list(uid(1)), '28000');
  await rejects(draw(uid(1), 92, 0), '28000');
  await login(1);
  await rejects(get(uid(2)), '42501');
  await rejects(list(uid(2)), '42501');
  await rejects(list(null), '42501');
  await rejects(one('select roots_year_verse_private.list_year_verse_cards($1)', [uid(2)]), '42501');
  await rejects(draw(uid(2), 92, 0), '42501');
  await rejects(get(null), '42501');
  await rejects(draw(null, 92, 0), '42501');
  await rejects(one('select roots_year_verse_private.claim_year_verse_2027($1,92,0)', [uid(2)]), '42501');
  assert.deepEqual(await get(uid(1)), { claim: null });
  assert.equal(await status(uid(1)), null);
  assert.deepEqual(await archive(uid(1)), []);
  for (const off of [null, 841, -841, 1234])
    await rejects(draw(uid(1), 92, off), '22023');
  for (const id of [0, 24, 31, 82, 95, -1, 2027, 99999])
    await rejects(draw(uid(1), id, 0), '23514');
  await rejects(draw(uid(1), null, 0), '23502');
  assert.equal(await status(uid(1)), null);
  console.log('Exact SQL applied twice; RLS, RPC roles, owner isolation and constraints: PASS');

  let i = 1;
  for (const minutes of [-840, -765, -540, -60, 0, 210, 480, 720, 840]) {
    const instant = (s) => new Date(Date.parse(s) + minutes * 60000).toISOString();
    await login(i);
    offset = minutes;
    await now(instant('2026-12-31T23:59:59.999Z'));
    await rejects(claim(uid(i), 92), '22023');
    assert.equal(await status(uid(i)), null);
    await now(instant('2027-01-01T00:00:00.000Z'));
    const got = await claim(uid(i), 92);
    assert.equal(got.claimedOn, '2027-01-01');
    assert.equal(got.translationId, 92);
    assert(got.cardId >= 1 && got.cardId <= 50 && Number.isInteger(got.cardId));
    await now(instant('2027-01-02T14:00:00.000Z'));
    assert.deepEqual(await claim(uid(i), 80), got);
    await now(instant('2027-01-04T00:00:00.000Z'));
    assert.deepEqual(await claim(uid(i), 21), got);
    await now('2029-01-01T00:00:00Z');
    assert.deepEqual(await status(uid(i)), got);
    i++;
    await login(i);
    assert.equal(await status(uid(i)), null);
    await now(instant('2027-01-04T00:00:00.000Z'));
    await rejects(claim(uid(i), 80), '22023');
    assert.equal(await status(uid(i)), null);
    await now(instant('2027-01-03T23:59:59.999Z'));
    assert.equal((await claim(uid(i), 80)).claimedOn, '2027-01-03');
    i++;
  }
  console.log('9 time zone offsets × opening and closing millisecond boundaries; replay and long-term retention: PASS');
  offset = -60;
  await now('2027-01-02T09:00:00.000Z');
  for (const id of versions) {
    await login(i);
    const got = await claim(uid(i), id);
    assert.equal(got.translationId, id);
    assert.deepEqual(got, await status(uid(i)));
    assert.equal(got.claimedOn, '2027-01-02');
    i++;
  }
  await login(i);
  const draws = await Promise.all(versions.map(id => claim(uid(i), id)));
  for (const got of draws)
    assert.deepEqual(got, draws[0]);
  assert.equal(draws[0].translationId, versions[0]);
  const snapshot = await status(uid(i));
  await execute('reset role');
  assert.equal(await value('select count(*)::int as v from roots_year_verse_private.claims'), i);
  // PGlite is single-connection. Insert a first winner in BEFORE INSERT to exercise
  // the conflict branch between the preflight read and outer insert deterministically.
  const j = i + 1;
  await execute(`
 create function public.first_winner() returns trigger language plpgsql as $$
 begin
   if pg_trigger_depth()=1 then
   insert into roots_year_verse_private.claims values(new.user_id,2027,50,101,date '2027-01-01');
   end if;
   return new;
 end;
 $$;
 create trigger first_winner before insert on roots_year_verse_private.claims
   for each row execute function public.first_winner();
 `);
  await login(j);
  assert.deepEqual(await claim(uid(j), 92), { cardId: 50, translationId: 101, claimedOn: '2027-01-01' });
  await execute('reset role; drop trigger first_winner on roots_year_verse_private.claims; drop function public.first_winner();');
  // Simulate the single-year installation with real rows, then upgrade in place.
  await execute(`
    alter table roots_year_verse_private.claims
      drop constraint claims_year_window,
      add check (event_year = 2027),
      add check (claimed_on >= date '2027-01-01' and claimed_on < date '2027-01-04');
  `);
  const insertCard = (id, year, date) => one(
    'insert into roots_year_verse_private.claims (user_id,event_year,claimed_on,card_id,translation_id) values ($1,$2,$3,3,97) returning card_id',
    [id, year, date]
  );
  await rejects(insertCard(uid(i), 2028, later.claimed_on), '23514');
  await execute(fakeTimeSQL);
  await login(i);
  assert.deepEqual(await archive(uid(i)), [snapshot]);
  const original = (await get(uid(i))).claim;
  await now('2028-01-01T10:00:00Z');
  await login(j + 1);
  await rejects(claim(uid(j + 1), 92), '22023');
  await rejects(insertCard(uid(j + 1), 2028, later.claimed_on), '42501');
  assert.deepEqual(await archive(uid(j + 1)), []);
  await execute('reset role');
  await rejects(insertCard(uid(i), 2028, '2027-01-02'), '23514');
  await rejects(insertCard(uid(i), 2028, '2028-01-04'), '23514');
  await rejects(insertCard(uid(i), 2026, '2026-01-02'), '23514');
  await insertCard(uid(i), 2028, later.claimed_on);
  await rejects(insertCard(uid(i), 2028, '2028-01-02'), '23505');
  await execute(sql);
  await login(i);
  assert.deepEqual(await status(uid(i)), snapshot);
  assert.deepEqual(await list(uid(i)), { claims: [later, original] });
  assert.deepEqual(await archive(uid(i)), [{ cardId: 3, translationId: 97, claimedOn: later.claimed_on }, snapshot]);
  await login(j);
  await rejects(archive(uid(i)), '42501');
  assert.deepEqual(await archive(uid(j)), [{ cardId: 50, translationId: 101, claimedOn: '2027-01-01' }]);
  console.log('In-place upgrade, own archive across years, annual uniqueness and 2027-only public draw: PASS');
  await execute('reset role');
  await one('delete from public.profiles where id=$1 returning id', [uid(i)]);
  assert.equal(await value('select count(*)::int as v from roots_year_verse_private.claims where user_id=$1', [uid(i)]), 0);
  console.log('14 selectable versions; serialized multi-request, forced insert conflict, schema reapplication and FK cascade: PASS');

  const before = calls;
  const src = new AbortController();
  src.abort();
  await assert.rejects(status(uid(1), src.signal), e => e.name === 'AbortError');
  await assert.rejects(status(''));
  await assert.rejects(claim(uid(1), 24));
  assert.equal(calls, before);
  mode = 'hang';
  const cancel = new AbortController();
  const current = status(uid(1), cancel.signal);
  cancel.abort();
  await assert.rejects(current, e => e.name === 'AbortError');
  assert(signalReceived.aborted);
  await assert.rejects(claim(uid(1), 92), /timed out/);
  assert(signalReceived.aborted);
  for (const response of [
    'fail', 'reject', null, {}, [], { claim: [] }, { claim: {} },
    { claim: { card_id: 0, translation_id: 92, claimed_on: '2027-01-03' } },
    { claim: { card_id: 51, translation_id: 92, claimed_on: '2027-01-03' } },
    { claim: { card_id: 3, translation_id: 31, claimed_on: '2027-01-03' } },
    { claim: { card_id: 3, translation_id: 92, claimed_on: '2027-01-04' } }
  ]) {
    mode = response;
    await assert.rejects(status(uid(1)));
    await assert.rejects(claim(uid(1), 92));
  }
  mode = { claim: null };
  assert.equal(await status(uid(1)), null);
  await assert.rejects(claim(uid(1), 92));
  console.log('Client validation, external abort, timeout, malformed data and offline behavior: PASS');
}

run().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => db?.close());
