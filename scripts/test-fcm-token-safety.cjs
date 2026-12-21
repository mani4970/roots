// Offline: run the actual dispatcher and Supabase query builder against in-memory fixtures.
// Run from the project root with: node scripts/test-fcm-token-safety.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const { createClient } = require("@supabase/supabase-js");

const source = fs.readFileSync(path.join(__dirname, "../lib/notifications/serverPush.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const tag = "roots-push:00000000-0000-4000-8000-000000000001";
const row = {
  id: "phone", user_id: "reader", platform: "android", token_provider: "fcm",
  token: "fake-address", enabled: true, device_id: tag, updated_at: "2026-12-20T12:00:00.123456+00:00",
};
const notice = {
  id: "n1", recipient_id: row.user_id, push_status: "pending", type: "reflection_shared",
  scope: "partner", title: "title", body: "body", deep_link: "/home",
};
const detail = { "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", errorCode: "UNREGISTERED" };
const gone = { code: 404, status: "NOT_FOUND", message: "NotRegistered" };
const structured = { ...gone, message: "Requested entity was not found.", details: [detail] };
const json = (value) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });

function fixture(status, error, options = {}) {
  const tokens = [{ ...row, ...options.before }, ...(options.others || [])];
  const notification = { ...notice };
  const sends = [];
  const updates = [];
  const db = createClient("https://offline.invalid", "fake-key", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith("/rpc/roots_push_target_current")) {
        const check = JSON.parse(init.body);
        return json(!options.switched && tokens.some(t => t.enabled && t.id === check.p_id &&
          t.user_id === check.p_recipient && t.token === check.p_token && t.token_provider === check.p_provider));
      }
      const isToken = pathname === "/rest/v1/notification_push_tokens";
      assert.ok(isToken || pathname === "/rest/v1/notifications");
      const records = isToken ? tokens : [notification];
      if (init.method === "GET") {
        const fields = searchParams.get("select").split(",");
        return json(records.map(r => Object.fromEntries(fields.map(key => [key, r[key]]))));
      }
      assert.equal(init.method, "PATCH");
      if (isToken) updates.push(Object.fromEntries(searchParams));
      for (const record of records) {
        const matches = [...searchParams].every(([key, filter]) =>
          filter === (record[key] === null ? "is.null" : "eq." + record[key]));
        if (matches) Object.assign(record, JSON.parse(init.body));
      }
      return new Response(null, { status: 204 });
    } },
  });

  const sandbox = {
    exports: {}, AbortSignal,
    require(name) {
      assert.ok(["node:http2", "node:crypto"].includes(name));
      return {}; // No socket or signing functions in this context.
    },
    async fetch(_url, init) {
      const { message } = JSON.parse(init.body);
      sends.push(message.token);
      if (message.token !== row.token) return json({ name: "ok" });
      // Re-register after ownership verification but before the provider responds.
      Object.assign(tokens[0], options.during);
      return new Response(typeof error === "string" ? error : JSON.stringify({ error }), { status });
    },
  };
  vm.runInNewContext(js, sandbox, { filename: "serverPush.js" });
  Object.assign(sandbox, {
    getFcmConfig: () => ({ projectId: "offline" }),
    getApnsConfig: () => ({}),
    getFcmAccessToken: async () => "fake-access",
    sendApnsPush: async token => { sends.push(token); return { ok: true, provider: "apns" }; },
  });
  return {
    tokens, notification, sends, updates,
    direct: () => sandbox.exports.dispatchNotificationsByIds(db, [notice.id]),
    queued: () => sandbox.exports.sendQueuedNotificationPush(db, row, { ...notice, collapseKey: "queue" }),
  };
}

async function main() {
  const cases = [
    [404, gone, true],
    [404, "NotRegistered", true],
    [404, structured, true],
    [404, { status: "UNREGISTERED" }, true],
    [404, { status: "NOT_FOUND" }, false],
    [404, "not an UNREGISTERED device", false],
    [404, { ...gone, code: 400 }, false],
    [404, { ...gone, status: "INVALID_ARGUMENT" }, false],
    [404, { ...gone, details: [{ ...detail, errorCode: "INVALID_ARGUMENT" }] }, false],
    [404, { ...gone, details: [{ ...detail, "@type": "google.rpc.BadRequest" }] }, false],
    [404, { ...gone, details: [detail, { ...detail, errorCode: "INTERNAL" }] }, false],
    [404, { ...gone, details: [null] }, false],
    [400, { status: "INVALID_ARGUMENT" }, false],
    [400, { message: "The registration token is not valid" }, false],
    [401, "UNREGISTERED", false],
    [403, "UNREGISTERED", false],
    [429, "NotRegistered", false],
    [503, structured, false],
    [200, "ok", false],
  ];
  for (const [status, error, disable] of cases) {
    const f = fixture(status, error);
    await f.direct();
    const label = status + " " + JSON.stringify(error);
    assert.deepEqual(f.sends, [row.token], label);
    assert.equal(f.tokens[0].enabled, !disable, label);
    assert.equal(f.updates.length, Number(disable), label);
    assert.equal(f.notification.push_status, status === 200 ? "sent" : "failed", label);
  }

  const mixed = fixture(404, gone, { others: [
    { ...row, id: "other", token: "valid-android" },
    { ...row, id: "ios", token: "valid-ios", platform: "ios", token_provider: "apns" },
  ] });
  const summary = await mixed.direct();
  assert.equal(summary.sent, 1);
  assert.equal(mixed.notification.push_status, "sent");
  assert.deepEqual(mixed.sends, [row.token, "valid-android", "valid-ios"]);
  assert.deepEqual(mixed.tokens.map(t => t.enabled), [false, true, true]);
  assert.deepEqual(mixed.updates, [{
    id: "eq.phone", user_id: "eq.reader", platform: "eq.android", token_provider: "eq.fcm",
    enabled: "eq.true", device_id: "eq." + tag, updated_at: "eq." + row.updated_at,
  }]);

  for (const during of [
    { updated_at: row.updated_at.replace("456", "457") },
    { device_id: tag.slice(0, -1) + "2" }, { user_id: "other-account" }, { token_provider: "apns" },
  ]) {
    const f = fixture(404, structured, { during });
    await f.direct();
    assert.deepEqual(f.tokens[0], { ...row, ...during });
    assert.equal(f.updates.length, 1); // No unguarded retry after a zero-row match.
  }
  const legacy = fixture(404, gone, { before: { device_id: null } });
  await legacy.direct();
  assert.equal(legacy.updates[0].device_id, "is.null");
  assert.equal(legacy.tokens[0].enabled, false);
  const renewed = fixture(404, gone, { before: { device_id: null }, during: { device_id: tag } });
  await renewed.direct();
  assert.ok(renewed.tokens[0].enabled);
  for (const before of [{ updated_at: null }, { device_id: "unknown-id" }]) {
    const f = fixture(404, gone, { before });
    await f.direct();
    assert.equal(f.updates.length, 0);
    assert.ok(f.tokens[0].enabled);
  }
  const switched = fixture(404, gone, { switched: true });
  assert.equal((await switched.direct()).skipped, 1);
  assert.deepEqual(switched.sends, []);
  assert.equal(switched.updates.length, 0);

  // The separate queue keeps its existing classifier and owns its own writes.
  for (const [status, error, disable] of [
    [404, gone, false], [404, structured, false], [404, "UNREGISTERED", true],
    [400, { status: "INVALID_ARGUMENT" }, true],
  ]) {
    const f = fixture(status, error);
    assert.equal((await f.queued()).shouldDisableToken, disable);
    assert.equal(f.updates.length, 0);
  }
  console.log("PASS: FCM responses, mixed devices, registration races, account switch and queue isolation (offline)");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
