/* Offline regression checks execute actual TypeScript modules and components.
 * Run: node scripts/test-android-required-update.cjs (after npm ci).
 * The release is enabled by default. Use --expect-disabled for a paused rollout.
 * Browser, React lifecycle and Capacitor APIs are controlled test doubles.
 * No network requests, real storage, native app or store access occurs.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const plain = value => value == null ? value : JSON.parse(JSON.stringify(value));

function compiler(root) {
  const explicit = process.env.ROOTS_UPDATE_TEST_TYPESCRIPT;
  return require(explicit || require.resolve('typescript', { paths: [root] }));
}

function createRuntime(root, options = {}) {
  const ts = compiler(root);
  const state = {
    native: true, platform: 'android', version: '2.2.6', build: '21',
    href: 'https://www.christian-roots.com/',
    userAgent: 'Mozilla/5.0 (Linux; Android 15)', navigatorPlatform: 'Linux armv8l',
    maxTouchPoints: 5, width: 412, height: 915,
    ...options,
  };
  const storage = options.storage || new Map();
  const calls = { appInfo: 0, reads: [], writes: [], navigations: [], listeners: [], pendingInfo: [], pendingListenerHandles: [], historyBack: 0, replacements: [] };
  const documentEvents = new Map(), frames = new Map();
  const mountedViews = new Set();
  let nextFrame = 0, activeHooks = null;
  class Element {
    constructor() { this.isConnected = true; this.focusCount = 0; }
    focus() { this.focusCount++; document.activeElement = this; }
  }
  const document = {
    body: { style: { overflow: 'auto' } }, activeElement: null,
    querySelector(selector) {
      assert.equal(selector, '[data-required-update-blocking="true"]');
      let found = null;
      for (const hooks of mountedViews) walk(hooks.node, node => { if (node.props?.['data-required-update-blocking'] === 'true') found = node; });
      return found;
    },
    addEventListener(name, callback) { if (!documentEvents.has(name)) documentEvents.set(name, new Set()); documentEvents.get(name).add(callback); },
    removeEventListener(name, callback) { documentEvents.get(name)?.delete(callback); },
  };
  const previousFocus = new Element(); document.activeElement = previousFocus;
  let url = new URL(state.href);
  const location = {};
  for (const name of ['hostname', 'search', 'origin', 'protocol', 'host', 'pathname'])
    Object.defineProperty(location, name, { get: () => url[name] });
  Object.defineProperty(location, 'href', {
    get: () => url.href,
    set: target => { calls.navigations.push(target); url = new URL(target, url); },
  });
  const window = {
    location,
    history: { length: state.historyLength ?? 2, back() { calls.historyBack++; } },
    navigator: { userAgent: state.userAgent, platform: state.navigatorPlatform, maxTouchPoints: state.maxTouchPoints },
    screen: { width: state.width, height: state.height },
    localStorage: {
      getItem(key) { calls.reads.push(key); if (state.storageReadError) throw Error('Storage unavailable'); return storage.get(key) ?? null; },
      setItem(key, value) { if (state.storageWriteError) throw Error('Storage unavailable'); calls.writes.push([key, String(value)]); storage.set(key, String(value)); },
    },
  };
  const App = {
    async getInfo() {
      calls.appInfo++; if (state.appInfoError) throw Error('Native plugin unavailable');
      if (state.deferInfo) return new Promise(resolve => calls.pendingInfo.push(resolve));
      return { version: state.version, build: state.build };
    },
    addListener(name, callback) {
      const descriptor = { name, callback, removed: false, removeCount: 0 };
      calls.listeners.push(descriptor);
      const handle = { async remove() { descriptor.removed = true; descriptor.removeCount++; } };
      if (state.deferListenerHandle) return new Promise(resolve => calls.pendingListenerHandles.push(() => resolve(handle)));
      return Promise.resolve(handle);
    },
  };
  const Capacitor = {
    isNativePlatform: () => state.native,
    getPlatform: () => state.platform,
    isPluginAvailable: () => state.pluginAvailable !== false,
  };
  const react = {
    useState(initial) {
      const hooks = activeHooks, index = hooks.cursor++;
      if (!hooks.values.has(index)) hooks.values.set(index, typeof initial === 'function' ? initial() : initial);
      return [hooks.values.get(index), next => {
        hooks.stateWrites++;
        const value = typeof next === 'function' ? next(hooks.values.get(index)) : next;
        if (value !== hooks.values.get(index)) { hooks.values.set(index, value); hooks.dirty = true; }
      }];
    },
    useRef(initial) {
      const hooks = activeHooks, index = hooks.cursor++;
      if (!hooks.values.has(index)) hooks.values.set(index, { current: initial });
      return hooks.values.get(index);
    },
    useEffect(effect, dependencies) {
      const hooks = activeHooks, index = hooks.cursor++, previous = hooks.effects.get(index);
      if (previous && dependencies && previous.dependencies && dependencies.length === previous.dependencies.length
        && dependencies.every((value, i) => Object.is(value, previous.dependencies[i]))) return;
      hooks.pending.push(() => {
        if (previous?.cleanup) previous.cleanup();
        hooks.effects.set(index, { dependencies, cleanup: effect() });
      });
    },
  };
  const jsx = (type, props) => ({ type, props: props || {} });
  const router = { replace: target => calls.replacements.push(target) };
  const cache = new Map();
  function load(relative) {
    const absolute = path.resolve(root, relative);
    if (cache.has(absolute)) return cache.get(absolute);
    let source = fs.readFileSync(absolute, 'utf8');
    if (relative === 'lib/requiredUpdate.ts' && state.enableAndroidCampaign !== undefined) {
      const flag = /export const ANDROID_REQUIRED_UPDATE_ENABLED = (?:false|true);/g;
      assert.equal((source.match(flag) || []).length, 1, 'Only the Android campaign flag may be toggled in memory');
      source = source.replace(flag, `export const ANDROID_REQUIRED_UPDATE_ENABLED = ${state.enableAndroidCampaign};`);
    }
    const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }, fileName: absolute });
    const module = { exports: {} };
    cache.set(absolute, module.exports);
    const requireMock = name => {
      if (name === '@capacitor/app') return { App };
      if (name === '@capacitor/core') return { Capacitor };
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'fragment' };
      if (name === 'next/navigation') return { usePathname: () => state.pathname || '/', useRouter: () => router };
      if (name === 'lucide-react') return { Download: props => jsx('svg', props) };
      if (name === '@/lib/useLang') return { useLang: () => state.lang || 'ko' };
      if (name.startsWith('@/')) {
        const base = name.slice(2), extension = fs.existsSync(path.join(root, `${base}.ts`)) ? '.ts' : '.tsx';
        return load(`${base}${extension}`);
      }
      throw Error(`Unmocked import denied: ${name}`);
    };
    const context = { module, exports: module.exports, require: requireMock, URL, URLSearchParams, console,
      document, HTMLElement: Element,
      requestAnimationFrame: callback => { const id = ++nextFrame; frames.set(id, callback); return id; },
      cancelAnimationFrame: id => frames.delete(id),
    };
    if (state.hasWindow !== false) context.window = window;
    vm.runInNewContext(output.outputText, context, { filename: absolute, timeout: 1000 });
    return module.exports;
  }
  function walk(node, visit) {
    if (node == null || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(child => walk(child, visit)); return; }
    visit(node); walk(node.props?.children, visit);
  }
  function mount(component, props = {}) {
    const hooks = { values: new Map(), effects: new Map(), pending: [], cursor: 0, dirty: false, stateWrites: 0, node: null, mounted: true };
    function render() {
      hooks.cursor = 0; hooks.dirty = false; activeHooks = hooks;
      try { hooks.node = component(props); } finally { activeHooks = null; }
      walk(hooks.node, node => { if (node.props?.ref && typeof node.props.ref === 'object') node.props.ref.current ||= new Element(); });
      while (hooks.pending.length) hooks.pending.shift()();
      return hooks.node;
    }
    mountedViews.add(hooks); render();
    return {
      hooks, render, get node() { return hooks.node; },
      async flush() { for (let i = 0; i < 12; i++) { await Promise.resolve(); if (hooks.mounted && hooks.dirty) render(); } return hooks.node; },
      unmount() { hooks.mounted = false; mountedViews.delete(hooks); for (const effect of hooks.effects.values()) effect.cleanup?.(); hooks.effects.clear(); },
    };
  }
  return { root, state, window, document, previousFocus, storage, calls, load, plain, mount, walk,
    emit(name, event) { for (const item of calls.listeners) if (!item.removed && item.name === name) item.callback(event); },
    documentEvent(name, event) { for (const callback of documentEvents.get(name) || []) callback(event); },
    documentListenerCount() { return [...documentEvents.values()].reduce((sum, entries) => sum + entries.size, 0); },
    flushFrames() { for (const [id, callback] of [...frames]) { frames.delete(id); callback(); } },
    resolveInfo(info) { for (const resolve of calls.pendingInfo.splice(0)) resolve(info || { version: state.version, build: state.build }); },
    resolveListenerHandles() { for (const resolve of calls.pendingListenerHandles.splice(0)) resolve(); },
  };
}

// Select source AST nodes, then execute their original expressions. This avoids
// duplicating Home's visibility rules in the tests or mounting a fake React app.
function homeNodes(root) {
  const ts = compiler(root), filename = path.join(root, 'app/page.tsx');
  const source = fs.readFileSync(filename, 'utf8');
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const expressions = new Map(), functions = new Map();
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer)
      expressions.set(node.name.text, `const ${node.name.text} = ${node.initializer.getText(ast)};`);
    if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node.getText(ast));
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return { expressions, functions };
}

function evaluateHomeVisibility(root, overrides = {}) {
  const nodes = homeNodes(root);
  const names = ['isPostReflectionHome', 'isGiftNotificationHome', 'generalHomePopupsAllowed',
    'effectiveUpdatePrompt', 'homePanelOpen', 'homeDialogBlocked', 'deferCampaignsForVerse', 'deferHomePopups', 'rewardDialogBlocked', 'homePopupsReady',
    'visibleRequiredUpdatePrompt', 'visibleCompanionAcceptanceNotice',
    'rewardCampaignPopupBlocked', 'homePopupBlocked', 'personalCampaignPopupBlocked', 'adventNoticeReady',
    'otherHomePopupOpen', 'homeShopEntryBlocked', 'priorityEntry', 'showChristmasGreeting'];
  const defaults = {
    profile: { id: 'user-a' }, homeEntry: { userId: 'user-a' },
    yearVerse: { active: false }, openingYearVerseProfile: false, christmas: { pending: false },
    requiredUpdatePrompt: null, loading: false, homeLoadFailed: false,
    companionAcceptanceCheckReady: true, companionAcceptanceNotice: null, handlingCompanionAcceptanceNotice: false,
    rewardPresentationsReady: true, pendingRewardReceiptCount: 0, activityPresentationsReady: true,
    activityBadgeRecoveryPending: false, pendingActivityBadgeCount: 0, companionNoticeGateReady: true,
    badgePopup: null, gardenPopup: { show: false }, rewardMapNotice: null, monthlyBadgeAward: null,
    challengeRewardQueue: [], challengeRewardActionInFlightRef: { current: false }, progressUpdateInFlightRef: { current: false },
    personalChallenge: { ready: true, rewards: [], announcementPending: false }, announcementRewardChecksReadyFor: 'user-a',
    giftReminder: { visible: false }, adventFinish: { visible: false }, homeRevealed: true,
  };
  for (const name of ['showFirstLangPicker', 'showOnboarding', 'showLangPicker', 'showHomeQTDraftChoice',
    'showHomeQTChoice', 'showHomeQTPassageChoice', 'showHomeQTPhotoPassageChoice', 'showHomeQTGuide',
    'showHomeSundayQT', 'showNotificationSettingsModal', 'homeHubOpen', 'showRootsManPopup', 'showAvatarChoiceModal',
    'visibleMonthlyBadgeAward', 'openingChallengeProfile', 'openingPersonalChallengeProfile',
    'showRootsMan', 'visibleMessengerShareAnnouncement', 'visibleBadgePopup', 'showGardenUpdatePopup',
    'visibleRewardMapNotice', 'visibleRootsManPopup', 'visibleAvatarChoiceModal', 'visibleChallengeReward',
    'visiblePersonalChallengeReward', 'visiblePersonalChallengeAnnouncement', 'visibleAdventAnnouncement',
    'visibleYearVerse', 'januaryEntryActive', 'preparingHome']) defaults[name] = false;
  const code = names.map(name => { if (!nodes.expressions.has(name)) throw Error(`Missing Home expression: ${name}`); return nodes.expressions.get(name); }).join('\n')
    + `\n({${names.join(',')}})`;
  return plain(vm.runInNewContext(code, { ...defaults, ...overrides }, { timeout: 1000 }));
}

function runHomeAction(runtime, action, prompt, userId = 'user-a') {
  const text = homeNodes(runtime.root).functions.get(action);
  if (!text) throw Error(`Missing Home function: ${action}`);
  const api = runtime.load('lib/requiredUpdate.ts');
  const calls = { acknowledged: [], states: [] };
  const context = {
    requiredUpdatePrompt: prompt, profile: { id: userId },
    acknowledgeObservedPopup: (...args) => calls.acknowledged.push(args),
    markOptionalUpdateSeen: api.markOptionalUpdateSeen,
    openRequiredUpdateStore: api.openRequiredUpdateStore,
    setRequiredUpdatePrompt: next => { calls.states.push(next); context.requiredUpdatePrompt = next; },
  };
  vm.runInNewContext(`${text}\n${action}();`, context, { timeout: 1000 });
  return calls;
}


const ROOT = path.resolve(process.env.ROOTS_UPDATE_TEST_ROOT || path.join(__dirname, '..'));
const EXPECT_ENABLED = !process.argv.includes('--expect-disabled');
const LEGACY = '2026-09-native-2.2';
const IPHONE = '2026-12-ios-native-2.2.4-19';
const oldOptional = platform => ({ platform, mandatory: false, campaignId: LEGACY });
const oldMinimum = platform => ({ platform, mandatory: true, campaignId: 'minimum-2.0.1' });
const iphonePrompt = { platform: 'ios', mandatory: true, campaignId: IPHONE };
const iPhone = { platform: 'ios', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', navigatorPlatform: 'iPhone', width: 390, height: 844 };
const iPad = { platform: 'ios', userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', navigatorPlatform: 'iPad', width: 820, height: 1180 };
const Mac = { platform: 'ios', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', navigatorPlatform: 'MacIntel', maxTouchPoints: 0, width: 1440, height: 900 };
let groups = 0, detectorCases = 0;
async function test(name, fn) { await fn(); groups++; console.log(`PASS ${name}`); }
function api(runtime) { return runtime.load('lib/requiredUpdate.ts'); }
function androidPrompt(runtime) { return { platform: 'android', mandatory: true, campaignId: api(runtime).ANDROID_UPDATE_CAMPAIGN_ID }; }
async function detect(options, expected, method = 'detectOneTimeUpdatePopup', userId = 'user-a') {
  const r = createRuntime(ROOT, options), actual = plain(await api(r)[method](userId));
  assert.deepEqual(actual, expected, `${method}: ${JSON.stringify(options)}`);
  assert.deepEqual(r.calls.writes, [], 'Detection must not acknowledge a campaign');
  assert.deepEqual(r.calls.navigations, [], 'Detection must not navigate');
  detectorCases++;
  return r;
}
function allNodes(runtime, tree, predicate) { const result = []; runtime.walk(tree, node => { if (predicate(node)) result.push(node); }); return result; }
function event(key) { return { key, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } }; }

(async () => {
  await test(`release source matches expected ${EXPECT_ENABLED ? 'enabled' : 'disabled'} Android campaign state`, async () => {
    const r = createRuntime(ROOT);
    assert.equal(api(r).ANDROID_REQUIRED_UPDATE_ENABLED, EXPECT_ENABLED);
    assert.equal(api(r).ANDROID_UPDATE_CAMPAIGN_ID, '2026-12-android-native-2.2.6-21');
    assert.equal(api(r).IPHONE_222_UPDATE_CAMPAIGN_ID, IPHONE);
    assert.notEqual(api(r).ANDROID_UPDATE_CAMPAIGN_ID, LEGACY);
    assert.notEqual(api(r).ANDROID_UPDATE_CAMPAIGN_ID, IPHONE);
    assert.equal(api(r).shouldCheckAndroidRequiredUpdate(), EXPECT_ENABLED);
    assert.equal(await api(r).detectAndroidRequiredUpdatePopup(), null);
    assert.equal(r.calls.appInfo, EXPECT_ENABLED ? 1 : 0, 'Native version lookup follows the deployed flag');
  });
  await test('disabled flag preserves existing Android latest, optional history and mandatory minimum', async () => {
    for (const [version, build, expected] of [
      ['2.2.4', '19', null], ['2.2.3', '18', null], ['2.2.0', '15', null],
      ['2.2.0', '14', oldOptional('android')], ['2.1.0', '14', oldOptional('android')],
      ['2.0.1', '12', oldOptional('android')], ['2.0.1', '11', oldMinimum('android')],
      ['2.0.0', '9999', oldMinimum('android')],
    ]) await detect({ enableAndroidCampaign: false, version, build }, expected);
    const r = createRuntime(ROOT, { enableAndroidCampaign: false, version: '2.1.0', build: '14' });
    api(r).markOptionalUpdateSeen('user-a', oldOptional('android'));
    assert.equal(await api(r).detectOneTimeUpdatePopup('user-a'), null);
  });
  await test('enabled Android campaign blocks older versions/builds, never current or newer binaries', async () => {
    const sample = createRuntime(ROOT, { enableAndroidCampaign: true }), prompt = androidPrompt(sample);
    assert.equal(api(sample).shouldCheckAndroidRequiredUpdate(), true);
    for (const [version, build, expected] of [
      ['2.0.0', '1', prompt], ['2.0.1', '11', prompt], ['2.2.3', '18', prompt],
      ['2.2.4', '18', prompt], ['2.2.4', '19', prompt], ['2.2.4', '20', prompt],
      ['2.2.5', '1', prompt], ['2.2.5', '19', prompt], ['2.2.5', '20', prompt],
      ['2.2.5', '21', prompt], ['2.2.6', '20', prompt], ['2.2.6', '21', null],
      ['2.2.6', '22', null], ['2.2.7', '1', null], ['2.10.0', '1', null],
      ['version unknown', '19', null],
      ['2.2.6', 'unknown', null],
    ]) {
      await detect({ enableAndroidCampaign: true, version, build }, expected);
      await detect({ enableAndroidCampaign: true, version, build }, expected, 'detectAndroidRequiredUpdatePopup');
    }
    await detect({ enableAndroidCampaign: true, version: '2.2.4', build: '19', appInfoError: true }, null);
  });
  await test('release settings agree on Home and other routes for the previous and current Play builds', async () => {
    const prompt = androidPrompt(createRuntime(ROOT));
    for (const method of ['detectOneTimeUpdatePopup', 'detectAndroidRequiredUpdatePopup']) {
      await detect({ version: '2.2.5', build: '20' }, EXPECT_ENABLED ? prompt : null, method);
      await detect({ version: '2.2.6', build: '21' }, null, method);
      await detect({ native: false, platform: 'android', version: '2.2.5', build: '20' }, null, method);
    }
  });
  await test('iOS Home and non-Home routes agree on the App Store minimum', async () => {
    for (const device of [iPhone, iPad, Mac]) {
      for (const [version, build, expected] of [
        ['2.2.3', '17', iphonePrompt], ['2.2.3', '18', iphonePrompt], ['2.2.4', '18', iphonePrompt],
        ['2.2.4', '19', null], ['2.2.4', '20', null], ['2.2.5', '1', null],
      ]) {
        await detect({ ...device, version, build }, expected);
        await detect({ ...device, version, build }, expected, 'detectIPhone222RequiredUpdatePopup');
      }
      await detect({ ...device, native: false, version: '2.2.3', build: '18' }, null, 'detectIPhone222RequiredUpdatePopup');
      await detect({ ...device, version: '2.2.3', build: '18', appInfoError: true }, null, 'detectIPhone222RequiredUpdatePopup');
    }
  });
  await test('only the iOS gate opens the App Store on older Apple builds and clears after update', async () => {
    for (const pathname of ['/login', '/companions', '/join']) {
      const r = createRuntime(ROOT, { ...iPhone, pathname, version: '2.2.3', build: '18' });
      const ios = r.mount(r.load('components/IPhoneRequiredUpdateGate.tsx').default);
      const android = r.mount(r.load('components/AndroidRequiredUpdateGate.tsx').default);
      await ios.flush(); await android.flush();
      assert.equal(android.node, null);
      assert.equal(ios.node.props.platform, 'ios');
      assert.equal(ios.node.props.mandatory, true);
      assert.equal(ios.node.props.campaignId, IPHONE);
      ios.node.props.onUpdate();
      assert.deepEqual(r.calls.navigations, ['https://apps.apple.com/app/christian-roots/id6769063816']);
      r.emit('appStateChange', { isActive: true }); await ios.flush();
      assert.equal(ios.node.props.mandatory, true);
      r.state.version = '2.2.4'; r.state.build = '19';
      r.emit('appStateChange', { isActive: true }); await ios.flush();
      assert.equal(ios.node, null);
      ios.unmount(); android.unmount();
      assert(r.calls.listeners.every(listener => listener.removed));
      assert.deepEqual(r.calls.writes, []);
    }
  });
  await test('iPhone, iPad, Mac, web and unsupported platforms retain baseline results with either flag', async () => {
    const cases = [
      [{ native: false, platform: 'web', version: '1.0.0', build: '1' }, null],
      [{ native: false, platform: 'web', hasWindow: false }, null],
      [{ platform: 'desktop' }, null],
      [{ ...iPhone, version: '2.2.1', build: '16' }, iphonePrompt],
      [{ ...iPhone, version: '2.2.2', build: '16' }, iphonePrompt],
      [{ ...iPad, version: '2.0.1', build: '11' }, iphonePrompt],
      [{ ...iPad, version: '2.2.0', build: '15' }, iphonePrompt],
      [{ ...iPad, version: '2.2.1', build: '16' }, iphonePrompt],
      [{ ...Mac, version: '2.2.0', build: '15' }, iphonePrompt],
      [{ ...Mac, version: '2.2.1', build: '16' }, iphonePrompt],
      ...[iPhone, iPad, Mac].flatMap(device => [
        [{ ...device, version: '2.2.2', build: '17' }, iphonePrompt],
        [{ ...device, version: '2.2.3', build: '17' }, iphonePrompt],
        [{ ...device, version: '2.2.3', build: '18' }, iphonePrompt],
        [{ ...device, version: '2.2.3', build: '19' }, iphonePrompt],
        [{ ...device, version: '2.2.4', build: '1' }, iphonePrompt],
        [{ ...device, version: '2.2.4', build: '18' }, iphonePrompt],
        [{ ...device, version: '2.2.4', build: '19' }, null],
        [{ ...device, version: '2.2.4', build: '20' }, null],
        [{ ...device, version: '2.2.5', build: '1' }, null],
        [{ ...device, version: '2.2.2', build: '17', native: false }, null],
      ]),
    ];
    for (const enableAndroidCampaign of [false, true]) for (const [options, expected] of cases) {
      await detect({ ...options, enableAndroidCampaign }, expected);
      const r = await detect({ ...options, enableAndroidCampaign }, null, 'detectAndroidRequiredUpdatePopup');
      assert.equal(r.calls.appInfo, 0, 'Android-only detector must not read another platform');
    }
  });
  await test('local preview shows the mandatory Android campaign while production parameters do not enable it', async () => {
    const previewOptions = { enableAndroidCampaign: false, native: false, platform: 'web', href: 'http://localhost:3000/?previewAndroidUpdate=1' };
    const sample = createRuntime(ROOT, previewOptions), prompt = androidPrompt(sample);
    assert.equal((await detect(previewOptions, prompt)).calls.appInfo, 0);
    assert.equal((await detect(previewOptions, prompt, 'detectAndroidRequiredUpdatePopup')).calls.appInfo, 0);
    await detect({ enableAndroidCampaign: false, native: false, platform: 'web', href: 'https://www.christian-roots.com/?previewAndroidUpdate=1' }, null);
    await detect({ enableAndroidCampaign: false, version: '2.2.3', build: '18', href: 'https://www.christian-roots.com/?previewAndroidUpdate=1' }, null);
  });
  await test('mandatory Android update ignores optional history and cannot be marked seen', async () => {
    const r = createRuntime(ROOT, { enableAndroidCampaign: true, version: '2.2.3', build: '18' }), prompt = androidPrompt(r);
    r.storage.set(`roots:optional-native-update:${LEGACY}:android:user-a`, '1');
    r.storage.set(`roots:optional-native-update:${prompt.campaignId}:android:user-a`, '1');
    assert.deepEqual(plain(await api(r).detectOneTimeUpdatePopup('user-a')), prompt);
    api(r).markOptionalUpdateSeen('user-a', prompt);
    assert.deepEqual(r.calls.writes, []);
    const close = runHomeAction(r, 'closeOptionalUpdate', prompt);
    assert.deepEqual(close.states, []);
    const update = runHomeAction(r, 'openRequiredUpdate', prompt);
    assert.deepEqual(update.states, []);
    assert.deepEqual(r.calls.writes, []);
    assert.deepEqual(r.calls.navigations, ['https://play.google.com/store/apps/details?id=com.rootspuce.app']);
  });
  await test('actual Home queue keeps mandatory priority and optional visit/dialog ordering', async () => {
    const r = createRuntime(ROOT), hard = androidPrompt(r);
    const show = extra => evaluateHomeVisibility(ROOT, { requiredUpdatePrompt: oldOptional('android'), ...extra });
    assert.deepEqual(show().visibleRequiredUpdatePrompt, oldOptional('android'));
    for (const yearVerse of [{ checking: true }, { offered: true }]) {
      assert.equal(show({ yearVerse }).visibleRequiredUpdatePrompt, null);
      assert.deepEqual(show({ requiredUpdatePrompt: hard, yearVerse }).visibleRequiredUpdatePrompt, hard);
    }
    assert.equal(show({ yearVerse: { active: true } }).visibleRequiredUpdatePrompt, null);
    assert.deepEqual(show({ requiredUpdatePrompt: hard, yearVerse: { active: true } }).visibleRequiredUpdatePrompt, hard);
    assert.equal(show({ showHomeQTChoice: true }).visibleRequiredUpdatePrompt, null);
    assert.equal(show({ homeEntry: { userId: 'user-a', postReflection: true } }).visibleRequiredUpdatePrompt, null);
    assert.equal(show({ homeEntry: { userId: 'user-a', giftIntent: { id: 'gift' } } }).visibleRequiredUpdatePrompt, null);
    const priority = show({ requiredUpdatePrompt: hard, showHomeQTChoice: true,
      homeEntry: { userId: 'user-a', postReflection: true } });
    assert.deepEqual(priority.visibleRequiredUpdatePrompt, hard);
    assert.equal(show({ requiredUpdatePrompt: hard, loading: true }).visibleRequiredUpdatePrompt, null);
  });
  await test('Christmas holds notices without bypassing the map loader or blocking mandatory updates', () => {
    const held = extra => evaluateHomeVisibility(ROOT, { christmas: { pending: true }, ...extra });
    const optional = oldOptional('android');
    const before = held({ requiredUpdatePrompt: optional, homeRevealed: false, preparingHome: true });
    assert.equal(before.priorityEntry, false);
    assert.equal(before.showChristmasGreeting, false);
    assert.equal(held({ requiredUpdatePrompt: optional }).visibleRequiredUpdatePrompt, null);
    assert.equal(held({ requiredUpdatePrompt: optional }).showChristmasGreeting, true);
    assert.equal(held({ companionAcceptanceNotice: {} }).visibleCompanionAcceptanceNotice, false);
    const during = held({});
    assert.equal(during.showChristmasGreeting, true);
    assert.equal(during.rewardDialogBlocked, true);
    assert.equal(during.rewardCampaignPopupBlocked, true);
    assert.equal(during.adventNoticeReady, false);
    assert.equal(held({ showOnboarding: true }).showChristmasGreeting, false);
    const hard = androidPrompt(createRuntime(ROOT));
    const mandatory = held({ requiredUpdatePrompt: hard });
    assert.deepEqual(mandatory.visibleRequiredUpdatePrompt, hard);
    assert.equal(mandatory.showChristmasGreeting, false);
    const after = evaluateHomeVisibility(ROOT);
    assert.equal(after.showChristmasGreeting, false);
    assert.equal(after.adventNoticeReady, true);
    assert.equal(evaluateHomeVisibility(ROOT, { companionAcceptanceNotice: {} }).visibleCompanionAcceptanceNotice, true);
  });
  await test('global Android gate stays silent when disabled and hands Home back to its existing queue', async () => {
    const disabled = createRuntime(ROOT, { enableAndroidCampaign: false, pathname: '/community', version: '2.2.4', build: '19' });
    const first = disabled.mount(disabled.load('components/AndroidRequiredUpdateGate.tsx').default);
    await first.flush(); assert.equal(first.node, null); assert.equal(disabled.calls.appInfo, 0); assert.equal(disabled.calls.listeners.length, 0); first.unmount();
    const home = createRuntime(ROOT, { enableAndroidCampaign: true, pathname: '/', version: '2.2.3', build: '18' });
    const second = home.mount(home.load('components/AndroidRequiredUpdateGate.tsx').default);
    await second.flush(); assert.equal(second.node, null); assert.equal(home.calls.appInfo, 0); assert.equal(home.calls.listeners.length, 0); second.unmount();
  });
  await test('actual global gate blocks old Android routes and rechecks on foreground after store return', async () => {
    const r = createRuntime(ROOT, { enableAndroidCampaign: true, pathname: '/community', version: '2.2.5', build: '20' });
    const view = r.mount(r.load('components/AndroidRequiredUpdateGate.tsx').default);
    await view.flush(); assert.equal(view.node.props.mandatory, true); assert.equal(view.node.props.platform, 'android');
    assert.equal(view.node.props.campaignId, androidPrompt(r).campaignId);
    view.node.props.onClose(); await view.flush(); assert(view.node, 'Close callback cannot bypass mandatory update');
    view.node.props.onUpdate(); assert.deepEqual(r.calls.navigations, ['https://play.google.com/store/apps/details?id=com.rootspuce.app']);
    const before = r.calls.appInfo; r.emit('appStateChange', { isActive: false }); await view.flush(); assert.equal(r.calls.appInfo, before);
    r.emit('appStateChange', { isActive: true }); await view.flush();
    assert.equal(view.node.props.mandatory, true, 'Returning without installing must keep the gate');
    r.state.version = '2.2.6'; r.state.build = '21';
    r.emit('appStateChange', { isActive: true }); await view.flush();
    assert.equal(view.node, null);
    assert.equal(r.calls.appInfo, before + 2);
    view.unmount(); assert(r.calls.listeners.every(listener => listener.removed)); assert.deepEqual(r.calls.writes, []);
  });
  await test('route changes and unmount ignore stale version results and clean late listener handles', async () => {
    const r = createRuntime(ROOT, { enableAndroidCampaign: true, pathname: '/qt/write', version: '2.2.3', build: '18', deferInfo: true, deferListenerHandle: true });
    const view = r.mount(r.load('components/AndroidRequiredUpdateGate.tsx').default);
    assert.equal(r.calls.pendingInfo.length, 1);
    r.state.pathname = '/'; view.render(); const writes = view.hooks.stateWrites;
    r.resolveInfo(); r.resolveListenerHandles(); await view.flush();
    assert.equal(view.node, null); assert.equal(view.hooks.stateWrites, writes, 'A stale route response must not set state');
    assert(r.calls.listeners.every(listener => listener.removed)); view.unmount();
    const late = createRuntime(ROOT, { enableAndroidCampaign: true, pathname: '/login', version: '2.2.3', build: '18', deferInfo: true, deferListenerHandle: true });
    const abandoned = late.mount(late.load('components/AndroidRequiredUpdateGate.tsx').default);
    abandoned.unmount(); const before = abandoned.hooks.stateWrites;
    late.resolveInfo(); late.resolveListenerHandles(); await abandoned.flush();
    assert.equal(abandoned.hooks.stateWrites, before); assert(late.calls.listeners.every(listener => listener.removed));
  });
  await test('actual campaign popup has five-language copy, focus protection, no Later and blocked Android back', async () => {
    const expected = {
      ko: ['새로운 버전이 나왔어요', '지금 업데이트 하세요!', '업데이트 하기'],
      en: ['A new version is available', 'Update now!', 'Update'],
      de: ['Eine neue Version ist verfügbar', 'Jetzt aktualisieren!', 'Aktualisieren'],
      fr: ['Une nouvelle version est disponible', 'Mettez à jour maintenant !', 'Mettre à jour'],
      es: ['Hay una nueva versión disponible', '¡Actualiza ahora!', 'Actualizar'],
    };
    for (const lang of ['ko', 'en', 'de', 'fr', 'es']) {
      const r = createRuntime(ROOT, { lang }), campaignId = androidPrompt(r).campaignId;
      const copy = r.load('lib/requiredUpdateText.ts').getRequiredUpdateText(lang, true, campaignId);
      assert.deepEqual([copy.title, copy.body, copy.updateNow], expected[lang], `Translated campaign copy: ${lang}`);
      assert.equal(copy.later, undefined); assert(!copy.body.includes('2.0.1'), `New campaign must not show legacy minimum copy: ${lang}`);
      let closed = 0, updated = 0;
      const view = r.mount(r.load('components/RequiredUpdatePopup.tsx').default,
        { platform: 'android', mandatory: true, campaignId, onClose: () => closed++, onUpdate: () => updated++ });
      await view.flush(); r.flushFrames();
      const buttons = allNodes(r, view.node, node => node.type === 'button'); assert.equal(buttons.length, 1, 'Mandatory campaign only has Update');
      assert.equal(buttons[0].props.children, copy.updateNow);
      assert.equal(allNodes(r, view.node, node => node.type === 'h2')[0].props.children, copy.title);
      const updateElement = buttons[0].props.ref.current; assert.equal(r.document.activeElement, updateElement);
      for (const key of ['Escape', 'Tab']) { const e = event(key); r.documentEvent('keydown', e); assert(e.prevented && e.stopped, `${key} cannot escape mandatory popup`); }
      r.emit('backButton', {}); assert.equal(closed, 0);
      buttons[0].props.onClick(); assert.equal(updated, 1); assert.equal(r.document.body.style.overflow, 'hidden');
      view.unmount(); await view.flush(); assert.equal(r.document.body.style.overflow, 'auto');
      assert.equal(r.document.activeElement, r.previousFocus); assert.equal(r.documentListenerCount(), 0);
      assert(r.calls.listeners.every(listener => listener.removed));
    }
  });
  await test('existing iPhone campaign retains its focus trap and has no Android-only back marker', async () => {
    const r = createRuntime(ROOT, iPhone);
    const view = r.mount(r.load('components/RequiredUpdatePopup.tsx').default,
      { platform: 'ios', mandatory: true, campaignId: IPHONE, onClose() {}, onUpdate() {} });
    await view.flush(); r.flushFrames();
    const buttons = allNodes(r, view.node, node => node.type === 'button');
    assert.equal(buttons.length, 1); assert.equal(r.document.activeElement, buttons[0].props.ref.current);
    assert.equal(view.node.props.style.zIndex, 30000); assert.equal(view.node.props['data-required-update-blocking'], undefined);
    const escape = event('Escape'); r.documentEvent('keydown', escape); assert(escape.prevented && escape.stopped);
    assert.equal(r.calls.listeners.length, 0, 'iPhone popup must not register Android back');
    view.unmount(); assert.equal(r.documentListenerCount(), 0); assert.equal(r.document.activeElement, r.previousFocus);
  });
  await test('existing optional popup still permits Later and Android back without campaign focus trap', async () => {
    const r = createRuntime(ROOT); let closed = 0;
    const view = r.mount(r.load('components/RequiredUpdatePopup.tsx').default,
      { platform: 'android', mandatory: false, campaignId: LEGACY, onClose: () => closed++, onUpdate() {} });
    await view.flush(); assert.equal(allNodes(r, view.node, node => node.type === 'button').length, 2);
    r.emit('backButton', {}); assert.equal(closed, 1); assert.equal(r.documentListenerCount(), 0); view.unmount();
  });
  await test('actual Android back bridge blocks underlying handlers/history only while the mandatory marker is mounted', async () => {
    const r = createRuntime(ROOT, { href: 'https://www.christian-roots.com/community' });
    const bridge = r.mount(r.load('components/AndroidBackButtonBridge.tsx').default);
    const navigation = r.load('lib/androidBackNavigation.ts'); let underlying = 0;
    const page = r.mount(() => { navigation.useAndroidBackHandler(() => { underlying++; return true; }); return null; });
    const popup = r.mount(r.load('components/RequiredUpdatePopup.tsx').default,
      { platform: 'android', mandatory: true, campaignId: androidPrompt(r).campaignId, onClose() {}, onUpdate() {} });
    await bridge.flush(); await popup.flush();
    assert.equal(popup.node.props['data-required-update-blocking'], 'true');
    r.emit('backButton', {});
    assert.equal(underlying, 0, 'Mandatory gate must precede the page handler');
    assert.equal(r.calls.historyBack, 0); assert.deepEqual(r.calls.replacements, []);
    popup.unmount(); r.emit('backButton', {});
    assert.equal(underlying, 1, 'Existing page handler resumes when the marker is absent');
    assert.equal(r.calls.historyBack, 0);
    page.unmount(); r.emit('backButton', {}); assert.equal(r.calls.historyBack, 1, 'Existing history behavior is preserved');
    r.window.history.length = 1; r.emit('backButton', {}); assert.deepEqual(r.calls.replacements, ['/']);
    bridge.unmount(); await bridge.flush(); assert(r.calls.listeners.every(listener => listener.removed));
    const ios = createRuntime(ROOT, { ...iPhone });
    const untouched = ios.mount(ios.load('components/AndroidBackButtonBridge.tsx').default);
    await untouched.flush(); assert.equal(ios.calls.listeners.length, 0); untouched.unmount();
  });
  await test('root layout mounts Android gate once and preserves the existing iPhone gate', async () => {
    const ts = compiler(ROOT), filename = path.join(ROOT, 'app/layout.tsx');
    const ast = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const counts = { AndroidRequiredUpdateGate: 0, IPhoneRequiredUpdateGate: 0 };
    function visit(node) {
      if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && Object.hasOwn(counts, node.tagName.getText(ast))) counts[node.tagName.getText(ast)]++;
      ts.forEachChild(node, visit);
    }
    visit(ast); assert.deepEqual(counts, { AndroidRequiredUpdateGate: 1, IPhoneRequiredUpdateGate: 1 });
  });
  console.log(`PASS Android required update: ${groups} groups, ${detectorCases} actual detector cases; actual gate/popup effects and Home expressions executed.`);
  console.log(`Offline mocks only: no browser layout, native binary or live-store availability verified. Deployed flag checked as ${EXPECT_ENABLED ? 'enabled' : 'disabled'}.`);
})().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
