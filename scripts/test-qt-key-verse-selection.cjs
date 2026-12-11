/* Offline checks against the actual key-verse helpers and writer functions.
 * ROOTS_KEY_VERSE_TEST_ROOT can target the untouched safe-ZIP copy to reproduce
 * the original collision. No network requests or database writes.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const ROOT = path.resolve(process.env.ROOTS_KEY_VERSE_TEST_ROOT || path.join(__dirname, '..'));
const source = fs.readFileSync(path.join(ROOT, 'app/qt/write/page.tsx'), 'utf8');
const ast = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const plain = value => JSON.parse(JSON.stringify(value));
function nodeWhere(predicate, optional = false) {
  let found;
  function visit(node) { if (!found && predicate(node)) found = node; ts.forEachChild(node, visit); }
  visit(ast); if (!optional) assert.ok(found, 'Required actual writer node is missing'); return found;
}
function compile(text) {
  return ts.transpileModule(text, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
  } }).outputText;
}
function extract(name) {
  return compile(nodeWhere(node => ts.isFunctionDeclaration(node) && node.name?.text === name).getText(ast));
}
function variable(name) {
  return nodeWhere(node => ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name, true);
}
function actualMemo(name, context) {
  const declaration = variable(name);
  if (!declaration) return undefined;
  assert.ok(ts.isCallExpression(declaration.initializer), `${name} remains a memoized source calculation`);
  const factory = declaration.initializer.arguments[0];
  return vm.runInContext(compile(`(${factory.getText(ast)})()`), context);
}
function loadModules() {
  const cache = new Map(), storage = new Map();
  const sandbox = vm.createContext({ console, URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
    window: { localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key),
    } },
  });
  function load(relative) {
    const file = path.resolve(ROOT, relative);
    assert.ok(file.startsWith(ROOT + path.sep));
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    vm.runInContext(`(function(require,module,exports){${compile(fs.readFileSync(file, 'utf8'))}\n})`, sandbox, { filename: file })(id => {
      assert.ok(id.startsWith('@/') || id.startsWith('./'), `Unexpected external module ${id}`);
      const target = id.startsWith('@/') ? path.join(ROOT, id.slice(2)) : path.resolve(path.dirname(file), id);
      return load(target.endsWith('.ts') ? target : `${target}.ts`);
    }, module, module.exports);
    return module.exports;
  }
  return { load };
}
const modules = loadModules();
const api = modules.load('lib/qtKeyVerseSelection.ts');
const backupApi = modules.load('lib/qtDraftBackup.ts');
const { BOOK_NAMES } = modules.load('lib/bibleBooks.ts');
const harnessSource = fs.readFileSync(path.join(ROOT, 'scripts/test-qt-writer-protection.cjs'), 'utf8')
  .replace(/\nrun\(\)\.catch[\s\S]*$/, '\nmodule.exports = { createContext };');
const harness = { exports: {} };
new Function('require', '__dirname', 'module', harnessSource)(require, path.join(ROOT, 'scripts'), harness);

const JOHN = { book: '요한복음', chapter: '1', ref: '요한복음 1:1-5' };
const PSALM = { book: '시편', chapter: '23', ref: '시편 23:1-6' };
const JOHN2 = { book: '요한복음', chapter: '2', ref: '요한복음 2:1-5' };
const COR10 = { book: '고린도전서', chapter: '10', ref: '고린도전서 10:20-33' };
const COR11 = { book: '고린도전서', chapter: '11', ref: '고린도전서 11:1-20' };
const verse = (num, text) => ({ num, text });
const A = verse(1, 'John first verse');
const B = verse(1, 'Psalm first verse');
function make(passage, value) {
  assert.equal(typeof api.createKeyVerseSource, 'function', 'A source must include passage identity');
  return api.createKeyVerseSource(passage, value);
}
function id(value) { return api.keyVerseSourceId(value); }
function ids(text, sources) { return plain(api.getSelectedKeyVerseIds(text, sources)); }
function toggle(text, clicked, sources) {
  return api.toggleKeyVerseText(text, api.getSelectedKeyVerseIds(text, sources), clicked, sources);
}
function passageItem(passage, verses) {
  return { ...passage, startV: '1', endV: '5', endChapter: passage.chapter, cross: false, verses };
}
function writer(options = {}) {
  const { context: c, state } = harness.exports.createContext({ mode: '6step', today: '2026-12-08', ...options });
  Object.assign(c, api, {
    keyVerse: '', selectedVerseNums: [], bibleRef: JOHN.ref,
    book: JOHN.book, chapter: JOHN.chapter, startV: '1', endV: '5', endChapter: '1', crossChapter: false,
    passageVerses: [A], passages: [passageItem(JOHN, [A]), passageItem(PSALM, [B])],
    activePassageIndex: 0, keyVerseSourcesRef: { current: new Map() }, navigator: { vibrate() {} },
  });
  const queue = [];
  c.setKeyVerse = update => queue.push({ field: 'keyVerse', update });
  c.setSelectedVerseNums = update => queue.push({ field: 'selectedVerseNums', update });
  for (const name of ['normalizeVerseNum', 'selectVerse', 'buildDraftData', 'updateKeyVerseText'])
    vm.runInContext(extract(name), c);
  const sourceEffect = nodeWhere(node => ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
    && node.arguments[0]?.getText(ast).includes('keyVerseSourcesRef.current.set'), true);
  function render() {
    if (variable('currentKeyVerseSources')) {
      c.currentKeyVerseSources = actualMemo('currentKeyVerseSources', c);
      c.keyVerseSources = actualMemo('keyVerseSources', c);
      c.selectedVerseNums = api.getSelectedKeyVerseIds(c.keyVerse, c.keyVerseSources);
    }
    if (sourceEffect) vm.runInContext(compile(`(${sourceEffect.arguments[0].getText(ast)})()`), c);
  }
  function flush() {
    const pending = queue.splice(0);
    // React processes each hook's queued updates against one render snapshot;
    // it does not rerender after every setter in a single event batch.
    for (const field of ['keyVerse', 'selectedVerseNums']) {
      for (const item of pending.filter(item => item.field === field))
        c[field] = typeof item.update === 'function' ? item.update(c[field]) : item.update;
    }
    render();
  }
  render();
  return { context: c, state, render, flush,
    click(passage, value, shouldFlush = true) { c.selectVerse(value.text, value.num, passage); if (shouldFlush) flush(); },
  };
}

function replacePassages(w, items) {
  const first = items[0];
  Object.assign(w.context, {
    passages: items, passageVerses: first.verses, bibleRef: first.ref,
    book: first.book, chapter: first.chapter, startV: first.startV, endV: first.endV,
    endChapter: first.endChapter, crossChapter: first.cross,
  });
  w.render();
}

async function run() {
  const passed = [], failed = [];
  async function test(name, action) {
    try { await action(); passed.push(name); }
    catch (error) { failed.push({ name, error }); }
  }
  await test('actual writer selects the same verse number in two books independently', () => {
    const w = writer(); w.click(JOHN, A); w.click(PSALM, B);
    assert.ok(w.context.keyVerse.includes(A.text)); assert.ok(w.context.keyVerse.includes(B.text));
    assert.equal(w.context.selectedVerseNums.length, 2);
    w.click(JOHN, A);
    assert.ok(!w.context.keyVerse.includes(A.text)); assert.ok(w.context.keyVerse.includes(B.text));
    assert.equal(w.context.selectedVerseNums.length, 1);
  });
  await test('two rapid taps on one verse cancel before a React render', () => {
    const w = writer(); w.click(JOHN, A, false); w.click(JOHN, A, false); w.flush();
    assert.equal(w.context.keyVerse, ''); assert.equal(w.context.selectedVerseNums.length, 0);
  });
  await test('rapid taps on different passages retain both selections', () => {
    const w = writer(); w.click(JOHN, A, false); w.click(PSALM, B, false); w.flush();
    assert.ok(w.context.keyVerse.includes(A.text)); assert.ok(w.context.keyVerse.includes(B.text));
    assert.equal(w.context.selectedVerseNums.length, 2);
  });
  await test('same number in different chapters has a different identity', () => {
    assert.notEqual(id(make(JOHN, A)), id(make(JOHN2, A)));
    assert.notEqual(id(make(JOHN, A)), id(make(PSALM, B)));
    assert.equal(id(make(JOHN, A)), id(make(JOHN, verse(' 1 ', A.text))));
  });
  await test('overlapping passages share one identity for the same actual verse', () => {
    const first = make(JOHN, A), overlap = make({ ...JOHN, ref: '요한복음 1:1-10' }, A);
    assert.equal(id(first), id(overlap));
    const sources = [first, overlap];
    const selected = toggle('', first, sources);
    assert.equal(ids(selected, sources).length, 1);
    assert.equal(toggle(selected, overlap, sources), '');
  });
  await test('book aliases and five-language book names identify the same verse', () => {
    const expected = id(make(JOHN, A));
    for (const book of ['요', 'John', 'Johannes', 'Jean', 'Juan'])
      assert.equal(id(make({ book, chapter: '1', ref: `${book} 1:1-5` }, A)), expected, book);
  });
  await test('all 66 books retain one identity across all five supported display languages', () => {
    const canonicalIds = [];
    assert.equal(Object.keys(BOOK_NAMES).length, 5);
    for (let index = 0; index < 66; index++) {
      const expected = id(make({ book: BOOK_NAMES.KO[index], chapter: '1' }, A));
      canonicalIds.push(expected);
      for (const [language, books] of Object.entries(BOOK_NAMES)) {
        assert.equal(books.length, 66, language);
        assert.equal(id(make({ book: books[index], chapter: '1', ref: `${books[index]} 1:1-5` }, A)), expected,
          `${language} book ${index + 1}: ${books[index]}`);
      }
    }
    assert.equal(new Set(canonicalIds).size, 66, 'Different books must remain distinct');
    assert.equal(id(make({ book: '몬', chapter: '1' }, A)), id(make({ book: 'Philemon', chapter: '1' }, A)));
    assert.equal(id(make({ book: '빌레몬', chapter: '1' }, A)), id(make({ book: '빌레몬서', chapter: '1' }, A)));
  });
  await test('a qualified saved quote restores after the reference display language changes', () => {
    const stored = make({ book: 'John', chapter: '1', ref: 'John 1:1-5' }, A);
    // Keep an actual older full-reference string here: a new single-book
    // selection now deliberately writes the compact chapter:verse format.
    const selected = `${stored.reference} ${stored.text}`;
    const reopened = make(JOHN, A);
    assert.deepEqual(ids(selected, [reopened]), [id(reopened)]);
    assert.equal(toggle(selected, reopened, [reopened]), '');
  });
  await test('automatic quotations sort by book, chapter and numeric verse rather than click order', () => {
    const sources = [make(JOHN, verse(10, 'Verse ten')), make(JOHN2, verse(1, 'Second chapter')),
      make(JOHN, verse(2, 'Verse two')), make(PSALM, B)];
    let text = '';
    for (const item of sources) text = toggle(text, item, sources);
    assert.ok(text.indexOf(B.text) < text.indexOf('Verse two'));
    assert.ok(text.indexOf('Verse two') < text.indexOf('Verse ten'));
    assert.ok(text.indexOf('Verse ten') < text.indexOf('Second chapter'));
  });
  await test('chapter-qualified and bridged verse numbers retain canonical coordinates', () => {
    const chapter20 = { book: '요한복음', chapter: '20', ref: '요한복음 20:20-23' };
    const bridge = make(chapter20, verse('22-23', 'Combined bridge'));
    assert.equal(id(bridge), id(make(chapter20, verse('20:22-23', 'Combined bridge'))));
    assert.equal(id(bridge), id(make(chapter20, verse('20:22–23', 'Combined bridge'))));
    const crossed = make({ ...chapter20, chapter: '19', ref: '요한복음 19:40-20:23' }, verse('20:22-23', 'Combined bridge'));
    assert.equal(id(crossed), id(bridge));
  });
  await test('new stored lines retain readable references even when two source texts are identical', () => {
    const a = make(JOHN, verse(1, 'Identical text')), b = make(PSALM, verse(1, 'Identical text'));
    const selected = toggle('', b, [a, b]);
    assert.ok(selected.includes(b.reference)); assert.deepEqual(ids(selected, [a, b]), [id(b)]);
    const copied = JSON.parse(JSON.stringify({ key_verse: selected })).key_verse;
    assert.deepEqual(ids(copied, [a, b]), [id(b)]);
    assert.equal(toggle(copied, b, [a, b]), '');
  });
  await test('selecting and deselecting preserves user notes, numbered notes and blank lines', () => {
    const a = make(JOHN, A), b = make(PSALM, B), sources = [a, b];
    const manual = '  My own reflection  \n\n1 A numbered note\n';
    let text = toggle(manual, a, sources); text = toggle(text, b, sources);
    assert.ok(text.startsWith(manual)); text = toggle(text, a, sources); text = toggle(text, b, sources);
    assert.equal(text, manual);
  });
  await test('editing an automatic quote makes the edited words user-owned', () => {
    const a = make(JOHN, A), b = make(PSALM, B), sources = [a, b];
    const edited = toggle('', a, sources).replace(A.text, 'My paraphrase');
    assert.deepEqual(ids(edited, sources), []);
    const selected = toggle(edited, b, sources);
    assert.ok(selected.includes('My paraphrase'));
    assert.equal(toggle(selected, b, sources), edited);
  });
  await test('multiline source text is removed only as a complete exact block', () => {
    const a = make(JOHN, verse(1, 'First source line\nSecond source line'));
    const text = toggle('A handwritten note', a, [a]);
    assert.ok(text.includes(a.text)); assert.equal(ids(text, [a]).length, 1);
    assert.equal(toggle(text, a, [a]), 'A handwritten note');
    const edited = text.replace('Second source line', 'My added explanation');
    assert.deepEqual(ids(edited, [a]), []);
  });
  await test('legacy numeric-only lines restore by exact text without guessing a shared number', () => {
    const a = make(JOHN, A), b = make(PSALM, B);
    assert.deepEqual(ids(`1 ${A.text}`, [a, b]), [id(a)]);
    assert.deepEqual(ids('1 My own numbered note', [a, b]), []);
    assert.equal(toggle(`1 ${A.text}`, a, [a, b]), '');
  });
  await test('ambiguous legacy lines remain user text instead of selecting the wrong passage', () => {
    const a = make(JOHN, verse(1, 'Shared wording')), b = make(PSALM, verse(1, 'Shared wording'));
    const legacy = '1 Shared wording'; assert.deepEqual(ids(legacy, [a, b]), []);
    const text = toggle(legacy, b, [a, b]); assert.ok(text.startsWith(legacy));
    assert.equal(toggle(text, b, [a, b]), legacy);
  });
  await test('manual numeric text that is not an exact source match never receives a highlight', () => {
    const w = writer(); w.context.keyVerse = '1 This is my own note'; w.render();
    assert.equal(w.context.selectedVerseNums.length, 0);
    w.click(PSALM, B); assert.ok(w.context.keyVerse.startsWith('1 This is my own note'));
    w.click(PSALM, B); assert.equal(w.context.keyVerse, '1 This is my own note');
  });
  await test('translation reload can deselect the exact older wording without adding a duplicate', () => {
    const w = writer(); w.click(JOHN, A);
    const old = w.context.keyVerse;
    const changed = verse(1, 'John in another translation');
    w.context.passages = [passageItem(JOHN, [changed]), passageItem(PSALM, [B])]; w.render();
    assert.equal(w.context.selectedVerseNums.length, 1);
    w.click(JOHN, changed); assert.equal(w.context.keyVerse, '');
    assert.ok(old.includes(A.text));
  });
  await test('unrelated old cached passages do not misidentify a legacy quote', () => {
    const w = writer(); w.click(JOHN, A); w.context.keyVerse = `1 ${A.text}`;
    w.context.passages = [passageItem(PSALM, [verse(1, A.text)])]; w.render();
    const expected = make(PSALM, verse(1, A.text));
    assert.deepEqual(plain(w.context.selectedVerseNums), [id(expected)]);
  });
  await test('draft snapshot, device backup and completed record preserve the same selected text', () => {
    const w = writer(); w.click(JOHN, A); w.click(PSALM, B);
    const text = w.context.keyVerse, snapshot = w.context.getDraftSnapshot();
    assert.equal(snapshot.keyVerse, text);
    assert.equal(w.context.buildDraftData(snapshot).keyVerse, text);
    assert.equal(w.context.buildCompleteRecordData('user-1').key_verse, text);
    w.context.persistDraftBackup(snapshot);
    assert.equal(w.state.savedSnapshots.at(-1).keyVerse, text);
    const backup = w.state.savedSnapshots.at(-1);
    assert.equal(backupApi.mergeQtDraftRowWithBackup({}, backup).key_verse, text);
    for (const kind of ['draft', 'record']) {
      const reopened = writer(); reopened.context[kind] = { key_verse: text };
      const actualRestore = nodeWhere(node => ts.isIfStatement(node) && node.expression.getText(ast) === `${kind}.key_verse`);
      vm.runInContext(compile(actualRestore.getText(ast)), reopened.context); reopened.flush();
      assert.equal(reopened.context.selectedVerseNums.length, 2, kind);
      reopened.click(JOHN, A); assert.ok(reopened.context.keyVerse.includes(B.text));
    }
  });
  await test('actual key-verse text editor keeps its draft backup coherent', () => {
    const w = writer(); w.click(JOHN, A); w.context.updateKeyVerseText('My manually edited quote'); w.flush();
    assert.equal(w.context.keyVerse, 'My manually edited quote');
    assert.equal(w.state.savedSnapshots.at(-1).keyVerse, 'My manually edited quote');
    assert.equal(w.context.selectedVerseNums.length, 0);
  });
  await test('real completion and edit save preserve selections without advancing edit progress', async () => {
    const w = writer(); w.click(JOHN, A); w.click(PSALM, B);
    const text = w.context.keyVerse;
    await w.context.save({ visibility: 'private', partnerRecipientIds: [] });
    assert.equal(w.state.rows[0].key_verse, text); assert.equal(w.state.progress.length, 1);
    const edited = writer({ edit: true, rows: [{ id: 'record-edit', user_id: 'user-1', date: '2026-12-08', is_draft: false }] });
    edited.context.keyVerse = text; edited.render(); await edited.context.save();
    assert.equal(edited.state.rows[0].key_verse, text);
    assert.equal(edited.state.progress.length, 0); assert.equal(edited.state.adventCompletions.length, 0);
  });
  await test('actual verse-row highlight and click use the active passage identity', () => {
    const w = writer(); w.click(JOHN, A);
    const row = nodeWhere(node => ts.isArrowFunction(node) && ts.isBlock(node.body)
      && node.body.getText(ast).includes('const verseId = normalizeVerseNum(v.num)'));
    const declarations = row.body.statements.filter(ts.isVariableStatement);
    function renderRow(activePassage, value) {
      Object.assign(w.context, { activePassage, v: value, showSelectedVerses: true, allowVerseSelection: true });
      return vm.runInContext(compile(`(() => {${declarations.map(n => n.getText(ast)).join('\n')}\nreturn isSelected;})()`), w.context);
    }
    assert.equal(renderRow(passageItem(JOHN, [A]), A), true);
    assert.equal(renderRow(passageItem(PSALM, [B]), B), false);
    const clickAttribute = nodeWhere(node => ts.isJsxAttribute(node) && node.name.getText(ast) === 'onClick'
      && node.initializer?.getText(ast).includes('selectVerse(String(v.text)'));
    let args;
    w.context.selectVerse = (...value) => { args = value; };
    vm.runInContext(compile(`(${clickAttribute.initializer.expression.getText(ast)})()`), w.context);
    assert.equal(args[2], w.context.activePassage);
  });
  await test('legacy helper inputs retain numeric sorting and exact-text ownership', () => {
    const sources = [verse(10, 'Ten'), verse(2, 'Two'), verse('20:22-23', 'Bridge')];
    let text = api.toggleKeyVerseText('A note', [], sources[0], sources);
    text = api.toggleKeyVerseText(text, ['10'], sources[1], sources);
    assert.ok(text.indexOf('2 Two') < text.indexOf('10 Ten'));
    assert.ok(text.startsWith('A note'));
    assert.ok(api.compareKeyVerseIds('20:22-23', '20:24') < 0);
    text = api.toggleKeyVerseText(text, ['2', '10'], sources[0], sources);
    assert.equal(text, 'A note\n2 Two');
  });
  await test('actual cross-chapter reading writes chapter:verse without repeating its one book', () => {
    const passage = { ...COR10, ref: '고린도전서 10:20-11:3' };
    const first = verse('10:20', 'First Corinthians chapter ten');
    const next = verse('11:3', 'First Corinthians chapter eleven');
    const item = { ...passageItem(passage, [first, next]), endChapter: '11', cross: true };
    const w = writer(); replacePassages(w, [item]);
    w.click(passage, next); w.click(passage, first);
    assert.equal(w.context.keyVerse,
      '10:20 First Corinthians chapter ten\n11:3 First Corinthians chapter eleven');
    assert.equal(w.context.selectedVerseNums.length, 2);
    w.click(passage, first);
    assert.equal(w.context.keyVerse, '11:3 First Corinthians chapter eleven');
    w.click(passage, next); assert.equal(w.context.keyVerse, '');
  });
  await test('separate passages from one book use compact chapter references with independent identities', () => {
    const first = verse(20, 'Chapter ten verse twenty');
    const next = verse(20, 'Chapter eleven verse twenty');
    const w = writer(); replacePassages(w,
      [passageItem(COR10, [first]), passageItem(COR11, [next])]);
    w.click(COR11, next);
    assert.equal(w.context.keyVerse, '11:20 Chapter eleven verse twenty');
    w.click(COR10, first);
    assert.equal(w.context.keyVerse, '10:20 Chapter ten verse twenty\n11:20 Chapter eleven verse twenty');
    assert.deepEqual(plain(w.context.selectedVerseNums), [id(make(COR10, first)), id(make(COR11, next))]);
    w.click(COR10, first);
    assert.equal(w.context.keyVerse, '11:20 Chapter eleven verse twenty');
    assert.deepEqual(plain(w.context.selectedVerseNums), [id(make(COR11, next))]);
  });
  await test('one chapter retains original verse-only labels while mixed-book readings retain book names from the first click', () => {
    const single = make(COR10, verse(20, 'Single chapter quote'));
    assert.equal(toggle('', single, [single]), '20 Single chapter quote');
    assert.deepEqual(ids('20 Single chapter quote', [single]), [id(single)]);
    // The mistaken chapter-prefixed format must remain readable after repair.
    assert.deepEqual(ids('10:20 Single chapter quote', [single]), [id(single)]);
    const w = writer(); w.click(JOHN, A);
    assert.equal(w.context.keyVerse, `요한복음 1:1 ${A.text}`);
    w.click(PSALM, B);
    assert.equal(w.context.keyVerse, `시편 23:1 ${B.text}\n요한복음 1:1 ${A.text}`);
  });
  await test('Korean aliases and five-language names count as one book and chapter for original verse-only labels', () => {
    const names = ['고전', ...Object.values(BOOK_NAMES).map(books => books[45])];
    const sources = names.map(book => make({ book, chapter: '10', ref: `${book} 10:20-33` },
      verse(20, 'Same First Corinthians verse')));
    assert.equal(new Set(sources.map(id)).size, 1);
    for (const clicked of sources) {
      const selected = toggle('', clicked, sources);
      assert.equal(selected, '20 Same First Corinthians verse');
      assert.deepEqual(ids(selected, sources), [id(clicked)]);
      assert.equal(toggle(selected, clicked, sources), '');
    }
  });
  await test('identical verse wording in different chapters remains unambiguous in compact quotes', () => {
    const a = make(COR10, verse(20, 'Same source words'));
    const b = make(COR11, verse(20, 'Same source words'));
    const sources = [a, b];
    let text = toggle('', b, sources); text = toggle(text, a, sources);
    assert.equal(text, '10:20 Same source words\n11:20 Same source words');
    assert.deepEqual(ids(text, sources), [id(a), id(b)]);
    text = toggle(text, a, sources);
    assert.equal(text, '11:20 Same source words');
    assert.deepEqual(ids(text, sources), [id(b)]);
  });
  await test('compact quotations survive draft, backup, completed-record and reopened-record paths', () => {
    const first = verse(20, 'Compact saved first verse');
    const next = verse(3, 'Compact saved second verse');
    const items = [passageItem(COR10, [first]), passageItem(COR11, [next])];
    const w = writer(); replacePassages(w, items);
    w.click(COR10, first); w.click(COR11, next);
    const text = '10:20 Compact saved first verse\n11:3 Compact saved second verse';
    assert.equal(w.context.keyVerse, text);
    const snapshot = w.context.getDraftSnapshot();
    assert.equal(snapshot.keyVerse, text);
    assert.equal(w.context.buildDraftData(snapshot).keyVerse, text);
    assert.equal(w.context.buildCompleteRecordData('user-1').key_verse, text);
    w.context.persistDraftBackup(snapshot);
    const backup = w.state.savedSnapshots.at(-1);
    assert.equal(backupApi.mergeQtDraftRowWithBackup({}, backup).key_verse, text);
    for (const kind of ['draft', 'record']) {
      const reopened = writer(); replacePassages(reopened, items);
      reopened.context[kind] = { key_verse: text };
      const restore = nodeWhere(node => ts.isIfStatement(node) && node.expression.getText(ast) === `${kind}.key_verse`);
      vm.runInContext(compile(restore.getText(ast)), reopened.context); reopened.flush();
      assert.equal(reopened.context.selectedVerseNums.length, 2, kind);
      reopened.click(COR10, first);
      assert.equal(reopened.context.keyVerse, '11:3 Compact saved second verse', kind);
    }
  });
  await test('ambiguous compact quotes never select a different book with the same coordinates and text', () => {
    const mark = { book: '마가복음', chapter: '1', ref: '마가복음 1:1-5' };
    const a = make(JOHN, verse(1, 'Shared wording'));
    const b = make(mark, verse(1, 'Shared wording'));
    const sources = [a, b], compact = '1:1 Shared wording';
    assert.deepEqual(ids(compact, sources), []);
    const selected = toggle(compact, b, sources);
    assert.equal(selected, `${compact}\n마가복음 1:1 Shared wording`);
    assert.deepEqual(ids(selected, sources), [id(b)]);
    assert.equal(toggle(selected, b, sources), compact);
  });
  await test('rapid taps preserve compact single-book selections before a React render', () => {
    const first = verse(20, 'Rapid compact first');
    const next = verse(3, 'Rapid compact second');
    const w = writer(); replacePassages(w,
      [passageItem(COR10, [first]), passageItem(COR11, [next])]);
    w.click(COR10, first, false); w.click(COR11, next, false); w.flush();
    const expected = '10:20 Rapid compact first\n11:3 Rapid compact second';
    assert.equal(w.context.keyVerse, expected); assert.equal(w.context.selectedVerseNums.length, 2);
    w.click(COR10, first, false); w.click(COR10, first, false); w.flush();
    assert.equal(w.context.keyVerse, expected); assert.equal(w.context.selectedVerseNums.length, 2);
  });
  await test('single-chapter verse-only bridge references preserve multiline exact ownership and manual notes', () => {
    const source = make({ book: '요한복음', chapter: '20', ref: '요한복음 20:22-23' },
      verse('20:22-23', 'First bridge line\nSecond bridge line'));
    const manual = '  My reflection  \n\n1 A numbered note\n';
    const selected = toggle(manual, source, [source]);
    assert.equal(selected, `${manual}\n22-23 First bridge line\nSecond bridge line`);
    assert.deepEqual(ids(selected, [source]), [id(source)]);
    assert.equal(toggle(selected, source, [source]), manual);
    for (const reference of ['20:22-23', '요한복음 20:22-23']) {
      const older = `${manual}\n${reference} ${source.text}`;
      assert.deepEqual(ids(older, [source]), [id(source)]);
      assert.equal(toggle(older, source, [source]), manual);
    }
    const edited = selected.replace('Second bridge line', 'My added explanation');
    assert.deepEqual(ids(edited, [source]), []);
  });
  await test('actual single-chapter writer restores verse-only labels for 11:2, 11:3 and 11:12', () => {
    const second = verse(2, 'Second verse');
    const third = verse(3, 'Third verse');
    const twelfth = verse(12, 'Twelfth verse');
    const w = writer(); replacePassages(w, [passageItem(COR11, [second, third, twelfth])]);
    w.click(COR11, twelfth); w.click(COR11, second); w.click(COR11, third);
    assert.equal(w.context.keyVerse, '2 Second verse\n3 Third verse\n12 Twelfth verse');
    assert.deepEqual(plain(w.context.selectedVerseNums),
      [id(make(COR11, second)), id(make(COR11, third)), id(make(COR11, twelfth))]);
    w.click(COR11, third);
    assert.equal(w.context.keyVerse, '2 Second verse\n12 Twelfth verse');
    w.click(COR11, twelfth, false); w.click(COR11, twelfth, false); w.flush();
    assert.equal(w.context.keyVerse, '2 Second verse\n12 Twelfth verse');
    w.click(COR11, second); w.click(COR11, twelfth);
    assert.equal(w.context.keyVerse, '');
  });
  await test('two selected ranges in the same chapter still use verse-only labels', () => {
    const firstRange = { ...COR11, ref: '고린도전서 11:1-5' };
    const secondRange = { ...COR11, ref: '고린도전서 11:12-16' };
    const first = verse(2, 'First range verse');
    const next = verse(12, 'Second range verse');
    const w = writer(); replacePassages(w,
      [passageItem(firstRange, [first]), passageItem(secondRange, [next])]);
    w.click(secondRange, next); w.click(firstRange, first);
    assert.equal(w.context.keyVerse, '2 First range verse\n12 Second range verse');
    assert.equal(w.context.selectedVerseNums.length, 2);
  });
  await test('a chapter-qualified row in a single chapter writes and restores the bare verse number', () => {
    const raw = verse('11:2', 'Qualified row quote');
    const item = passageItem(COR11, [raw]);
    const w = writer(); replacePassages(w, [item]);
    w.click(COR11, raw);
    assert.equal(w.context.keyVerse, '2 Qualified row quote');
    assert.deepEqual(plain(w.context.selectedVerseNums), [id(make(COR11, raw))]);
    w.click(COR11, raw); assert.equal(w.context.keyVerse, '');
  });
  await test('verse-only quotations survive draft, backup, record restore and actual completion and edit saves', async () => {
    const second = verse('11:2', 'Saved second verse');
    const twelfth = verse(12, 'Saved twelfth verse');
    const items = [passageItem(COR11, [second, twelfth])];
    const expected = '2 Saved second verse\n12 Saved twelfth verse';
    const w = writer(); replacePassages(w, items);
    w.click(COR11, twelfth); w.click(COR11, second);
    assert.equal(w.context.keyVerse, expected);
    const snapshot = w.context.getDraftSnapshot();
    assert.equal(snapshot.keyVerse, expected);
    assert.equal(w.context.buildDraftData(snapshot).keyVerse, expected);
    assert.equal(w.context.buildCompleteRecordData('user-1').key_verse, expected);
    w.context.persistDraftBackup(snapshot);
    assert.equal(backupApi.mergeQtDraftRowWithBackup({}, w.state.savedSnapshots.at(-1)).key_verse, expected);
    for (const kind of ['draft', 'record']) {
      const reopened = writer(); replacePassages(reopened, items);
      reopened.context[kind] = { key_verse: expected };
      const restore = nodeWhere(node => ts.isIfStatement(node) && node.expression.getText(ast) === `${kind}.key_verse`);
      vm.runInContext(compile(restore.getText(ast)), reopened.context); reopened.flush();
      assert.equal(reopened.context.selectedVerseNums.length, 2, kind);
      reopened.click(COR11, second);
      assert.equal(reopened.context.keyVerse, '12 Saved twelfth verse', kind);
    }
    await w.context.save({ visibility: 'private', partnerRecipientIds: [] });
    assert.equal(w.state.rows[0].key_verse, expected);
    assert.equal(w.state.progress.length, 1);
    const edited = writer({ edit: true, rows: [{ id: 'record-edit', user_id: 'user-1', date: '2026-12-08', is_draft: false }] });
    replacePassages(edited, items);
    edited.context.keyVerse = expected; edited.render();
    await edited.context.save();
    assert.equal(edited.state.rows[0].key_verse, expected);
    assert.equal(edited.state.progress.length, 0);
    assert.equal(edited.state.adventCompletions.length, 0);
  });
  await test('older bare, chapter-prefixed and full-book single-chapter quotes restore and deselect without rewriting notes', () => {
    const value = verse('11:2', 'Older source wording');
    const items = [passageItem(COR11, [value])];
    const manual = '  My handwritten note  ';
    for (const prefix of ['2', '11:2', '고린도전서 11:2']) {
      const stored = `${manual}\n${prefix} ${value.text}`;
      const w = writer(); replacePassages(w, items);
      w.context.draft = { key_verse: stored };
      const restore = nodeWhere(node => ts.isIfStatement(node) && node.expression.getText(ast) === 'draft.key_verse');
      vm.runInContext(compile(restore.getText(ast)), w.context); w.flush();
      assert.equal(w.context.keyVerse, stored);
      assert.deepEqual(plain(w.context.selectedVerseNums), [id(make(COR11, value))]);
      w.click(COR11, value); assert.equal(w.context.keyVerse, manual);
      w.click(COR11, value); assert.equal(w.context.keyVerse, `${manual}\n2 ${value.text}`);
    }
  });
  await test('ambiguous bare quotes from chapter-qualified rows never select the wrong chapter', () => {
    const a = make(COR10, verse('10:2', 'Repeated source wording'));
    const b = make(COR11, verse('11:2', 'Repeated source wording'));
    const sources = [a, b], legacy = '2 Repeated source wording';
    assert.deepEqual(ids(legacy, sources), []);
    const selected = toggle(legacy, b, sources);
    assert.equal(selected, `${legacy}\n11:2 Repeated source wording`);
    assert.deepEqual(ids(selected, sources), [id(b)]);
    assert.equal(toggle(selected, b, sources), legacy);
  });
  for (const { name, error } of failed) console.error(`FAIL ${name}\n${error.stack}`);
  if (failed.length) throw Error(`${failed.length} failed / ${passed.length + failed.length} key-verse regression groups`);
  console.log(`PASS QT key verse selection: ${passed.length} real-function regression groups; verse-only single-chapter/chapter-qualified single-book/full mixed-book labels, cross-passage identities, rapid taps, notes, translation, draft/backup/completion/edit and actual verse-row wiring. No service calls.`);
}
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
