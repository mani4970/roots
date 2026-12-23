/* Run with node scripts/test-personal-notices.cjs. No network or account required. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function load(file, dependencies = {}) {
  const src = fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
  const code = ts.transpileModule(src, { fileName: file, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  } }).outputText;
  const exports = {};
  const resolve = name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name === "react" || name === "react/jsx-runtime") return require(name);
    throw Error("Unexpected dependency " + name);
  };
  new Function("exports", "require", code)(exports, resolve);
  return exports;
}

const owner = randomUUID(), other = randomUUID(), id = randomUUID();
const langs = ["ko", "de", "en", "fr", "es"];
const translations = Object.fromEntries(langs.map(l => [l, { title: l, body: "<img>\n" + l }]));
const row = { user_id: owner, id, kind: "notice", warning_level: null, translations };
const storage = new Map(), events = [];
let auth = owner, failed = false, presented = false, stale = false, timeout = false;
global.window = {
  localStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  },
  setTimeout: fn => setTimeout(fn, timeout ? 5 : 2000), clearTimeout,
};
const client = {
  auth: { getSession: async () => ({ data: { session: { user: { id: auth } } } }) },
  rpc(name, args) {
    return { async abortSignal(signal) {
      assert.equal(args.p_expected_user_id, owner);
      if (timeout) return new Promise(resolve => signal.addEventListener("abort", () => resolve({ error: true })));
      if (name === "get_my_personal_notice") return { data: row };
      assert.equal(name, "record_my_personal_notice");
      assert.equal(args.p_notice_id, id);
      events.push(args.p_event);
      if (failed) return { error: true };
      if (stale) return { data: { status: "unavailable" } };
      if (args.p_event === "shown") presented = true;
      return { data: { status: presented ? args.p_event : "not_shown" } };
    } };
  },
};
const make = () => load("lib/personalNotices.ts", {
  "@/lib/clientStorage": load("lib/clientStorage.ts"),
  "@/lib/userCampaignImpressions": load("lib/userCampaignImpressions.ts"),
  "@/lib/supabase": { createClient: () => client },
  "@/lib/i18n": { SUPPORTED_LANGS: langs },
});
const css = fs.readFileSync(path.resolve(__dirname, "../components/PersonalNoticeDialog.module.css"), "utf8");
const classes = Object.fromEntries([...css.matchAll(/\.([A-Za-z][\w-]*)/g)].map(m => [m[1], m[1]]));
const Dialog = load("components/PersonalNoticeDialog.tsx", { "./PersonalNoticeDialog.module.css": classes }).default;

async function main() {
  const api = make();
  assert.equal(api.readPersonalNotice(row, other, "ko"), null);
  for (const invalid of [{ kind: "warning" }, { warning_level: 1 }, { id: "" }, { translations: {} }]) {
    assert.equal(api.readPersonalNotice({ ...row, ...invalid }, owner, "ko"), null);
  }
  for (const lang of langs) {
    for (const level of [null, 1, 2, 3]) {
      const data = { ...row, kind: level ? "warning" : "notice", warning_level: level };
      const notice = api.readPersonalNotice(data, owner, lang);
      assert.equal(notice.title, lang);
      assert.equal(notice.warningLevel, level);
      for (const [busy, error] of [[false, false], [true, false], [false, true]]) {
        const html = renderToStaticMarkup(React.createElement(Dialog, { lang, notice, busy, error }));
        assert.match(html, /role="alertdialog"/);
        assert.equal((html.match(/<button/g) || []).length, 1);
        assert.equal(html.includes("disabled="), busy);
        assert.equal(html.includes('role="alert"'), error);
        assert.match(html, /&lt;img&gt;/);
        assert.doesNotMatch(html, /<img|undefined/);
      }
    }
  }
  const ko = { ...row, translations: { ko: translations.ko } };
  assert.equal(api.readPersonalNotice(ko, owner, "fr").title, "ko");
  assert.equal((await api.fetchPersonalNotice(owner, "es")).title, "es");
  assert.deepEqual(events, []); // A fetch or render is never a receipt.

  failed = true;
  await assert.rejects(api.recordNoticeShown(owner, id));
  assert.deepEqual([...storage.values()], [id]);
  await assert.rejects(api.recordNoticeClick(owner, id));
  assert.deepEqual([...storage.values()], [id, id]);
  assert.deepEqual(events, ["shown", "shown"]);
  const retry = make(); // Reload without memory state.
  failed = false;
  await retry.flushNoticeReceipts(other);
  assert.equal(events.length, 2);
  await retry.flushNoticeReceipts(owner);
  assert.deepEqual(events.slice(2), ["shown", "confirmed"]);
  assert.equal(storage.size, 0);
  await retry.flushNoticeReceipts(owner);
  assert.equal(events.length, 4);
  await Promise.all([retry.recordNoticeShown(owner, id), retry.recordNoticeShown(owner, id)]);
  assert.deepEqual(events.slice(4), ["shown"]);
  auth = other; stale = true;
  await assert.rejects(retry.recordNoticeClick(owner, id), /session changed/);
  assert.equal(storage.size, 1);
  auth = owner;
  await retry.flushNoticeReceipts(owner); // cancelled by the operator
  assert.equal(storage.size, 0);
  timeout = true;
  await assert.rejects(retry.fetchPersonalNotice(owner, "ko"), /timed out/);
  console.log("PASS personal notices: 60 renders, owner checks, text safety, ordering, retries and timeout");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
