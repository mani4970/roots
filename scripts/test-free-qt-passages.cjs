/* Offline regression checks against the actual QT writer and persistence helpers.
 * No network requests or database writes. ROOTS_FREE_QT_TEST_ROOT can target an
 * earlier project copy to verify that these cases reproduce the original bug.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(process.env.ROOTS_FREE_QT_TEST_ROOT || path.join(__dirname, '..'));
const source = fs.readFileSync(path.join(ROOT, 'app/qt/write/page.tsx'), 'utf8');
const ast = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const plain = value => JSON.parse(JSON.stringify(value));
function findNode(predicate, label) {
  let found;
  function visit(node) { if (!found && predicate(node)) found = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(found, `Missing actual writer ${label}`); return found;
}
function code(node) {
  return ts.transpileModule(node.getText(ast), {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}
function extract(name) {
  return code(findNode(node => ts.isFunctionDeclaration(node) && node.name?.text === name, `function ${name}`));
}
function initializer(name) {
  return findNode(node => ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name,
    `variable ${name}`).initializer.getText(ast);
}
function conditionHas(node, name) {
  let found = false;
  function visit(child) { if (ts.isIdentifier(child) && child.text === name) found = true; ts.forEachChild(child, visit); }
  visit(node); return found;
}
function fallbackStatement(name) {
  return code(findNode(node => ts.isIfStatement(node) && conditionHas(node.expression, name), `fallback for ${name}`));
}

// Reuse the existing offline service fixture, but do not run its separate suite.
const oldHarness = fs.readFileSync(path.join(ROOT, 'scripts/test-qt-writer-protection.cjs'), 'utf8')
  .replace(/\nrun\(\)\.catch[\s\S]*$/, '\nmodule.exports = { createContext };');
const harnessModule = { exports: {} };
new Function('require', '__dirname', 'module', oldHarness)(require, path.join(ROOT, 'scripts'), harnessModule);
const makeOriginalWriter = harnessModule.exports.createContext;

function modules() {
  const storage = new Map(), cache = new Map();
  const sandbox = vm.createContext({ console, URL, AbortController, setTimeout, clearTimeout, window: {
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key),
    },
  } });
  function load(relative) {
    const file = path.resolve(ROOT, relative);
    assert.ok(file.startsWith(ROOT + path.sep), 'Tests load only project modules');
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInContext(`(function(require,module,exports){${output}\n})`, sandbox, { filename: file })(id => {
      assert.ok(id.startsWith('@/') || id.startsWith('./'), `Unexpected project dependency ${id}`);
      const target = id.startsWith('@/') ? path.join(ROOT, id.slice(2)) : path.resolve(path.dirname(file), id);
      return load(target.endsWith('.ts') ? target : `${target}.ts`);
    }, module, module.exports);
    return module.exports;
  }
  return { load, storage };
}
const deps = modules();
const backupApi = deps.load('lib/qtDraftBackup.ts');
const bibleApi = deps.load('lib/bibleBooks.ts');
const shareApi = deps.load('lib/qtShareText.ts');
const continuationApi = deps.load('lib/qtFreePassageContinuation.ts');
const bibleData = deps.load('lib/bibleData.ts');
const A = '요한복음 1:1-5', B = '시편 23:1-6', C = '로마서 8:1-2';
const ALL = `${A}, ${B}, ${C}`;
function item(ref) {
  const parts = ref.match(/^(.+?)\s+(\d+):(\d+)(?:-(\d+))?$/);
  assert.ok(parts, `Fixture reference ${ref}`);
  return { ref, book: parts[1], chapter: parts[2], startV: parts[3], endV: parts[4] ?? parts[3],
    endChapter: parts[2], cross: false, verses: [{ num: Number(parts[3]), text: `Fixture text for ${ref}` }] };
}
function writer(options = {}) {
  const { context, state } = makeOriginalWriter({ mode: 'free', today: '2026-12-07', ...options });
  Object.assign(context, {
    bibleRef: A, passages: [item(A), item(B), item(C)],
    freeText: 'Keep my reflection text', keyVerse: '1 Keep the selected verse', decisions: ['Keep my decision'],
    book: '요한복음', chapter: '1', startV: '1', endV: '5', endChapter: '1', crossChapter: false,
    activePassageIndex: 0, bibleStep: 'done', bibleError: '', BOOK_NAMES: bibleApi.BOOK_NAMES,
    AbortController, loadingBible: false, passageSelectionBaselineRef: { current: '' },
    OT_BOOKS: bibleData.OT_BOOKS, NT_BOOKS: bibleData.NT_BOOKS,
    OT_BOOKS_LOCAL: bibleData.OT_BOOKS, NT_BOOKS_LOCAL: bibleData.NT_BOOKS,
    withQtDraftTimeout: promise => promise,
  });
  const requests = [], failedRefs = new Set(options.failedRefs ?? []);
  context.fetch = async (rawUrl, init) => {
    if (init) assert.ok(init.signal, 'Actual restore lookup must retain its abort signal');
    const url = new URL(rawUrl, 'https://offline.invalid');
    const params = url.searchParams;
    const ref = `${params.get('book')} ${params.get('chapter')}:${params.get('startVerse')}-${params.get('endVerse')}`;
    requests.push({ ref, translation: params.get('translation') });
    if (failedRefs.has(ref)) throw Error('Injected offline passage lookup failure');
    return { ok: true, json: async () => ({ reference: ref, verses: item(ref).verses }) };
  };
  for (const [setter, field] of Object.entries({
    setBook: 'book', setChapter: 'chapter', setStartV: 'startV', setEndV: 'endV', setEndChapter: 'endChapter',
    setCrossChapter: 'crossChapter', setActivePassageIndex: 'activePassageIndex', setLoadingBible: 'loadingBible',
    setSixStepPassageReselectEnabled: 'sixStepPassageReselectEnabled',
  })) context[setter] = value => { context[field] = typeof value === 'function' ? value(context[field]) : value; };
  vm.runInContext(`const SHORT_TO_FULL_BOOKS = ${initializer('SHORT_TO_FULL_BOOKS')};`, context);
  for (const name of ['buildDraftData', 'parseBibleRefParts', 'splitStandardBibleRefs', 'loadPassageItemFromRef',
    'restoreStandardPassages', 'normalizePassageRef', 'bibleRefSelectionKey', 'completePassageSelection',
    'getDisplayPassages', 'fetchPassageItemWithTranslation', 'reloadDisplayPassagesWithTranslation'])
    vm.runInContext(extract(name), context, { filename: `actual-qt-${name}.js` });
  return { context, state, requests, failedRefs };
}
function localBackup(overrides = {}) {
  return { userId: 'user-1', date: '2026-12-07', mode: 'free', translationId: 92, currentStep: 0,
    bibleRef: A, passageRefs: [A, B, C], keyVerse: 'Selected verse', answers: {}, decisions: ['Decision'],
    freeText: 'Latest device reflection', sermonTitle: '', updatedAt: '2026-12-07T12:05:00.000Z', ...overrides };
}
async function restoreEntry(context, kind, rawRef, options = {}) {
  const isDraft = kind === 'draft';
  const name = isDraft ? 'restoredDraftStandardPassages' : 'restoredStandardPassages';
  const sermon = String(rawRef ?? '').trim().startsWith('설교:');
  Object.assign(context, {
    [isDraft ? 'draft' : 'record']: { qt_mode: options.mode ?? 'free', bible_ref: rawRef },
    [isDraft ? 'isDraftSermonRef' : 'isSermonRef']: sermon,
    [isDraft ? 'isLegacyFreeDraftSermonRef' : 'isLegacyFreeSermonRef']: (options.mode ?? 'free') === 'free' && sermon,
    [isDraft ? 'restoredDraftSermonPassages' : 'restoredSermonPassages']: false,
    recordTranslationId: 92, restoreTranslationId: 92, signal: options.signal ?? new AbortController().signal,
  });
  // These are the actual restore gate and fallback from the page's two entry paths.
  context[name] = await vm.runInContext(`(async () => (${initializer(name)}))()`, context);
  if (!context.signal.aborted) vm.runInContext(fallbackStatement(name), context);
  return context[name];
}

async function run() {
  const passed = [], failed = [];
  async function test(name, action) {
    try { await action(); passed.push(name); }
    catch (error) { failed.push({ name, error }); }
  }
  await test('free draft serializes every selected reference with stable order and no duplicate primary', () => {
    const { context: c } = writer();
    c.passages = [item(A), item(B), item(B), item(C)];
    const saved = plain(c.buildDraftData(c.getDraftSnapshot()));
    assert.equal(saved.bibleRef, ALL);
    assert.equal(saved.meditation, 'Keep my reflection text');
    assert.equal(saved.bibleVersion, '92'); assert.equal(saved.qtMode, 'free');
  });
  await test('active-passage translation changes do not reorder the selected list', () => {
    const { context: c } = writer(); c.bibleRef = B;
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, ALL);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, ALL);
    assert.equal(backupApi.mergeQtDraftRowWithBackup({}, localBackup({ bibleRef: B })).bible_ref, ALL);
  });
  await test('removing the old primary from a selected list does not save it again', () => {
    const { context: c } = writer(); c.passages = [item(B), item(C)];
    const expected = `${B}, ${C}`;
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, expected);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, expected);
    assert.equal(backupApi.mergeQtDraftRowWithBackup({}, localBackup({ passageRefs: [B, C] })).bible_ref, expected);
  });
  await test('whitespace-only selected references fall back to the single primary', () => {
    const { context: c } = writer(); c.passages = [{ ref: '  ' }, { ref: '\t' }];
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, A);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, A);
    assert.equal(backupApi.mergeQtDraftRowWithBackup({}, localBackup({ passageRefs: [' ', '\t'] })).bible_ref, A);
  });
  await test('free completion serializes every reference and retains completion fields/options', () => {
    const { context: c } = writer();
    const saved = plain(c.buildCompleteRecordData('user-1', { visibility: 'private' }));
    assert.equal(saved.bible_ref, ALL); assert.equal(saved.qt_mode, 'free');
    assert.equal(saved.meditation, c.freeText); assert.equal(saved.key_verse, c.keyVerse);
    assert.equal(saved.decision, 'Keep my decision'); assert.equal(saved.visibility, 'private');
  });
  await test('single-reference and text-only free records retain their supported shape', () => {
    const { context: c } = writer(); c.passages = [];
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, A);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, A);
    c.bibleRef = '';
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, '');
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, '');
    assert.equal(c.buildCompleteRecordData('user-1').meditation, c.freeText);
  });
  await test('real private completion persists all references and reaches progress once', async () => {
    const { context: c, state } = writer();
    await c.save({ visibility: 'private', partnerRecipientIds: [] });
    assert.equal(state.rows[0].bible_ref, ALL); assert.equal(state.rows[0].is_draft, false);
    assert.equal(state.bodyWrites, 1); assert.equal(state.progress.length, 1);
  });
  await test('real completed-record edit retains references without advancing progress', async () => {
    const { context: c, state } = writer({ edit: true, rows: [{ id: 'record-edit', user_id: 'user-1', date: '2026-12-07', is_draft: false, bible_ref: ALL }] });
    c.freeText = 'Edited reflection only'; await c.save();
    assert.equal(state.rows[0].bible_ref, ALL); assert.equal(state.rows[0].meditation, c.freeText);
    assert.equal(state.progress.length, 0); assert.equal(state.adventCompletions.length, 0);
  });
  await test('completion progress retry reuses one body with the full reference list', async () => {
    const { context: c, state } = writer({ progressFailures: 1 });
    await c.save({ visibility: 'private', partnerRecipientIds: [] });
    assert.equal(state.rows[0].bible_ref, ALL); assert.equal(state.bodyWrites, 1);
    c.passages = []; c.bibleRef = '';
    await c.save();
    assert.equal(state.rows[0].bible_ref, ALL); assert.equal(state.bodyWrites, 1);
    assert.equal(state.progress.length, 2);
  });
  await test('verified device backup keeps additional references through its restore merge', () => {
    const backup = localBackup();
    assert.equal(backupApi.saveQTDraftBackup(backup), true);
    const loaded = backupApi.loadQTDraftBackup(backup.userId, backup.date);
    assert.deepEqual(plain(loaded.passageRefs), [A, B, C]);
    const merged = backupApi.mergeQtDraftRowWithBackup({ bible_ref: A, meditation: 'Old server text', draft_client_updated_at: '2026-12-07T12:00:00.000Z' }, loaded);
    assert.equal(merged.bible_ref, ALL); assert.equal(merged.meditation, backup.freeText);
    assert.equal(merged.bible_version, '92');
  });
  await test('newer server snapshot remains authoritative without resurrecting backup references', () => {
    const row = { qt_mode: 'free', bible_ref: B, meditation: 'New server text', draft_client_updated_at: '2026-12-07T12:10:00.000Z' };
    assert.equal(backupApi.mergeQtDraftRowWithBackup(row, localBackup()), row);
    assert.equal(backupApi.mergeQtDraftRowWithBackup(row, null), row);
  });
  for (const kind of ['draft', 'record']) {
    await test(`free ${kind} entry restores all passages and survives another draft/completion save`, async () => {
      const { context: c, requests } = writer(); c.bibleRef = ''; c.passages = [];
      assert.equal(await restoreEntry(c, kind, ALL), true);
      assert.deepEqual(plain(c.passages.map(p => p.ref)), [A, B, C]);
      assert.equal(c.bibleRef, A); assert.equal(requests.length, 3);
      assert.ok(requests.every(q => q.translation === '92'));
      assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, ALL);
      assert.equal(c.buildCompleteRecordData('user-1').bible_ref, ALL);
    });
  }
  await test('partial Bible lookup failure preserves the unavailable reference on resave', async () => {
    const { context: c } = writer({ failedRefs: [B] }); c.bibleRef = ''; c.passages = [];
    assert.equal(await restoreEntry(c, 'draft', ALL), true);
    assert.deepEqual(plain(c.passages.map(p => p.ref)), [A, B, C]);
    assert.equal(c.passages[1].verses.length, 0); assert.ok(c.bibleError);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, ALL);
  });
  await test('a failed first passage retains its own selector coordinates rather than the second text', async () => {
    const { context: c } = writer({ failedRefs: [A] }); c.bibleRef = ''; c.passages = [];
    assert.equal(await restoreEntry(c, 'draft', ALL), true);
    assert.equal(c.bibleRef, A); assert.equal(c.book, '요한복음'); assert.equal(c.chapter, '1');
    assert.equal(c.startV, '1'); assert.equal(c.endV, '5'); assert.equal(c.activePassageIndex, 0);
    assert.equal(c.passageVerses.length, 0); assert.ok(c.passages[1].verses.length > 0);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, ALL);
  });
  await test('single unavailable free passage can reload after connectivity returns', async () => {
    const { context: c, failedRefs, requests } = writer({ failedRefs: [A] }); c.bibleRef = ''; c.passages = [];
    assert.equal(await restoreEntry(c, 'record', A), true);
    assert.equal(c.passages.length, 1); assert.equal(c.passages[0].ref, A);
    assert.equal(c.passages[0].book, '요한복음'); assert.equal(c.passages[0].chapter, '1');
    assert.equal(c.passages[0].verses.length, 0);
    failedRefs.clear();
    assert.equal(await c.reloadDisplayPassagesWithTranslation(84), true);
    assert.ok(c.passageVerses.length > 0); assert.ok(c.passages[0].verses.length > 0);
    assert.equal(requests.at(-1).translation, '84');
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, A);
  });
  await test('all unavailable references can reload and keep order with a different active passage', async () => {
    const { context: c, failedRefs } = writer({ failedRefs: [A, B, C] }); c.bibleRef = ''; c.passages = [];
    assert.equal(await restoreEntry(c, 'record', ALL), true);
    assert.deepEqual(plain(c.passages.map(p => p.ref)), [A, B, C]);
    assert.deepEqual(plain(c.passages.map(p => [p.book, p.chapter, p.startV, p.endV, p.endChapter, p.cross])), [
      ['요한복음', '1', '1', '5', '1', false],
      ['시편', '23', '1', '6', '23', false],
      ['로마서', '8', '1', '2', '8', false],
    ]);
    assert.equal(c.passages.every(p => p.verses.length === 0), true);
    failedRefs.clear(); c.activePassageIndex = 1;
    assert.equal(await c.reloadDisplayPassagesWithTranslation(84), true);
    assert.equal(c.bibleRef, B); assert.ok(c.passages.every(p => p.verses.length > 0));
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, ALL);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, ALL);
  });
  await test('all Bible lookups failing still preserves references in the fallback snapshot', async () => {
    const { context: c } = writer({ failedRefs: [A, B, C] }); c.bibleRef = ''; c.passages = [];
    await restoreEntry(c, 'record', ALL);
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, ALL);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, ALL);
  });
  await test('aborted passage restore leaves the writer untouched', async () => {
    const { context: c } = writer(); const before = plain({ bibleRef: c.bibleRef, passages: c.passages });
    const controller = new AbortController(); controller.abort();
    assert.equal(await restoreEntry(c, 'record', `${B}, ${C}`, { signal: controller.signal }), false);
    assert.deepEqual(plain({ bibleRef: c.bibleRef, passages: c.passages }), before);
  });
  await test('older single-reference free records restore without inventing additional references', async () => {
    for (const kind of ['draft', 'record']) {
      const { context: c } = writer(); c.bibleRef = ''; c.passages = [];
      assert.equal(await restoreEntry(c, kind, A), true);
      assert.equal(c.bibleRef, A); assert.equal(c.passages.length, 0);
      assert.equal(c.buildCompleteRecordData('user-1').bible_ref, A);
    }
  });
  await test('six-step first-lookup failure retains its existing recovery behavior', async () => {
    const { context: c } = writer({ mode: '6step', failedRefs: [A] }); c.bibleRef = ''; c.passages = [];
    assert.equal(await restoreEntry(c, 'record', ALL, { mode: '6step' }), true);
    assert.equal(c.book, '시편'); assert.equal(c.chapter, '23');
    assert.equal(c.bibleRef, A); assert.deepEqual(plain(c.passages.map(p => p.ref)), [A, B, C]);
    assert.equal(c.buildCompleteRecordData('user-1').bible_ref, ALL);
  });
  await test('existing Sunday and legacy free-sermon records keep their separate restore path', async () => {
    for (const kind of ['draft', 'record']) {
      for (const mode of ['sunday', 'free']) {
        const { context: c, requests } = writer();
        assert.equal(await restoreEntry(c, kind, `설교: Hope (${A}, ${B})`, { mode }), false);
        assert.equal(requests.length, 0);
      }
    }
  });
  await test('six-step and Sunday builders and backup serialization keep their existing formats', () => {
    for (const mode of ['6step', 'sunday']) {
      const { context: c } = writer({ mode }); c.sermonTitle = 'Hope';
      const expected = mode === 'sunday' ? `설교: Hope (${ALL})` : ALL;
      assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, expected);
      assert.equal(c.buildCompleteRecordData('user-1').bible_ref, expected);
      assert.equal(backupApi.mergeQtDraftRowWithBackup({}, localBackup({ mode, sermonTitle: 'Hope' })).bible_ref, expected);
    }
  });
  await test('selecting additional passages then finishing the selection persists the final passage too', async () => {
    const { context: c } = writer(); c.passages = [item(A), item(B)];
    c.fetchCurrentSelectedPassageItem = async () => item(C);
    await c.completePassageSelection();
    assert.deepEqual(plain(c.passages.map(p => p.ref)), [A, B, C]);
    assert.equal(c.buildDraftData(c.getDraftSnapshot()).bibleRef, ALL);
    assert.equal(c.loadingBible, false); assert.equal(c.bibleStep, 'done');
  });
  await test('display translation and copy/share text contain every stored reference in five languages', () => {
    const expected = {
      ko: ['요한복음 1:1-5', '시편 23:1-6', '로마서 8:1-2'],
      en: ['John 1:1-5', 'Psalms 23:1-6', 'Romans 8:1-2'],
      de: ['Johannes 1:1-5', 'Psalmen 23:1-6', 'Römer 8:1-2'],
      fr: ['Jean 1:1-5', 'Psaumes 23:1-6', 'Romains 8:1-2'],
      es: ['Juan 1:1-5', 'Salmos 23:1-6', 'Romanos 8:1-2'],
    };
    for (const [lang, refs] of Object.entries(expected)) {
      assert.equal(bibleApi.translateBibleRef(ALL, lang), refs.join(', '));
      const shared = shareApi.formatQtShareText({ qt_mode: 'free', date: '2026-12-07', bible_ref: ALL, meditation: 'Keep this reflection' }, lang);
      for (const ref of refs) assert.ok(shared.includes(ref), `${lang}: missing ${ref}`);
      assert.ok(shared.includes('Keep this reflection'));
    }
  });
  await test('free continuation starts after the last stored additional passage', () => {
    assert.deepEqual(plain(continuationApi.getNextFreePassageStart(ALL, 92)), { koreanBook: '로마서', chapter: 8, verse: 3 });
    assert.deepEqual(plain(continuationApi.getNextFreePassageStart(A, 92)), { koreanBook: '요한복음', chapter: 1, verse: 6 });
  });
  for (const { name, error } of failed) console.error(`FAIL ${name}\n${error.stack}`);
  if (failed.length) throw Error(`${failed.length} failed / ${passed.length + failed.length} free-passage regression groups`);
  console.log(`PASS free QT passages: ${passed.length} real-function regression groups; selection, draft/backup/completion/edit/retry, restore failures, existing formats, five-language sharing and continuation. No service calls.`);
}
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
