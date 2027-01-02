/* Offline regression checks using the real writer functions; no service calls. */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app/qt/write/page.tsx"), "utf8");
const ast = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const flowCopyModule = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, "lib/qtFlowCopy.ts"), "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: flowCopyModule.exports });
const { qtFlowCopy } = flowCopyModule.exports;
// Compile each writer function once. Every case still runs in a fresh VM.
const writerFunctions = new Map();
function extract(name, tree = ast) {
  if (tree === ast && writerFunctions.has(name)) return writerFunctions.get(name);
  let found;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  assert(found, `Missing actual function: ${name}`);
  const code = ts.transpileModule(found.getText(tree).replace(/^export /, ""), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
  }).outputText;
  if (tree === ast) writerFunctions.set(name, code);
  return code;
}

function checkEntryDates() {
  const modules = {};
  for (const name of ["date", "qtEntry"]) {
    const exports = {};
    const text = fs.readFileSync(path.join(root, `lib/${name}.ts`), "utf8");
    const { outputText } = ts.transpileModule(text, {
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    });
    vm.runInNewContext(outputText, {
      exports, URLSearchParams,
      require(id) {
        assert.ok(id === "@/lib/date" || id === "./date", `Unexpected dependency: ${id}`);
        return modules.date;
      },
    });
    modules[name] = exports;
  }
  const today = "2026-09-06";
  const resolve = query => modules.qtEntry.resolveQTEntryDate(new URLSearchParams(query), today);
  for (const query of ["", "entry=home&date=2026-09-05", "entry=qt&resume=true&date=2026-09-05"]) {
    assert.deepEqual({ ...resolve(query) }, { date: today, isCatchUp: false }, "New and resumed entries use the device date");
  }
  assert.deepEqual({ ...resolve("editId=record-edit&entry=qt&catchup=true&date=2026-09-05") },
    { date: today, isCatchUp: false }, "The edit URL cannot supply the persisted record date");
  assert.deepEqual({ ...resolve("entry=qt&catchup=true&date=2026-09-05") },
    { date: "2026-09-05", isCatchUp: true }, "A selected past date stays fixed in catch-up");
  assert.deepEqual({ ...resolve("entry=qt&catchup=true&date=2024-02-29") },
    { date: "2024-02-29", isCatchUp: true }, "A real leap day is accepted");
  for (const query of [
    "entry=home&catchup=true&date=2026-09-05",
    "catchup=true&date=2026-09-05",
    "entry=qt&catchup=true",
    "entry=qt&catchup=true&date=2026-9-05",
    "entry=qt&catchup=true&date=2026-02-29",
    "entry=qt&catchup=true&date=2026-08-32",
    "entry=qt&catchup=true&date=2026-09-06",
    "entry=qt&catchup=true&date=2026-09-07",
  ]) assert.equal(resolve(query), null, `Invalid catch-up route is rejected: ${query}`);
}

function createContext(options = {}) {
  const today = options.today ?? "2026-09-06";
  const ownerId = options.ownerId ?? options.rows?.[0]?.user_id ?? "user-1";
  const selectedDate = options.date ?? today;
  const rows = options.rows ?? [{ id: "draft-1", is_draft: true, meditation: "draft text" }];
  const state = {
    rows: rows.map(row => ({ user_id: ownerId, date: selectedDate, ...row })),
    routes: [], queries: [], notices: [], recipients: [], progress: [], savedSnapshots: [], observations: [],
    shareNotifications: [], completionMarks: [],
    dailyHeartProofs: [], challengeCaptures: [], challengeCompletions: [], shareBadgeChecks: [], homeReturns: [],
    adventCaptures: [], adventCompletions: [], toastDetails: [], clearedTimers: [], shareOptionLoads: [],
    clientCreations: 0, userLookups: 0,
    recipientsFailures: options.recipientsFailures ?? 0,
    progressFailures: options.progressFailures ?? 0,
    removed: 0, bodyWrites: 0,
  };
  const context = {
    console: { warn() {}, error() {} },
    beginObservation: () => null, rememberObservationFlow() {},
    observe: (_flow, event, details) => state.observations.push({ event, details }),
    observationError: error => error?.code ? { error_code: error.code } : {},
    getCompletionObservation: () => null, completionObservationRef: { current: null },
    completionRetryRef: { current: false }, retryToastObservationRef: { current: null },
    setTimeout, clearTimeout, AbortController,
    window: { clearTimeout: timer => { state.clearedTimers.push(timer); clearTimeout(timer); } },
    saving: false, completionSavingRef: { current: false },
    pendingCompletionRef: { current: null },
    completionShareRecordRef: { current: null }, completionHomeReturnRef: { current: null },
    resumePendingRef: { current: null }, resumeGenerationRef: { current: 0 },
    autoSaveTimerRef: { current: null }, draftSaveChainRef: { current: Promise.resolve() },
    selectedDate, todayStr: today, isCatchUp: !options.edit && selectedDate !== today,
    savedEditDate: options.edit && !Object.hasOwn(options, "savedEditDate")
      ? rows.find(row => row.id === "record-edit")?.date ?? selectedDate : options.savedEditDate ?? null,
    mode: options.mode ?? "free", selectedTranslation: 92, cur: 5,
    freeText: "My saved reflection", decisions: ["My decision"], answers: {},
    bibleRef: "John 1:1", keyVerse: "1 Beginning", passages: [{ ref: "John 1:1" }],
    passageVerses: [{ num: 1, text: "Beginning" }], selectedVerseNums: ["1"],
    sermonTitle: "", lang: options.lang ?? "ko", isEditMode: options.edit === true,
    editId: options.edit ? "record-edit" : null,
    draftBackupUserId: ownerId, sessionOwnerRef: { current: ownerId }, hasSchedule: false,
    latestDraftSnapshotRef: { current: null }, lastLocalBackupSignatureRef: { current: "" },
    router: { push: url => state.routes.push(url), replace: url => state.routes.push(url) },
    leaveAfterSave: action => action(),
    getLocalDateString: () => today,
    nextDraftClientUpdatedAt: () => "2026-09-06T12:00:00.000Z",
    getQtDraftSessionUser: async () => { state.userLookups += 1; return { id: ownerId }; },
    t: value => value, trQT: value => value, trQTVars: value => value,
    qtFlowCopy,
    showToast: (value, kind) => { state.notices.push(value); state.toastDetails.push({ value, kind }); },
    completeShareTargets: [], showCompleteSharePrompt: false,
    completeShareOptionsState: { cancel() {}, load: async force => { state.shareOptionLoads.push(force); } },
    saveQTDraftBackup: snapshot => { state.savedSnapshots.push(snapshot); return true; },
    loadQTDraftBackup: () => state.savedSnapshots.at(-1),
    removeQTDraftBackup: () => { state.removed += 1; },
    syncQtCompletionRecipients: async (_client, id, owner, recipients) => {
      state.recipients.push({ id, owner, recipients: [...recipients] });
      if (state.recipientsFailures-- > 0) throw new Error("Simulated recipient network failure");
    },
    recordProgressBeforeCompletion: async (_client, user, recordId) => {
      state.progress.push({ user, recordId });
      return !(state.progressFailures-- > 0);
    },
    recordBibleReflectionProgress: async (_client, user, date) => { state.progress.push({ user, date }); },
    withQtDraftTimeout: promise => promise,
    markBibleReflectionCompletedForNotifications: async date => { state.completionMarks.push(date); },
    createBibleReflectionShareNotificationsBestEffort: async ({ qtRecordId, visibility, partnerRecipientIds }) => {
      state.shareNotifications.push({ qtRecordId, visibility, partnerRecipientIds: [...(partnerRecipientIds ?? [])] });
    },
    // Imported service boundaries stay offline; retain their inputs so the
    // actual writer's completion ordering and retry snapshot can be checked.
    capturePersonalChallengeCompletion: (userId, completionDate) => {
      const proof = options.personalChallengeContext ?? null;
      state.challengeCaptures.push({ userId, completionDate, proof });
      return proof;
    },
    recordPersonalChallengeReflectionCompletedBestEffort: async (_client, userId, date, recordId, proof) => {
      state.challengeCompletions.push({ userId, date, recordId, proof });
    },
    beginDailyReflectionHeartWrite: (userId, completionDate) => completionDate === today ? { userId, completionDate } : null,
    captureDailyReflectionHeart: (userId, completionDate) => completionDate === today ? { userId, completionDate } : null,
    recordDailyReflectionHeart: (_client, context, recordId) => {
      if (context) state.dailyHeartProofs.push({ ...context, recordId });
    },
    beginAdventCompletionWrite: (userId, completionDate) => {
      const proof = completionDate === today ? options.adventCompletion ?? null : null;
      state.adventCaptures.push({ userId, completionDate, proof });
      return proof;
    },
    recordAdventCompletion: (_client, userId, date, recordId, utcOffsetMinutes) => {
      state.adventCompletions.push({ userId, date, recordId, utcOffsetMinutes });
      return options.adventRequest ?? Promise.resolve(true);
    },
    checkAndAwardQtShareBadges: async (_client, userId) => { state.shareBadgeChecks.push(userId); },
    markPostReflectionHomeReturn: completion => { state.homeReturns.push(completion); },
  };
  for (const [setter, name] of Object.entries({
    setChapter: "chapter", setStartV: "startV", setEndV: "endV", setEndChapter: "endChapter", setCrossChapter: "crossChapter",
    setCompleteShareTargets: "completeShareTargets",
    setCompletionReady: "completionReady", setSaving: "saving", setPendingCompletion: "pendingCompletion", setShowCompleteSharePrompt: "showCompleteSharePrompt",
    setBibleStep: "bibleStep", setPassageVerses: "passageVerses", setBibleRef: "bibleRef",
    setPassages: "passages", setKeyVerse: "keyVerse", setSelectedVerseNums: "selectedVerseNums",
    setPassageExpanded: "passageExpanded",
    setBibleError: "bibleError", setFreeText: "freeText", setDecisions: "decisions",
  })) context[setter] = value => { context[name] = value; };

  function query(table) {
    let operation = "read", payload, columns, limit, single = false, optional = false;
    const filters = {};
    return {
      select(value = "*") { columns = value; return this; }, eq(key, value) { filters[key] = value; return this; },
      limit(value) { limit = value; return this; }, abortSignal() { return this; },
      order() { return this; }, single() { single = true; return this; }, maybeSingle() { single = optional = true; return this; },
      update(value) { operation = "update"; payload = value; return this; },
      insert(value) { operation = "insert"; payload = value; return this; },
      then(resolve, reject) {
        state.queries.push({ table, operation, payload, filters, columns, single });
        if (table === "profiles") {
          const data = { id: ownerId, last_checkin: options.lastCheckin ?? null };
          return Promise.resolve({ data, error: null }).then(resolve, reject);
        }
        if (operation === "update" && options.editError && filters.id === "record-edit") {
          return Promise.resolve({ data: null, error: options.editError }).then(resolve, reject);
        }
        if (operation === "insert" && options.concurrentInsert) {
          if (!state.rows.length) state.rows.push({ ...options.concurrentInsert });
          const error = { code: "23505", message: 'duplicate key value violates unique constraint "uq_qt_records_one_completed_per_user_date"' };
          return Promise.resolve({ data: null, error }).then(resolve, reject);
        }
        // A second device can commit between lookup and update. Evaluate every
        // predicate at write time, and return a snapshot of the affected rows.
        if (operation === "update") options.beforeUpdate?.(state.rows);
        const matched = operation === "insert" ? [{ ...payload, id: "inserted-1" }]
          : state.rows.filter(row => Object.entries(filters).every(([key, value]) => row[key] === value)).slice(0, limit);
        if (operation === "insert") state.rows.push(...matched);
        if (operation === "update") matched.forEach(row => Object.assign(row, payload));
        if (operation !== "read" && payload.meditation !== undefined) state.bodyWrites += matched.length;
        if (single && matched.length !== 1 && !(optional && matched.length === 0)) {
          return Promise.resolve({ data: null, error: { code: "PGRST116", message: "Expected exactly one row" } }).then(resolve, reject);
        }
        const result = matched.map(row => ({ ...row }));
        return Promise.resolve({ data: single ? result[0] ?? null : result, error: null }).then(resolve, reject);
      },
    };
  }
  context.createClient = () => { state.clientCreations += 1; return { from: query }; };
  vm.createContext(context);
  const contentSource = fs.readFileSync(path.join(root, "lib/qtDraftContent.ts"), "utf8");
  const contentTree = ts.createSourceFile("content.ts", contentSource, ts.ScriptTarget.Latest, true);
  vm.runInContext(extract("hasMeaningfulQTWriteDraftContent", contentTree), context);
  for (const name of [
    "handleChapterChange", "getDraftSnapshot", "getDraftSignature", "hasDraftContent", "persistDraftBackup",
    "showExistingCompletion", "readCompletedReflection",
    "buildStandardBibleRef", "buildCompleteRecordData", "buildSundayBibleRef", "rememberPendingCompletion", "finishPendingCompletion",
    "cancelDeferredResume", "returnHomeAfterCompletion", "isCompletedQtDateConflict", "observeSaveFailure",
    "validateCompletionContent", "loadCompleteShareOptions", "openCompleteSharePrompt", "save",
  ]) vm.runInContext(extract(name), context);
  if (options.useRealDateProgress) vm.runInContext(extract("recordProgressBeforeCompletion"), context);
  return { state, context };
}

function clearCompletionFields(context) {
  Object.assign(context, {
    answers: {}, decisions: [""], freeText: "", bibleRef: "", keyVerse: "",
    passages: [], passageVerses: [], selectedVerseNums: [], sermonTitle: "",
  });
}

async function checkCompletionContent() {
  const languages = ["ko", "en", "de", "fr", "es"];
  for (const key of ["reflectionContentRequired", "sundayContentRequired", "alreadyCompletedTitle", "alreadyCompletedDescription", "copyBeforeLeaving", "goToQT"]) {
    assert.equal(new Set(languages.map(lang => qtFlowCopy(key, lang))).size, languages.length, `${key}: all supported languages have localized feedback`);
  }
  const handlers = [
    { name: "completion prompt", run: context => context.openCompleteSharePrompt() },
    { name: "private save", run: context => context.save({ visibility: "private", partnerRecipientIds: [] }) },
    { name: "shared save", run: context => context.save({ visibility: "all,group-a", partnerRecipientIds: ["partner-a"] }) },
  ];
  const invalidContent = [
    { name: "blank", fields: {} },
    { name: "whitespace", fields: { answers: { meditation: " \n\t", application: "\t " }, decisions: [" \n", "\t "] } },
    { name: "prayers only", fields: { answers: { opening_prayer: "Opening prayer", closing_prayer: "Closing prayer" } } },
    { name: "summary only", fields: { answers: { summary: "A passage summary" } } },
    { name: "key verse only", fields: { keyVerse: "A selected verse", selectedVerseNums: ["1"] } },
    { name: "passage and sermon title only", fields: { bibleRef: "John 1:1", passages: [{ ref: "John 1:1" }], sermonTitle: "Sermon title" } },
    { name: "free-form field only", fields: { freeText: "Text from another writing mode" } },
  ];

  async function expectRejected(mode, input, handler, options = {}) {
    const { context, state } = createContext({ mode, lang: options.lang });
    clearCompletionFields(context);
    Object.assign(context, input.fields);
    context.completionRetryRef.current = options.retry === true;
    const backup = { retained: "local draft" };
    const timer = { retained: "autosave timer" };
    const resume = { retained: "foreground draft" };
    const latestSnapshot = { retained: "latest draft snapshot" };
    state.savedSnapshots.push(backup);
    context.lastLocalBackupSignatureRef.current = "retained backup signature";
    context.latestDraftSnapshotRef.current = latestSnapshot;
    context.autoSaveTimerRef.current = timer;
    context.resumePendingRef.current = resume;
    context.resumeGenerationRef.current = 7;
    context.showCompleteSharePrompt = handler.name !== "completion prompt";
    const promptWasOpen = context.showCompleteSharePrompt;
    const targets = ["retained-target"];
    context.completeShareTargets = targets;
    const formBefore = JSON.stringify(context.getDraftSnapshot());
    const rowsBefore = JSON.stringify(state.rows);
    const label = `${mode}, ${input.name}, ${handler.name}${options.retry ? ", retry flag without committed record" : ""}`;

    await handler.run(context);

    const key = mode === "sunday" ? "sundayContentRequired" : "reflectionContentRequired";
    assert.deepEqual(state.toastDetails, [{ value: qtFlowCopy(key, context.lang), kind: "error" }], `${label}: localized content error`);
    assert.equal(state.clientCreations, 0, `${label}: no database client or authentication work`);
    assert.equal(state.userLookups, 0, label);
    assert.equal(state.queries.length, 0, `${label}: no record lookup or write`);
    assert.equal(state.bodyWrites, 0, label);
    assert.equal(JSON.stringify(state.rows), rowsBefore, `${label}: saved records remain intact`);
    assert.equal(state.recipients.length, 0, `${label}: no sharing changes`);
    assert.equal(state.shareBadgeChecks.length, 0, label);
    assert.equal(state.shareOptionLoads.length, 0, `${label}: no sharing options load`);
    assert.equal(state.progress.length, 0, `${label}: no completion progress`);
    assert.equal(state.challengeCaptures.length, 0, label);
    assert.equal(state.challengeCompletions.length, 0, label);
    assert.equal(state.adventCaptures.length, 0, label);
    assert.equal(state.adventCompletions.length, 0, label);
    assert.equal(state.removed, 0, `${label}: draft backup is retained`);
    assert.equal(state.savedSnapshots.length, 1, label);
    assert.equal(state.savedSnapshots[0], backup, label);
    assert.equal(context.latestDraftSnapshotRef.current, latestSnapshot, label);
    assert.equal(context.lastLocalBackupSignatureRef.current, "retained backup signature", label);
    assert.equal(state.clearedTimers.length, 0, `${label}: autosave remains scheduled`);
    assert.equal(context.autoSaveTimerRef.current, timer, label);
    assert.equal(context.resumePendingRef.current, resume, label);
    assert.equal(context.resumeGenerationRef.current, 7, label);
    assert.equal(JSON.stringify(context.getDraftSnapshot()), formBefore, `${label}: all entered fields remain intact`);
    assert.equal(context.showCompleteSharePrompt, promptWasOpen, `${label}: writing or sharing UI remains open`);
    assert.equal(context.completeShareTargets, targets, `${label}: sharing choices remain intact`);
    assert.equal(context.saving, false, label);
    assert.equal(context.completionSavingRef.current, false, label);
    assert.equal(context.pendingCompletionRef.current, null, label);
    assert.equal(context.completionRetryRef.current, options.retry === true, label);
    assert.notEqual(context.completionReady, true, label);
    assert.equal(state.routes.length, 0, `${label}: stay in the writer`);
    assert.equal(state.observations.some(item => item.event === "save_requested" || item.event === "retry_clicked"), false, label);
  }

  for (const mode of ["6step", "sunday"]) {
    for (const input of invalidContent) {
      for (const handler of handlers) await expectRejected(mode, input, handler);
    }
    for (const handler of handlers) await expectRejected(mode, invalidContent[0], handler, { retry: true });
    for (const lang of languages) {
      await expectRejected(mode, invalidContent[0], handlers[0], { lang });
    }

    for (const valid of [
      { name: "meditation only", answers: { meditation: "  My reflection  " }, decisions: [""] },
      { name: "application only", answers: { application: "  My application  " }, decisions: [""] },
      { name: "first resolution only", answers: {}, decisions: ["  My resolution  "] },
      { name: "later resolution only", answers: {}, decisions: ["", " \n\t", "  My later resolution  "] },
    ]) {
      for (const sharing of [{ visibility: "private", partnerRecipientIds: [] }, { visibility: "group-a", partnerRecipientIds: ["partner-a"] }]) {
        const { context, state } = createContext({ mode });
        clearCompletionFields(context);
        context.answers = valid.answers;
        context.decisions = valid.decisions;
        context.completeShareTargets = ["old-target"];
        context.openCompleteSharePrompt();
        const label = `${mode}, ${valid.name}, ${sharing.visibility}`;
        assert.equal(context.showCompleteSharePrompt, true, `${label}: sharing chooser opens`);
        assert.equal(context.completeShareTargets.length, 0, `${label}: start a fresh sharing choice`);
        assert.deepEqual(state.shareOptionLoads, [false], `${label}: sharing choices load once`);
        assert.equal(state.queries.length, 0, `${label}: opening sharing does not save`);
        await context.save(sharing);
        assert.deepEqual(state.notices, [], label);
        assert.equal(state.bodyWrites, 1, `${label}: exactly one saved body`);
        assert.equal(state.rows[0].is_draft, false, label);
        assert.equal(state.rows[0].meditation, valid.answers.meditation ?? "", `${label}: preserve reflection text`);
        assert.equal(state.rows[0].application, valid.answers.application ?? "", `${label}: preserve application text`);
        assert.equal(state.rows[0].decision, valid.decisions.find(value => value.trim()) ?? "", `${label}: save the entered resolution`);
        assert.equal(state.recipients.length, 1, label);
        assert.deepEqual(state.recipients[0].recipients, sharing.partnerRecipientIds, label);
        assert.equal(state.progress.length, 1, `${label}: normal completion progress`);
        assert.equal(context.completionReady, true, label);
        assert.equal(state.removed, 1, `${label}: cleanup follows successful completion`);
      }
    }

    for (const lock of ["saving", "completionSavingRef"]) {
      const { context, state } = createContext({ mode });
      clearCompletionFields(context);
      if (lock === "saving") context.saving = true;
      else context.completionSavingRef.current = true;
      await context.save();
      assert.equal(state.notices.length, 0, `${mode}: an in-flight save is ignored before content validation`);
      assert.equal(state.clientCreations, 0);
    }

    const { context, state } = createContext({
      mode, edit: true,
      rows: [{ id: "record-edit", user_id: "user-1", is_draft: false, date: "2026-09-06", meditation: "Previous text" }],
    });
    clearCompletionFields(context);
    context.openCompleteSharePrompt();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.bodyWrites, 1, `${mode}: existing-record edits retain their prior minimum-content behavior`);
    assert.equal(state.rows[0].meditation, "");
    assert.equal(state.shareOptionLoads.length, 0, "Editing saves directly without opening sharing");
    assert.equal(state.progress.length, 0, "Editing does not award completion");
    assert.equal(state.routes.at(-1), "/qt/record?id=record-edit");
    assert.deepEqual(state.notices, []);
  }

  const { context, state } = createContext({ mode: "free" });
  clearCompletionFields(context);
  context.freeText = "A free reflection without guided answers or resolutions";
  context.openCompleteSharePrompt();
  assert.equal(context.showCompleteSharePrompt, true, "Free reflections keep their existing completion flow");
  await context.save({ visibility: "private", partnerRecipientIds: [] });
  assert.equal(state.rows[0].meditation, context.freeText);
  assert.equal(context.completionReady, true);
  assert.deepEqual(state.notices, []);
}

async function checkExistingCompletion() {
  const saved = {
    id: "existing-1", user_id: "user-1", date: "2026-09-06", is_draft: false,
    meditation: "Already completed", visibility: "group-b", shared_at: "2026-09-06T09:00:00Z",
  };
  const privateChoice = { visibility: "private", partnerRecipientIds: [] };
  const sharedChoice = { visibility: "group-a", partnerRecipientIds: ["partner-a"] };
  const laterChoice = { ...privateChoice, shareLater: true };

  function assertPreserved({ context, state }, expected) {
    const pending = context.pendingCompletionRef.current;
    assert.equal(pending?.existingRecord, true);
    assert.equal(pending.recordId, expected.id);
    assert.deepEqual(Object.keys(pending.options), [], "A collision does not inherit the new form's sharing choices");
    assert.deepEqual(state.rows, [expected], "Keep the original text, audience and sharing timestamp");
    assert.equal(state.bodyWrites, 0);
    assert.equal(state.recipients.length, 0, "Never reconcile someone else's saved selection");
    assert.equal(state.shareNotifications.length, 0, "Never notify recipients on a collision");
    assert.equal(state.removed, 0, "Retain the unsaved draft");
    assert.equal(state.routes.length, 0, "Stay on the notice until the reader chooses to leave");
    assert.notEqual(context.completionReady, true);
  }
  function assertNoRewards(state) {
    assert.equal(state.progress.length, 0);
    assert.equal(state.challengeCompletions.length, 0);
    assert.equal(state.adventCompletions.length, 0);
    assert.equal(state.dailyHeartProofs.length, 0);
    assert.equal(state.completionMarks.length, 0);
  }

  const resumed = createContext({ rows: [saved] });
  const writer = resumed.context;
  const id = await writer.readCompletedReflection(writer.createClient(), saved.user_id, saved.date);
  assert.equal(id, saved.id);
  const query = resumed.state.queries[0];
  assert.deepEqual(query.filters, { user_id: saved.user_id, date: saved.date, is_draft: false });
  assert.equal(query.columns, "id,user_id,date,is_draft");
  assert.equal(await writer.readCompletedReflection(writer.createClient(), "another", saved.date), null);
  const abort = new AbortController();
  abort.abort();
  assert.equal(await writer.readCompletedReflection(writer.createClient(), saved.user_id, saved.date, abort), null);
  writer.showExistingCompletion("someone-else", id);
  assert.equal(writer.pendingCompletionRef.current, null, "Discard a return check from a different account");
  writer.showExistingCompletion(saved.user_id, id);
  assert.ok(writer.pendingCompletionRef.current.screenText.includes(writer.freeText));
  assert.equal(resumed.state.savedSnapshots.length, 0, "A notice must not create another device copy");
  assert.equal(writer.pendingCompletionRef.current.recoverProgress, false);
  await writer.save(sharedChoice);
  assertPreserved(resumed, saved);
  assertNoRewards(resumed.state);

  const credited = createContext({ rows: [saved], lastCheckin: saved.date });
  await credited.context.save(sharedChoice);
  await credited.context.save();
  assertPreserved(credited, saved);
  assertNoRewards(credited.state);
  assert.equal(credited.context.pendingCompletionRef.current.progressSaved, true);
  const check = credited.state.queries.find(q => q.table === "profiles");
  assert.deepEqual(check.filters, { id: saved.user_id });
  assert.equal(check.columns, "id,last_checkin");
  assert.equal(check.operation, "read");

  for (const [existing, choice] of [
    [saved, privateChoice], [saved, laterChoice], [saved, sharedChoice],
    [{ ...saved, visibility: "private", shared_at: null }, sharedChoice],
  ]) {
    const fixture = createContext({ rows: [existing], progressFailures: 1 });
    const { context, state } = fixture;
    context.showCompleteSharePrompt = true;
    context.completeShareTargets = ["group-a", "partner-a"];
    await context.save(choice);
    assertPreserved(fixture, existing);
    assertNoRewards(state);
    assert.equal(context.completeShareTargets.length, 0);
    assert.ok(context.pendingCompletionRef.current.screenText.includes(context.freeText));
    assert.equal(context.pendingCompletionRef.current.recoverProgress, true);
    await context.save();
    assertPreserved(fixture, existing);
    assert.equal(state.progress.length, 1, "Only the explicit retry attempts progress");
    await context.save();
    assertPreserved(fixture, existing);
    assert.equal(state.progress.length, 2);
    assert.equal(context.pendingCompletionRef.current.progressSaved, true);
    assert.equal(state.challengeCompletions.length, 1, "Only a successful progress repair reaches the existing challenge flow");
    assert.equal(state.queries.every(q => q.operation === "read"), true);
    assert.deepEqual(state.dailyHeartProofs, [{ userId: saved.user_id, completionDate: saved.date, recordId: saved.id }],
      "A duplicate can only reconcile the confirmed saved ID");
  }

  for (const choice of [sharedChoice, privateChoice, laterChoice]) {
    const fixture = createContext({ beforeUpdate: rows => Object.assign(rows[0], saved, { id: "draft-1" }) });
    await fixture.context.save(choice);
    const update = fixture.state.queries.find(q => q.operation === "update");
    assert.deepEqual(update.filters, { id: "draft-1", user_id: saved.user_id, date: saved.date, is_draft: true });
    assert.equal(fixture.context.pendingCompletionRef.current?.recoverProgress, false);
    assertPreserved(fixture, { ...saved, id: "draft-1" });
    assertNoRewards(fixture.state);
  }

  const competing = createContext({ rows: [], concurrentInsert: saved });
  await competing.context.save(sharedChoice);
  assertPreserved(competing, saved);
  assertNoRewards(competing.state);
  assert.equal(competing.context.pendingCompletionRef.current.recoverProgress, false);
  assert.equal(competing.state.queries.filter(q => q.operation === "insert").length, 1,
    "A known duplicate cannot be retried as a schema fallback");
}

async function run() {
  checkEntryDates();
  await checkExistingCompletion();
  await checkCompletionContent();
  {
    const { context, state } = createContext();
    context.handleChapterChange("2");
    assert.equal(context.freeText, "My saved reflection", "Previous preserves free reflection");
    assert.deepEqual(context.decisions, ["My decision"], "Previous preserves decisions");
    assert.equal(context.chapter, "2");
    assert.equal(context.startV, "1");
    assert.equal(context.endV, "1");
    assert.equal(context.persistDraftBackup(), true);
    assert.equal(state.removed, 0, "Returning to selection does not remove today's backup");
    assert.equal(state.savedSnapshots[0].freeText, "My saved reflection");
    assert.equal(state.savedSnapshots[0].decisions[0], "My decision");
  }
  for (const mode of ["free", "6step", "sunday"]) {
    const proof = Object.freeze({ userId: "user-1", completionDate: "2026-09-06", utcOffsetMinutes: 0, capturedAt: "2026-09-06T12:00:00.000Z" });
    const { context, state } = createContext({ mode, recipientsFailures: 1, personalChallengeContext: proof });
    context.answers = { meditation: "My saved reflection", closing_prayer: "Prayer" };
    context.resumePendingRef.current = { context: "pending foreground draft" };
    const targets = ["partner-a"];
    await context.save({ visibility: "group-a", partnerRecipientIds: targets });
    assert.equal(context.resumePendingRef.current, null, "Completion cancels deferred draft resumption");
    assert.equal(context.resumeGenerationRef.current, 1, "Already queued draft guards become invalid");
    assert.equal(state.rows[0].is_draft, false);
    assert(context.pendingCompletionRef.current?.failed, "Committed record enters explicit recovery state");
    assert.equal(state.routes.length, 0, "Do not navigate before progress");
    assert.notEqual(context.completionReady, true, "Do not complete before progress");
    assert.equal(state.bodyWrites, 1);
    assert.equal(state.removed, 0);
    assert.equal(state.shareNotifications.length, 0);
    assert.equal(state.challengeCompletions.length, 0, "Challenge completion waits for the existing progress gate");
    assert.equal(context.persistDraftBackup(), false, "Committed writer cannot recreate a draft");
    // A retry must ignore changed invocation arguments and preserve committed data.
    targets.push("partner-mutated");
    clearCompletionFields(context);
    await context.save({ visibility: "all", partnerRecipientIds: ["different-partner"] });
    assert.equal(state.bodyWrites, 1, "Retry does not rewrite a completed record");
    assert.equal(state.rows[0].meditation, "My saved reflection");
    assert.equal(state.recipients.length, 2);
    assert.equal(state.recipients[1].recipients.join(","), "partner-a", "Original target snapshot survives retry");
    assert.deepEqual(state.shareNotifications, [{ qtRecordId: "draft-1", visibility: "group-a", partnerRecipientIds: ["partner-a"] }],
      "Retry notifies only the originally confirmed targets once");
    assert.equal(state.progress.length, 1);
    assert.equal(state.challengeCaptures.length, 1, "Retry reuses the context captured before the saved body");
    assert.equal(state.challengeCompletions.length, 1);
    assert.equal(state.challengeCompletions[0].proof, state.challengeCaptures[0].proof);
    assert.deepEqual(state.dailyHeartProofs, [{ userId: "user-1", completionDate: "2026-09-06", recordId: "draft-1" }], "Sharing retries do not duplicate the optional heart");
    assert.equal(context.completionShareRecordRef.current.meditation, "My saved reflection", "Share preview retains the committed body on retry");
    assert.equal(context.completionReady, true, "Existing in-page completion screen is ready");
    context.returnHomeAfterCompletion();
    assert.equal(state.homeReturns.length, 1, "Confirmed completion carries its record back to Home");
    assert.equal(state.homeReturns[0].qtRecordId, "draft-1");
    assert.equal(state.routes.at(-1), "/");
    context.returnHomeAfterCompletion();
    assert.equal(state.homeReturns.length, 1, "The same completion handoff is consumed once");
  }
  {
    const completion = { completionDate: "2026-12-05", utcOffsetMinutes: -60 };
    const { context, state } = createContext({
      today: completion.completionDate,
      recipientsFailures: 1,
      progressFailures: 1,
      adventCompletion: completion,
      adventRequest: new Promise(() => {}),
    });
    await context.save({ visibility: "private", partnerRecipientIds: [] });
    assert.equal(state.adventCompletions.length, 0, "No Advent credit before sharing is committed");
    await context.save();
    assert.equal(state.adventCompletions.length, 0, "No Advent credit after failed progress");
    let timeout;
    try {
      const completedBeforeAdvent = await Promise.race([
        context.save().then(() => true),
        new Promise(resolve => { timeout = setTimeout(() => resolve(false), 1500); }),
      ]);
      assert.equal(completedBeforeAdvent, true, "Advent recording never delays QT completion");
    } finally { clearTimeout(timeout); }
    assert.equal(context.completionReady, true);
    assert.equal(state.adventCaptures.length, 1);
    assert.deepEqual(state.adventCompletions, [{ userId: "user-1", date: completion.completionDate, recordId: "draft-1", utcOffsetMinutes: -60 }]);
  }
  {
    const { context, state } = createContext({ progressFailures: 1 });
    await context.save({ visibility: "private", partnerRecipientIds: [] });
    assert.equal(state.recipients.length, 1);
    assert.equal(state.routes.length, 0);
    await context.save();
    assert.equal(state.recipients.length, 1, "Successful recipient stage is not repeated");
    assert.equal(state.progress.length, 2, "Only failed progress gate retries");
    assert.equal(state.bodyWrites, 1);
    assert.equal(context.completionReady, true, "Existing in-page completion screen is ready");
  }
  {
    const { context, state } = createContext({ rows: [], progressFailures: 1 });
    await context.save({ visibility: "group-a", partnerRecipientIds: ["partner-a"] });
    assert.equal(context.pendingCompletionRef.current?.existingRecord, false);
    assert.equal(state.shareNotifications.length, 0);
    const originalUser = context.getQtDraftSessionUser;
    context.getQtDraftSessionUser = async () => ({ id: "another-user" });
    await context.save();
    assert.equal(state.progress.length, 1, "The new account cannot resume another writer's pending completion");
    assert.equal(state.shareNotifications.length, 0);
    assert.equal(state.removed, 0);
    context.getQtDraftSessionUser = originalUser;
    await context.save({ visibility: "private", partnerRecipientIds: [] });
    assert.equal(state.progress.length, 2);
    assert.equal(state.bodyWrites, 1);
    assert.equal(state.recipients.length, 1);
    assert.equal(state.challengeCompletions.length, 1);
    assert.deepEqual(state.shareNotifications, [{ qtRecordId: "inserted-1", visibility: "group-a", partnerRecipientIds: ["partner-a"] }]);
    assert.equal(context.completionReady, true);
  }
  {
    const { context, state } = createContext({ date: "2026-09-05", recipientsFailures: 1, useRealDateProgress: true });
    assert.equal(context.persistDraftBackup(), false, "No past-date draft mechanism is added");
    await context.save({ visibility: "private", partnerRecipientIds: [] });
    await context.save();
    assert.equal(state.bodyWrites, 1);
    assert.equal(state.rows[0].date, "2026-09-05", "The saved record uses the selected catch-up date");
    assert.equal(state.progress.length, 0, "A past date does not write today's progress");
    assert.equal(state.adventCompletions.length, 0, "A past date does not unlock Advent gifts");
    assert.equal(state.dailyHeartProofs.length, 0, "Catch-up reflections do not earn a new daily heart");
    assert.equal(context.completionReady, true, "Same saved past-date record can finish failed sharing");
    assert.equal(state.savedSnapshots.length, 0);
  }
  {
    const completed = { id: "past-existing", user_id: "user-1", date: "2026-09-05", is_draft: false, meditation: "Already completed yesterday" };
    const { context, state } = createContext({ date: completed.date, rows: [{ ...completed }] });
    await context.save({ visibility: "private" });
    assert.equal(state.bodyWrites, 0, "A past entry completed elsewhere after the picker loaded is not overwritten");
    assert.deepEqual(state.rows, [completed]);
    assert.equal(state.progress.length, 0);
    assert.equal(state.recipients.length, 0);
    assert.equal(state.routes.length, 0);
    assert.ok(state.notices.includes("이미 큐티 기록이 있어요"), "An existing past record gets a date notice");
  }
  for (const mode of ["free", "6step", "sunday"]) {
    const savedEditDate = "2026-07-01";
    const other = { id: "record-other", user_id: "user-1", is_draft: false, date: "2026-09-06", meditation: "Today's completed reflection" };
    const { context, state } = createContext({
      edit: true, mode, savedEditDate, date: other.date,
      rows: [{ id: "record-edit", user_id: "user-1", is_draft: false, date: savedEditDate, meditation: "Previous text" }, { ...other }],
    });
    context.answers = { meditation: "My saved reflection" };
    await context.save();
    assert.equal(state.bodyWrites, 1);
    const update = state.queries.find(query => query.operation === "update");
    assert.equal(update.table, "qt_records");
    assert.deepEqual(update.filters, { id: "record-edit", user_id: "user-1", is_draft: false });
    assert.equal(Object.hasOwn(update.payload, "date"), false, "An edit never sends a replacement date");
    assert.equal(Object.hasOwn(update.payload, "user_id"), false, "An edit never sends a replacement owner");
    assert.equal(state.rows[0].date, savedEditDate, "The persisted old date survives editing");
    assert.equal(state.rows[0].meditation, "My saved reflection");
    assert.deepEqual(state.rows[1], other, "Editing leaves the other day's record intact");
    assert.equal(state.progress.length, 0, "Editing does not award completion again");
    assert.equal(state.adventCaptures.length, 0, "Editing does not capture Advent eligibility");
    assert.equal(state.dailyHeartProofs.length, 0, "Editing does not start a daily heart award");
    assert.equal(state.recipients.length, 0, "Editing does not repeat sharing");
    assert.equal(state.routes.at(-1), "/qt/record?id=record-edit");
  }
  {
    const { context, state } = createContext({ edit: true, savedEditDate: null });
    await context.save();
    assert.equal(state.queries.length, 0, "An edit needs the saved record before it can write");
    assert.deepEqual(state.notices, ["qt_record_error_load"]);
    assert.equal(state.routes.length, 0);
  }
  for (const { editError, isDateConflict } of [
    {
      editError: { code: "23505", message: 'duplicate key value violates unique constraint "uq_qt_records_one_completed_per_user_date"' },
      isDateConflict: true,
    },
    {
      editError: { code: "23505", message: "duplicate key", details: "Key (user_id, date)=(user-1, 2026-09-06) already exists." },
      isDateConflict: true,
    },
    {
      editError: { code: "23505", message: 'duplicate key value violates unique constraint "other_unique_index"', details: "Key (id)=(record-edit) already exists." },
      isDateConflict: false,
    },
    {
      editError: { code: "57014", message: "canceling statement due to statement timeout" },
      isDateConflict: false,
    },
  ]) {
    const row = { id: "record-edit", user_id: "user-1", is_draft: false, date: "2026-09-06", meditation: "Saved text" };
    const { context, state } = createContext({ edit: true, editError, rows: [{ ...row }] });
    await context.save();
    assert.deepEqual(state.notices, [isDateConflict ? "묵상 수정 날짜 충돌" : "저장에 실패했어요. 다시 시도해주세요."]);
    const failure = state.observations.find(item => item.event === "save_error");
    assert.equal(failure.details.phase, "edit_record");
    assert.equal(failure.details.reason, isDateConflict ? "duplicate_completed" : undefined);
    assert.equal(context.completionRetryRef.current, !isDateConflict);
    assert.equal(Boolean(context.retryToastObservationRef.current), !isDateConflict);
    assert.equal(context.freeText, "My saved reflection", "The editor keeps the unsaved text");
    assert.deepEqual(context.decisions, ["My decision"]);
    assert.deepEqual(state.rows, [row], "A rejected edit leaves the saved entry intact");
    assert.equal(state.routes.length, 0, "The editor stays open");
  }
  {
    const { context, state } = createContext();
    await Promise.all([context.save(), context.save()]);
    assert.equal(state.bodyWrites, 1, "Double clicks are serialized by the immediate completion lock");
  }
  assert(source.indexOf("if (pendingCompletion) {\n    return (") < source.indexOf("// ─── 자유형식 작성 화면"), "Committed recovery renders before editable forms");
  console.log("PASS writer protection: guided minimum content + localized feedback, private/shared completion guards, retained drafts + timers, committed retries + edit/free exemptions, fixed entry dates, chapter backup, recipient/progress retries, Advent gate, past date + duplicate, edit dates + notices, double click, foreground completion + stale submissions");
}

run().catch(error => { console.error(error); process.exitCode = 1; });
