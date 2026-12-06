/* Real save-module regression checks. DOM, native storage and authentication are
 * not exercised on a device: image decode/canvas and Capacitor are mocked.
 * No database calls, uploads, actual photo-library writes or user data. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { File, Blob } = require("node:buffer");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
const CARD = fs.readFileSync(path.join(ROOT, "public/images/seasonal/advent-2026/06_john_3_16_ko.webp"));
const originalFile = () => new File([CARD], "06_john_3_16_ko.webp", { type: "image/webp" });
let passed = 0;

function fixture(options = {}) {
  const calls = { downloads: [], saves: [], prepares: [], shares: [], copies: [], registered: [], urls: [], revoked: [], canvases: [], drawn: [], timers: new Map() };
  let nextTimer = 0;
  const nativePlugin = {
    async prepareImage(payload) {
      calls.prepares.push(payload);
      if (options.prepareError) throw options.prepareError;
      return { uri: options.prepareUri ?? "file:///mock/Christian-Roots-2026-12-06-ko.png" };
    },
    async saveImage(payload) {
      calls.saves.push(payload);
      if (options.nativeError) throw options.nativeError;
      return Object.prototype.hasOwnProperty.call(options, "response")
        ? options.response : { destination: "photos" };
    },
  };
  class MockImage {
    naturalWidth = options.width ?? 1176;
    naturalHeight = options.height ?? 1806;
    width = this.naturalWidth;
    height = this.naturalHeight;
    onload = null;
    onerror = null;
    set src(value) {
      this._src = value;
      if (!value) return;
      if (!options.stallDecode) queueMicrotask(() => options.decodeError ? this.onerror?.(new Error("decode failed")) : this.onload?.());
    }
    get src() { return this._src; }
    decode() { return options.decodeError ? Promise.reject(new Error("decode failed")) : Promise.resolve(); }
  }
  class MockFileReader {
    result = null;
    readAsDataURL(file) {
      file.arrayBuffer().then(buffer => {
        if (options.readError) { this.onerror?.(new Error("read failed")); return; }
        this.result = `data:${file.type};base64,${Buffer.from(buffer).toString("base64")}`;
        this.onload?.();
      }, error => this.onerror?.(error));
    }
  }
  const document = {
    createElement(tag) {
      assert.equal(tag, "canvas", "Native conversion uses a canvas, never an anchor download");
      const canvas = {
        width: 0, height: 0,
        getContext(kind) {
          assert.equal(kind, "2d");
          if (options.noContext) return null;
          return { drawImage(...args) { calls.drawn.push(args); } };
        },
        toBlob(callback, mime) {
          calls.canvases.push({ width: this.width, height: this.height, mime });
          if (options.stallEncode) return;
          callback(options.noPng ? null : new Blob([PNG], { type: "image/png" }));
        },
      };
      return canvas;
    },
  };
  const Capacitor = {
    isNativePlatform: () => options.native !== false,
    isPluginAvailable: () => options.available !== false,
    getPlatform: () => options.platform ?? "ios",
  };
  const modules = new Map();
  const globals = {
    File, Blob, Buffer, Image: MockImage, FileReader: MockFileReader,
    document, window: {},
    navigator: {
      async share(payload) {
        calls.shares.push(payload);
        if (options.shareError) throw options.shareError;
      },
      canShare: () => options.webShare === true,
    },
    console, DOMException,
    setTimeout(callback, ms) { const id = ++nextTimer; calls.timers.set(id, { callback, ms }); return id; },
    clearTimeout(id) { calls.timers.delete(id); },
    queueMicrotask,
    URL: {
      createObjectURL(file) { const url = `blob:mock-${calls.urls.length}`; calls.urls.push({ url, file }); return url; },
      revokeObjectURL(url) { calls.revoked.push(url); },
    },
  };
  const readModule = filename => {
    const absolute = path.resolve(ROOT, filename);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const mod = { exports: {} };
    modules.set(absolute, mod);
    const code = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      fileName: absolute,
    }).outputText;
    const requireMock = name => {
      if (name === "@capacitor/core") return {
        Capacitor,
        registerPlugin(plugin) { calls.registered.push(plugin); return nativePlugin; },
      };
      if (name === "@capacitor/share") return {
        Share: { async share(payload) {
          calls.shares.push(payload);
          if (options.shareError) throw options.shareError;
        } },
      };
      if (name === "@/lib/nativeShare") return {
        async copyText(text) { calls.copies.push(text); return true; },
      };
      if (name === "@/lib/wordCardImage") return {
        downloadWordCard(file) {
          calls.downloads.push(file);
          if (options.downloadError) throw new Error("download failed");
        },
        supportsWordCardShare: () => options.webShare === true,
      };
      if (name.startsWith("@/")) return readModule(`${name.slice(2)}.ts`);
      if (name.startsWith(".")) return readModule(path.relative(ROOT, path.resolve(path.dirname(absolute), `${name}.ts`)));
      throw new Error(`Unexpected dependency ${name}`);
    };
    vm.runInNewContext(code, { ...globals, module: mod, exports: mod.exports, require: requireMock }, { filename: absolute });
    return mod.exports;
  };
  if (options.qtFirst) readModule("lib/qtShare.ts");
  return {
    calls,
    loadQtShare: () => readModule("lib/qtShare.ts"),
    fireTimers(ms) {
      for (const [id, entry] of [...calls.timers]) {
        if (entry.ms === ms) { calls.timers.delete(id); entry.callback(); }
      }
    },
    ...readModule("lib/adventWordCardSave.ts"),
  };
}

async function check(name, run) {
  await run();
  passed += 1;
  console.log(`PASS ${name}`);
}

function findFunction(source, functionName) {
  const ast = ts.createSourceFile("component.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let result;
  const visit = node => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === functionName) result = node.getText(ast);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(result, `Could not locate actual ${functionName} function`);
  return result;
}

function saveButtonFixture(component, options = {}) {
  const calls = { saving: [], feedback: [], saves: [], fetches: [], timers: new Map() };
  const lock = { current: false };
  let nextTimer = 0;
  const scope = {
    module: { exports: {} }, File, AbortController,
    verseUrl: "/images/seasonal/advent-2026/06_john_3_16_ko.webp",
    verseFilename: "06_john_3_16_ko.webp",
    verseFile: options.noFile ? null : originalFile(), day: 6, lang: "ko", saveLock: lock,
    setSaving(value) { calls.saving.push(value); },
    setFeedback(value) { calls.feedback.push(value); },
    async saveAdventWordCard(...args) {
      calls.saves.push(args);
      if (options.saveError) throw new Error("save failed");
      return options.pending ?? options.result ?? "photos";
    },
    async fetch(...args) {
      calls.fetches.push(args);
      return options.response ?? { ok: true, blob: async () => new Blob([CARD], { type: "image/webp" }) };
    },
    setTimeout(callback, ms) { const id = ++nextTimer; calls.timers.set(id, { callback, ms }); return id; },
    clearTimeout(id) { calls.timers.delete(id); },
  };
  const code = ts.transpileModule(`${findFunction(component, "save")}\nmodule.exports.save = save;`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, scope);
  return { calls, lock, save: scope.module.exports.save };
}

(async () => {
  await check("web starts the original WebP download synchronously without a native call", async () => {
    const f = fixture({ native: false });
    const file = originalFile();
    const result = f.saveAdventWordCard(file, 6, "ko");
    assert.equal(f.calls.downloads.length, 1, "Download must begin inside the original click");
    assert.equal(f.calls.downloads[0], file, "Keep the exact original WebP file for the working browser path");
    assert.equal(await result, "download-started");
    assert.equal(f.calls.saves.length, 0);
    assert.equal(f.calls.canvases.length, 0);
  });
  await check("web download exceptions report a failed save", async () => {
    const f = fixture({ native: false, downloadError: true });
    assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), "failed");
  });
  for (const [platform, destination] of [["ios", "photos"], ["ios", "files"], ["android", "photos"], ["android", "files"]]) {
    await check(`${platform} uses the installed plugin and confirms ${destination}`, async () => {
      const f = fixture({ platform, response: { destination } });
      assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), destination);
      assert.ok(f.calls.registered.includes("RootsWordCardExport"));
      assert.equal(f.calls.saves.length, 1);
      assert.equal(f.calls.downloads.length, 0, "A native save must never silently use the WebView download");
      assert.equal(f.calls.saves[0].filename, "Christian-Roots-2026-12-06-ko.png");
      assert.deepEqual(Buffer.from(f.calls.saves[0].base64, "base64"), PNG);
      assert.deepEqual(f.calls.canvases[0], { width: 1176, height: 1806, mime: "image/png" });
      assert.equal(f.calls.drawn.length, 1);
      assert.deepEqual(f.calls.revoked, f.calls.urls.map(entry => entry.url));
    });
  }
  await check("native PNG keeps the full original image dimensions", async () => {
    const f = fixture({ width: 1536, height: 2048 });
    assert.equal(await f.saveAdventWordCard(originalFile(), 24, "fr"), "photos");
    assert.deepEqual(f.calls.canvases[0], { width: 1536, height: 2048, mime: "image/png" });
    assert.equal(f.calls.saves[0].filename, "Christian-Roots-2026-12-24-fr.png");
  });
  for (const lang of ["ko", "en", "de", "fr", "es"]) {
    await check(`${lang} produces an installed-plugin-compatible filename`, async () => {
      const f = fixture();
      assert.equal(await f.saveAdventWordCard(originalFile(), 1, lang), "photos");
      assert.equal(f.calls.saves[0].filename, `Christian-Roots-2026-12-01-${lang}.png`);
    });
  }
  await check("missing native capability gives an update result without a fake download", async () => {
    const f = fixture({ available: false });
    assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), "update-required");
    assert.equal(f.calls.saves.length, 0);
    assert.equal(f.calls.downloads.length, 0);
  });
  for (const [code, expected] of [
    ["PHOTO_PERMISSION_DENIED", "permission-denied"],
    ["CANCELLED", "cancelled"], ["CANCELED", "cancelled"],
    ["EXPORT_BUSY", "busy"], ["UNIMPLEMENTED", "update-required"], ["UNAVAILABLE", "update-required"],
    ["SAVE_FAILED", "failed"],
  ]) {
    await check(`native ${code} maps to ${expected} and releases the temporary image`, async () => {
      const f = fixture({ nativeError: Object.assign(new Error(code), { code }) });
      assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), expected);
      assert.equal(f.calls.downloads.length, 0);
      assert.deepEqual(f.calls.revoked, f.calls.urls.map(entry => entry.url));
    });
  }
  await check("a native AbortError is a cancellation", async () => {
    const f = fixture({ nativeError: new DOMException("Aborted", "AbortError") });
    assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), "cancelled");
  });
  for (const response of [{}, { destination: "unknown" }, null]) {
    await check(`unconfirmed native response ${JSON.stringify(response)} cannot report success`, async () => {
      const f = fixture({ response });
      assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), "failed");
      assert.equal(f.calls.downloads.length, 0);
    });
  }
  for (const [name, options] of [
    ["decode error", { decodeError: true }],
    ["zero image width", { width: 0 }],
    ["missing canvas context", { noContext: true }],
    ["missing PNG output", { noPng: true }],
    ["PNG read failure", { readError: true }],
  ]) {
    await check(`${name} reports failure with no native write`, async () => {
      const f = fixture(options);
      assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), "failed");
      assert.equal(f.calls.saves.length, 0);
      assert.equal(f.calls.downloads.length, 0);
      assert.deepEqual(f.calls.revoked, f.calls.urls.map(entry => entry.url));
    });
  }
  for (const [name, file, day, lang] of [
    ["empty file", new File([], "empty.webp", { type: "image/webp" }), 6, "ko"],
    ["non-WebP file", new File([PNG], "wrong.png", { type: "image/png" }), 6, "ko"],
    ["oversized file", { type: "image/webp", size: 16 * 1024 * 1024 + 1 }, 6, "ko"],
    ["day zero", originalFile(), 0, "ko"], ["day 25", originalFile(), 25, "ko"],
    ["fractional day", originalFile(), 6.5, "ko"], ["unsupported language", originalFile(), 6, "xx"],
  ]) {
    await check(`${name} is rejected before native write`, async () => {
      const f = fixture();
      assert.equal(await f.saveAdventWordCard(file, day, lang), "failed");
      assert.equal(f.calls.saves.length, 0);
      assert.equal(f.calls.downloads.length, 0);
      assert.equal(f.calls.urls.length, 0);
    });
  }
  for (const [name, options] of [["decode", { stallDecode: true }], ["PNG encode", { stallEncode: true }]]) {
    await check(`${name} timeout restores a failed result and cleans up without waiting 15 seconds`, async () => {
      const f = fixture(options);
      const result = f.saveAdventWordCard(originalFile(), 6, "ko");
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(f.calls.timers.size, 1);
      f.fireTimers(15_000);
      assert.equal(await result, "failed");
      assert.equal(f.calls.saves.length, 0);
      assert.equal(f.calls.timers.size, 0);
      assert.deepEqual(f.calls.revoked, f.calls.urls.map(entry => entry.url));
    });
  }
  const component = fs.readFileSync(path.join(ROOT, "components/AdventCalendarDialogs.tsx"), "utf8");
  await check("actual save button ignores double taps until the first save resolves", async () => {
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const f = saveButtonFixture(component, { pending });
    const first = f.save();
    await f.save();
    assert.equal(f.calls.saves.length, 1);
    assert.equal(f.lock.current, true);
    assert.deepEqual(f.calls.saving, [true]);
    finish("photos");
    await first;
    assert.equal(f.lock.current, false);
    assert.deepEqual(f.calls.saving, [true, false]);
    assert.equal(f.calls.feedback.at(-1), "savedPhotos");
    await f.save();
    assert.equal(f.calls.saves.length, 2, "A completed save must release the tap lock");
  });
  for (const [result, feedback] of [
    ["photos", "savedPhotos"], ["files", "savedFiles"], ["download-started", "downloadStarted"],
    ["permission-denied", "photoPermission"], ["update-required", "saveUpdate"],
    ["busy", "saveBusy"], ["failed", "saveError"], ["cancelled", null],
  ]) {
    await check(`actual save button presents ${result} without claiming an unconfirmed save`, async () => {
      const f = saveButtonFixture(component, { result });
      await f.save();
      assert.equal(f.calls.feedback.at(-1), feedback);
      assert.equal(f.lock.current, false);
      assert.deepEqual(f.calls.saving, [true, false]);
    });
  }
  await check("actual save button retries after an exception", async () => {
    const f = saveButtonFixture(component, { saveError: true });
    await f.save();
    assert.equal(f.calls.feedback.at(-1), "saveError");
    assert.equal(f.lock.current, false);
    await f.save();
    assert.equal(f.calls.saves.length, 2);
  });
  await check("actual save button loads a card still preparing and clears its request deadline", async () => {
    const f = saveButtonFixture(component, { noFile: true });
    await f.save();
    assert.equal(f.calls.fetches.length, 1);
    assert.equal(f.calls.saves.length, 1);
    assert.equal(f.calls.saves[0][0].name, "06_john_3_16_ko.webp");
    assert.equal(f.calls.saves[0][0].type, "image/webp");
    assert.equal(f.calls.saves[0][0].size, CARD.byteLength);
    assert.ok(f.calls.fetches[0][1].signal instanceof AbortSignal);
    assert.equal(f.calls.timers.size, 0);
    assert.equal(f.lock.current, false);
  });
  await check("actual save button reports failed source loading and releases its lock", async () => {
    const f = saveButtonFixture(component, { noFile: true, response: { ok: false } });
    await f.save();
    assert.equal(f.calls.saves.length, 0);
    assert.equal(f.calls.feedback.at(-1), "saveError");
    assert.equal(f.calls.timers.size, 0);
    assert.equal(f.lock.current, false);
  });
  for (const qtFirst of [false, true]) {
    await check(`QT photo sharing and Advent saving reuse one official proxy (${qtFirst ? "QT" : "Advent"} loaded first)`, async () => {
      const f = fixture({ qtFirst });
      const qt = f.loadQtShare();
      const file = new File([PNG], "Christian-Roots-2026-12-06-ko.png", { type: "image/png" });
      const record = { date: "2026-12-06", reflection_type: "photo", photo_caption: "Offline fixture memo", photo_path: "fixture/photo.jpg" };
      assert.equal(await qt.shareQtRecord({ record, lang: "ko", photoFile: file }), "shared");
      assert.equal(f.calls.prepares.length, 1);
      assert.equal(f.calls.prepares[0].filename, file.name);
      assert.deepEqual(Buffer.from(f.calls.prepares[0].base64, "base64"), PNG);
      assert.equal(f.calls.shares.length, 1);
      assert.deepEqual(Array.from(f.calls.shares[0].files), ["file:///mock/Christian-Roots-2026-12-06-ko.png"]);
      assert.equal(f.calls.shares[0].text, "Offline fixture memo");
      assert.equal(await f.saveAdventWordCard(originalFile(), 6, "ko"), "photos");
      assert.equal(f.calls.saves.length, 1);
      assert.deepEqual(f.calls.registered, ["RootsWordCardExport"], "Both paths must use one official registration");
      assert.equal(f.calls.downloads.length, 0);
    });
  }
  for (const [name, options, expected] of [
    ["missing plugin", { available: false }, "native-update-required"],
    ["prepare failure", { prepareError: new Error("prepare failed") }, "failed"],
    ["share cancellation", { shareError: new DOMException("Aborted", "AbortError") }, "cancelled"],
    ["invalid native URI", { prepareUri: "blob:not-a-native-file" }, "failed"],
  ]) {
    await check(`existing QT photo ${name} retains its result and avoids a fake download`, async () => {
      const f = fixture(options);
      const qt = f.loadQtShare();
      const file = new File([PNG], "Christian-Roots-2026-12-06-ko.png", { type: "image/png" });
      assert.equal(await qt.shareQtRecord({ record: { date: "2026-12-06", reflection_type: "photo", photo_caption: "Fixture" }, lang: "ko", photoFile: file }), expected);
      assert.equal(f.calls.downloads.length, 0);
      assert.equal(f.calls.saves.length, 0);
      assert.equal(f.calls.copies.length, 0);
    });
  }
  await check("existing native text QT sharing still hands off formatted text without image calls", async () => {
    const f = fixture();
    const qt = f.loadQtShare();
    assert.equal(await qt.shareQtRecord({ record: { date: "2026-12-06", qt_mode: "free", bible_ref: "요한복음 3:16", meditation: "Offline text fixture" }, lang: "ko" }), "shared");
    assert.equal(f.calls.shares.length, 1);
    assert.match(f.calls.shares[0].text, /Offline text fixture/);
    assert.equal(f.calls.prepares.length, 0);
    assert.equal(f.calls.saves.length, 0);
  });
  const qtSource = fs.readFileSync(path.join(ROOT, "lib/qtShare.ts"), "utf8");
  for (const [name, hash] of [
    ["prepareQtPhotoFile", "ac51eaee97c6c23ec03e0bbe20e408f19e5cb94a78e0c7cfef7e220527c74b62"],
    ["shareQtRecord", "cb4d8a42ca00fe5d6a54b50506c38b3799aa2029b21f1e3565e5a224a8d3cc3f"],
  ]) {
    await check(`existing ${name} function remains byte-for-byte unchanged`, async () => {
      assert.equal(crypto.createHash("sha256").update(findFunction(qtSource, name)).digest("hex"), hash);
    });
  }
  await check("the existing Advent WebP share function is byte-for-byte unchanged", async () => {
    const share = findFunction(component, "share");
    assert.equal(crypto.createHash("sha256").update(share).digest("hex"), "716b8a4b69c60409933652fc989b0012f3636b8cbb3861130108ad2ee9177825");
  });
  console.log(`${passed} Advent save regression checks passed; native storage, image decoding and canvas are mocked. No device or production writes.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
