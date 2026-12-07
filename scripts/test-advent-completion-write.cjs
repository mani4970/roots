/* Real writer/photo functions plus the shared offline Advent fixture; no service calls. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, USER, RECORD, environment, server, row, calls, deferred, plain, ts } = require('./test-advent-calendar-recovery.cjs');
const originalWriterHarness = fs.readFileSync(path.join(__dirname, 'test-qt-writer-protection.cjs'), 'utf8')
  .replace(/\nrun\(\)\.catch[\s\S]*$/, '\nmodule.exports = { createContext };');
const writerModule = { exports: {} };
new Function('require', '__dirname', 'module', originalWriterHarness)(require, __dirname, writerModule);
const makeOriginalWriter = writerModule.exports.createContext;
const photoSource = fs.readFileSync(path.join(ROOT, 'app/qt/photo/page.tsx'), 'utf8');
const photoAst = ts.createSourceFile('photo.tsx', photoSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function extractPhotoFunction(name) {
  let found;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node; ts.forEachChild(node, visit); }
  visit(photoAst); assert.ok(found, `Missing actual photo function ${name}`);
  return ts.transpileModule(found.getText(photoAst), { compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 } }).outputText;
}
function writer(environment, advent, mode, options = {}) {
  const { context, state } = makeOriginalWriter({ today: '2026-12-07', mode,
    rows: [{ id: RECORD, user_id: USER, is_draft: true, completed_at: null, meditation: 'draft text' }], ...options });
  const transport = server(environment, { rows: state.rows });
  const trace = { order: [], begins: [], hooks: [], pending: [] };
  context.getQtDraftSessionUser = async () => ({ id: USER });
  context.beginAdventCompletionWrite = (userId, date) => {
    const captured = advent.beginAdventCompletionWrite(userId, date);
    state.adventCaptures.push({ userId, completionDate: date, proof: captured });
    trace.order.push('intent'); trace.begins.push(captured); return captured;
  };
  context.recordAdventCompletion = (_client, userId, date, recordId, offset) => {
    trace.order.push('advent'); trace.hooks.push({ userId, date, recordId, offset });
    const pending = advent.recordAdventCompletion(transport.client, userId, date, recordId, offset);
    trace.pending.push(pending); return pending;
  };
  const originalClient = context.createClient;
  context.createClient = () => {
    const client = originalClient(); const originalFrom = client.from;
    client.from = table => {
      const query = originalFrom(table); let bodyWrite = false;
      for (const method of ['insert', 'update']) {
        const original = query[method];
        query[method] = function(payload) {
          if (table === 'qt_records' && payload.is_draft === false && !context.isEditMode) {
            bodyWrite = true; trace.order.push('body');
            if (context.selectedDate === '2026-12-07') assert.ok(environment.storage.size > 0, 'Write intent must exist before a completed body mutation');
          }
          return original.call(this, payload);
        };
      }
      const then = query.then;
      query.then = function(resolve, reject) {
        if (options.bodyFailure && bodyWrite) return Promise.resolve({ data: null, error: { code: 'network', message: 'Injected body failure' } }).then(resolve, reject);
        return then.call(this, result => {
          if (bodyWrite && !result.error) for (const saved of state.rows) if (saved.is_draft === false && !saved.completed_at)
            saved.completed_at = new Date(environment.clock.now).toISOString();
          return resolve(result);
        }, reject);
      };
      return query;
    };
    return client;
  };
  return { context, state, trace, transport };
}
function photo(environment, advent, options = {}) {
  const trace = { order: [], begins: [], progress: [], hooks: [], pending: [], notices: [], body: [], diagnostics: [] };
  const transport = server(environment, { rows: [] }), bodyReached = deferred(), stopped = deferred();
  const context = vm.createContext({
    console: { warn() {}, error() {} }, entryDate: '2026-12-07', targetDate: options.date ?? '2026-12-07', isEditMode: options.edit === true,
    preparingPhoto: false, saving: false, preparedPhoto: { blob: { size: 2 }, extension: 'webp', contentType: 'image/webp', sourceMimeType: 'image/webp', width: 10, height: 10, wasTransformed: false },
    photoSource: 'library', photoAttemptIdRef: { current: RECORD }, saveLockRef: { current: false }, observationRef: { current: null }, observationRetryRef: { current: false }, retryNoticeObservationRef: { current: null },
    bibleRef: 'John 1:1', selectedTranslation: 92, caption: 'Saved photo meditation', lang: 'ko', isCatchup: false,
    observePhotoSaveRequested: () => ({}), observe() {}, observationError: () => ({}), getPhotoObservation: () => null,
    recordQTPhotoDiagnostic: value => trace.diagnostics.push(value), flushQTPhotoDiagnostics: async () => {}, createQTPhotoAttemptId: () => RECORD,
    setSaving(value) { context.saving = value; }, setShowShareModal() {}, showNotice: value => trace.notices.push(value), pc: value => value,
    createClient: () => transport.client, getQTPhotoAuthenticatedUser: async () => ({ id: USER }),
    findCompletedQTRecordForDate: async () => options.existingRecord ?? null,
    uploadQTPhotoDurably: async () => {},
    capturePersonalChallengeCompletion: () => null, beginDailyReflectionHeartWrite: () => null,
    recordDailyReflectionHeart() {}, captureDailyReflectionHeart: () => null,
    beginAdventCompletionWrite(userId, date) { const captured = advent.beginAdventCompletionWrite(userId, date); trace.order.push('intent'); trace.begins.push(captured); return captured; },
    getLocalDateString: () => environment.localDate(),
    recordBibleReflectionProgress: async (_client, userId, date) => { trace.order.push('progress'); trace.progress.push({ userId, date }); if (options.progressFailure) throw Error('Injected photo progress failure'); return { updated: options.updated ?? true }; },
    storageSet: (key, value) => environment.storage.set(key, value),
    recordCompanionChallengeReflectionCompletedBestEffort: async () => {}, recordPersonalChallengeReflectionCompletedBestEffort: async () => {},
    recordAdventCompletion(_client, userId, date, recordId, offset) {
      trace.order.push('advent'); trace.hooks.push({ userId, date, recordId, offset });
      const pending = advent.recordAdventCompletion(transport.client, userId, date, recordId, offset); trace.pending.push(pending); return pending;
    },
    withPhotoStageTimeout: value => value, markBibleReflectionCompletedForNotifications: async () => {}, requestDuplicatePhotoExit() {},
    insertQTPhotoRecordDurably(_client, payload) {
      trace.order.push('body'); trace.body.push(plain(payload));
      if (context.targetDate === '2026-12-07') assert.ok(environment.storage.size > 0, 'Photo intent must precede the completed record write');
      if (!options.noBodyRecord) transport.rows.push({ ...plain(payload), completed_at: options.completedAt ?? '2026-12-07T12:00:00.000Z' });
      bodyReached.resolve();
      // The completed body is now durable, but its response/app continuation is interrupted.
      return stopped.promise;
    },
  });
  for (const name of ['recordAdventPhotoCompletion', 'recordTodayPhotoProgress', 'savePhotoReflection'])
    vm.runInContext(extractPhotoFunction(name), context, { filename: `actual-photo-${name}.js` });
  return { context, trace, transport, bodyReached };
}
async function run() {
  const results = []; const test = async (name, action) => { await action(); results.push(name); };
  await test('free, six-step and Sunday writes persist intent before body and recover after an interrupted progress gate', async () => {
    for (const mode of ['free', '6step', 'sunday']) {
      const e = environment(), a = e.loadFresh(), w = writer(e, a, mode, { progressFailures: 1 });
      await w.context.save({ visibility: 'private', partnerRecipientIds: [] });
      assert.deepEqual(w.trace.order, ['intent', 'body']); assert.equal(w.state.bodyWrites, 1); assert.equal(w.state.rows[0].is_draft, false); assert.equal(w.state.progress.length, 1); assert.equal(w.context.pendingCompletionRef.current.failed, true); assert.equal(w.trace.hooks.length, 0); assert.notEqual(w.context.completionReady, true);
      // Model the database's existing completion timestamp trigger, not a client-derived date.
      w.state.rows[0].completed_at = '2026-12-07T12:00:00.000Z'; e.setDate('2026-12-08T09:00:00Z');
      const calendar = await e.loadFresh().loadAdventCalendar(w.transport.client, USER); assert.equal(calendar.studiedDays.has(7), true); assert.equal(w.state.bodyWrites, 1); assert.equal(w.state.progress.length, 1);
    }
  });
  await test('text progress retry retains saved body, original capture and direct-hook ordering', async () => {
    for (const mode of ['free', '6step', 'sunday']) {
      const e = environment(), a = e.loadFresh(), w = writer(e, a, mode, { progressFailures: 1 });
      await w.context.save({ visibility: 'private', partnerRecipientIds: [] }); e.setDate('2026-12-08T09:00:00Z', 0); await w.context.save(); await Promise.all(w.trace.pending);
      assert.equal(w.state.bodyWrites, 1); assert.equal(w.trace.begins.length, 1); assert.equal(w.state.progress.length, 2); assert.equal(w.context.completionReady, true);
      assert.deepEqual(w.trace.hooks, [{ userId: USER, date: '2026-12-07', recordId: RECORD, offset: -60 }]); assert.equal(calls(w.transport, 'record_advent_completion').length, 1);
    }
  });
  await test('failed text body save never grants an Advent completion', async () => {
    for (const mode of ['free', '6step', 'sunday']) { const e = environment(), a = e.loadFresh(), w = writer(e, a, mode, { bodyFailure: true }); await w.context.save({ visibility: 'private', partnerRecipientIds: [] }); assert.equal(w.state.rows[0].is_draft, true); assert.equal(w.trace.hooks.length, 0); e.setDate('2026-12-08T09:00:00Z'); const calendar = await e.loadFresh().loadAdventCalendar(w.transport.client, USER); assert.equal(calendar.studiedDays.has(7), false); assert.equal(calls(w.transport, 'record_advent_completion').length, 0); }
  });
  await test('past-date text saves and completed-record edits do not create a fresh eligible intent', async () => {
    for (const mode of ['free', '6step', 'sunday']) {
      const e = environment(), a = e.loadFresh(), w = writer(e, a, mode, { date: '2026-12-06' }); await w.context.save({ visibility: 'private', partnerRecipientIds: [] }); assert.deepEqual(w.trace.begins, [null]); assert.equal(e.storage.size, 0); assert.equal(w.trace.hooks.length, 0);
      const other = environment(), b = other.loadFresh(), edit = writer(other, b, mode, { edit: true, rows: [{ id: 'record-edit', user_id: USER, date: '2026-12-07', is_draft: false, meditation: 'Existing reflection' }] }); await edit.context.save(); assert.equal(edit.trace.begins.length, 0); assert.equal(other.storage.size, 0); assert.equal(edit.trace.hooks.length, 0);
    }
  });
  await test('sharing failure still stops the original completion gate and reuses the saved body on retry', async () => {
    for (const mode of ['free', '6step', 'sunday']) { const e = environment(), a = e.loadFresh(), w = writer(e, a, mode, { recipientsFailures: 1 }); await w.context.save({ visibility: 'private', partnerRecipientIds: ['partner-a'] }); assert.equal(w.state.progress.length, 0); assert.equal(w.trace.hooks.length, 0); assert.notEqual(w.context.completionReady, true); await w.context.save(); await Promise.all(w.trace.pending); assert.equal(w.state.bodyWrites, 1); assert.equal(w.state.progress.length, 1); assert.equal(w.trace.hooks.length, 1); }
  });
  await test('concurrent text completion clicks still create only one body and intent', async () => {
    const e = environment(), a = e.loadFresh(), w = writer(e, a, 'free'); await Promise.all([w.context.save(), w.context.save()]); await Promise.all(w.trace.pending); assert.equal(w.state.bodyWrites, 1); assert.equal(w.trace.begins.length, 1); assert.equal(w.trace.hooks.length, 1);
  });
  await test('actual photo save persists intent before durable body write and recovers after app interruption', async () => {
    const e = environment(), a = e.loadFresh(), p = photo(e, a); void p.context.savePhotoReflection(); await p.bodyReached.promise;
    assert.deepEqual(p.trace.order, ['intent', 'body']); assert.equal(p.trace.body.length, 1); assert.equal(p.trace.body[0].is_draft, false); assert.equal(p.trace.hooks.length, 0);
    e.setDate('2026-12-08T09:00:00Z'); const calendar = await e.loadFresh().loadAdventCalendar(p.transport.client, USER); assert.equal(calendar.studiedDays.has(7), true); assert.equal(p.trace.progress.length, 0);
  });
  await test('failed or after-midnight photo body cannot qualify for the captured previous day', async () => {
    for (const options of [{ noBodyRecord: true }, { completedAt: '2026-12-07T23:00:00.000Z' }]) { const e = environment(), a = e.loadFresh(), p = photo(e, a, options); void p.context.savePhotoReflection(); await p.bodyReached.promise; e.setDate('2026-12-08T09:00:00Z'); const calendar = await e.loadFresh().loadAdventCalendar(p.transport.client, USER); assert.equal(calendar.studiedDays.has(7), false); assert.equal(calls(p.transport, 'record_advent_completion').length, 0); }
  });
  await test('photo progress failure preserves the intent but not a direct completion or altered core progress gate', async () => {
    const e = environment(), a = e.loadFresh(), p = photo(e, a, { progressFailure: true }); await assert.rejects(p.context.recordTodayPhotoProgress(p.transport.client, USER, RECORD), /Injected photo progress failure/); assert.equal(p.trace.begins.length, 1); assert.equal(p.trace.hooks.length, 0); assert.equal(p.trace.progress.length, 1); assert.ok(e.storage.size > 0);
  });
  await test('photo progress success and already-recorded progress both pass the original context', async () => {
    for (const updated of [true, false]) { const e = environment(), a = e.loadFresh(), p = photo(e, a, { updated }); const captured = a.beginAdventCompletionWrite(USER, '2026-12-07'); assert.equal(await p.context.recordTodayPhotoProgress(p.transport.client, USER, RECORD, null, captured), updated); await Promise.all(p.trace.pending); assert.deepEqual(p.trace.hooks, [{ userId: USER, date: '2026-12-07', recordId: RECORD, offset: -60 }]); assert.equal(calls(p.transport, 'record_advent_completion').length, 1); }
  });
  await test('photo late follow-up keeps captured day while past-date creation and editing do not create eligibility', async () => {
    const e = environment({ now: '2026-12-07T22:59:55Z' }), a = e.loadFresh(), p = photo(e, a), captured = a.beginAdventCompletionWrite(USER, '2026-12-07'); e.setDate('2026-12-07T23:00:15Z'); p.context.recordAdventPhotoCompletion(p.transport.client, USER, RECORD, captured); await Promise.all(p.trace.pending); assert.equal(p.trace.progress.length, 0); assert.deepEqual(p.trace.hooks, [{ userId: USER, date: '2026-12-07', recordId: RECORD, offset: -60 }]);
    const past = environment(), b = past.loadFresh(), old = photo(past, b, { date: '2026-12-06' }); void old.context.savePhotoReflection(); await old.bodyReached.promise; assert.deepEqual(old.trace.begins, [null]); assert.equal(past.storage.size, 0);
    const edit = photo(past, b, { edit: true }); await edit.context.savePhotoReflection(); assert.equal(edit.trace.begins.length, 0); assert.equal(edit.trace.body.length, 0);
  });
  await test('existing photo record recovery begins the intent without creating another body', async () => {
    const e = environment(), a = e.loadFresh(), p = photo(e, a, { existingRecord: row(), progressFailure: true }); await p.context.savePhotoReflection(); assert.equal(p.trace.body.length, 0); assert.deepEqual(p.trace.order, ['intent', 'progress']); assert.equal(p.trace.hooks.length, 0); assert.ok(e.storage.size > 0);
  });
  console.log(`PASS Advent completion write: ${results.length} real-function integration groups across free, six-step, Sunday and photo; write ordering, shutdown recovery and existing completion gates preserved. No service calls.`);
  return results;
}
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
