/* Evaluate the actual Home notice gates without network or account writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'app/page.tsx'), 'utf8');
const ast = ts.createSourceFile('home.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function find(predicate) {
  let result;
  function visit(node) { if (!result && predicate(node)) result = node; ts.forEachChild(node, visit); }
  visit(ast); assert.ok(result, 'Actual Home expression must exist'); return result;
}
function declaration(name) {
  return find(node => ts.isVariableDeclaration(node) && node.name.getText(ast) === name).initializer.getText(ast);
}
function evaluate(expression, context) {
  return vm.runInNewContext(expression, context);
}
const allowed = {
  generalHomePopupsAllowed: true, homePopupsReady: true,
  maintenanceAnnouncement: { pending: true }, personalCampaignPopupBlocked: false,
  personalChallenge: { ready: true }, announcementRewardChecksReadyFor: 'user-1', profile: { id: 'user-1' },
  showHomeQTGuide: false, visiblePersonalChallengeReward: null,
  visiblePersonalChallengeAnnouncement: false, visibleMessengerShareAnnouncement: false, visibleAdventAnnouncement: false,
};
let checks = 0;
function check(test, message) { assert.ok(test, message); checks++; }
const notice = declaration('visibleMaintenanceAnnouncement');
check(evaluate(notice, allowed) === true, 'An idle, ordinary Home entry can show the pending notice');
for (const patch of [
  { generalHomePopupsAllowed: false }, { homePopupsReady: false },
  { maintenanceAnnouncement: { pending: false } }, { personalCampaignPopupBlocked: true },
  { personalChallenge: { ready: false } }, { announcementRewardChecksReadyFor: 'another-account' },
  { showHomeQTGuide: true }, { visiblePersonalChallengeReward: {} },
  { visiblePersonalChallengeAnnouncement: true }, { visibleMessengerShareAnnouncement: true },
  { visibleAdventAnnouncement: true },
]) check(evaluate(notice, { ...allowed, ...patch }) === false, `Existing flow retains priority: ${JSON.stringify(patch)}`);

const shop = declaration('homeShopEntryBlocked');
const shopContext = {};
function collectIds(node) {
  if (ts.isIdentifier(node)) shopContext[node.text] = false;
  ts.forEachChild(node, collectIds);
}
collectIds(find(node => ts.isVariableDeclaration(node) && node.name.getText(ast) === 'homeShopEntryBlocked').initializer);
check(evaluate(shop, { ...shopContext, visibleMaintenanceAnnouncement: true }) === true, 'The map shop cannot open under this modal');

const giftElement = find(node => ts.isJsxSelfClosingElement(node) && node.tagName.getText(ast) === 'HomeHeartShopGift');
const giftGate = giftElement.attributes.properties.find(node => ts.isJsxAttribute(node) && node.name.getText(ast) === 'eligible').initializer.expression.getText(ast);
const giftContext = {
  isGiftNotificationHome: false, homeDialogBlocked: false, effectiveUpdatePrompt: null,
  generalHomePopupsAllowed: true, personalCampaignPopupBlocked: false,
  personalChallenge: { ready: true }, announcementRewardChecksReadyFor: 'user-1', profile: { id: 'user-1' },
  visiblePersonalChallengeReward: null, visiblePersonalChallengeAnnouncement: false,
  visibleMessengerShareAnnouncement: false, visibleAdventAnnouncement: false,
  visibleMaintenanceAnnouncement: true,
};
check(evaluate(giftGate, giftContext) === false, 'An ordinary gift popup waits while the maintenance notice is visible');
check(evaluate(giftGate, { ...giftContext, visibleMaintenanceAnnouncement: false }) === true, 'Dismissing the notice releases the existing gift queue');
check(evaluate(giftGate, { ...giftContext, isGiftNotificationHome: true }) === true, 'A targeted gift-notification visit keeps its original gate');

const back = find(node => ts.isCallExpression(node) && node.expression.getText(ast) === 'useAndroidBackHandler').arguments[0];
const backCode = ts.transpileModule(`const handleBack = ${back.getText(ast)}; handleBack();`, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
}).outputText;
let acknowledgements = 0;
check(evaluate(backCode, {
  visibleMaintenanceAnnouncement: true,
  maintenanceAnnouncement: { acknowledge() { acknowledgements++; } },
}) === true && acknowledgements === 1, 'Android Back dismisses this notice without reaching any existing reward handler');

for (const file of ['app/qt/write/page.tsx', 'app/qt/photo/page.tsx', 'lib/reflectionProgress.ts']) {
  check(!fs.readFileSync(path.join(root, file), 'utf8').includes('maintenanceAnnouncement'), `${file} has no maintenance integration`);
}
console.log(`PASS maintenance Home integration: ${checks} checks; ordinary/post-completion/gift visits, existing popup priority, shop/gift exclusion and Android Back. No service calls.`);
