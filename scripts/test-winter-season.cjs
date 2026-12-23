/* Local date boundaries only. No account, server or clock changes needed. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../lib/christmasLoading.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const helpers = {};
new Function("exports", outputText)(helpers);
const dates = [
  ["", false, false, false],
  ["2026-11-25", false, false, false],
  ["2026-11-26", true, true, false],
  ["2026-12-24", true, true, false],
  ["2026-12-25", true, true, true],
  ["2026-12-26", true, true, false],
  ["2026-12-31", true, true, false],
  ["2027-01-01", true, false, false],
  ["2027-01-11", true, false, false],
  ["2027-01-31", true, false, false],
  ["2027-02-01", false, false, false],
  ["2027-12-25", false, false, false],
];
for (const [day, snow, star, celebrate] of dates) {
  assert.deepEqual(helpers.winterDecorations(day), { snow, star, celebrate }, day);
}
console.log("PASS winter scene, stars and Christmas greeting dates");

// Run the actual viewport painter with a deterministic frame clock, including
// a mid-flight rotation. No real canvas, network or browser storage is needed.
const gold = {};
const renderer = fs.readFileSync(path.join(__dirname, "../components/christmasFireworks.ts"), "utf8");
const { outputText: fireworks } = ts.transpileModule(renderer, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const gradient = { addColorStop() {} };
let pending, scale, center;
const context = new Proxy({
  createRadialGradient: () => gradient,
  createLinearGradient: () => gradient,
  setTransform: (sx, b, c, sy) => { scale = [sx, sy]; },
  translate: (x, y) => { center = [x * scale[0], y * scale[1]]; },
}, { get: (target, key) => target[key] ?? (() => {}) });
const motion = { matches: false };
const browser = {
  devicePixelRatio: 3,
  matchMedia: () => motion,
  requestAnimationFrame: callback => { pending = callback; return 1; },
  cancelAnimationFrame: () => { pending = undefined; },
};
const doc = { createElement: () => ({ getContext: () => context }) };
new Function("exports", "window", "document", "performance", fireworks)(gold, browser, doc, { now: () => 0 });
let viewport, map;
const canvas = { isConnected: true, getContext: () => context, getBoundingClientRect: () => viewport };
const layer = { isConnected: true, hasAttribute: () => false, getBoundingClientRect: () => map };
const stop = gold.playChristmasFireworks(canvas, layer);
assert.equal(gold.CHRISTMAS_GREETING_MS, 5400);
for (const [ms, width, height, left, top, w, h] of [
  [450, 390, 844, 16, 148, 358, 201],
  [1120, 844, 390, 223, 148, 398, 146],
  [1960, 568, 320, 85, 140, 398, 76],
  [2780, 820, 1180, 120, 157, 580, 326],
  [3580, 1180, 820, 347, 116, 652, 367],
  [4130, 1920, 1080, 720, 124, 680, 382],
]) {
  viewport = { width, height, left: 0, top: 0 };
  map = { left, top, width: w, height: h };
  pending(ms);
  assert.ok(canvas.width * canvas.height < 2354000);
  assert.ok(Math.abs(center[0] * width / canvas.width - (left + .245 * w)) < .01);
  assert.ok(Math.abs(center[1] * height / canvas.height - (top + .125 * h)) < .01);
}
stop();
assert.equal(pending, undefined);
assert.equal(canvas.width, 0);
motion.matches = true;
assert.equal(gold.playChristmasFireworks(canvas, layer), undefined);
assert.equal(pending, undefined);
motion.matches = false;
assert.equal(gold.playChristmasFireworks({ getContext: () => null }, layer), undefined);
console.log("PASS Christmas fireworks alignment, rotation, cleanup and reduced motion");
