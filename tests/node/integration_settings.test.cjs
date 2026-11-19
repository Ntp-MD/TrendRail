// Sanitized integration settings data layer: fixtures + a scripted PostgREST client only.
// Never touches Supabase or the network. The harness deliberately returns stored rows
// with ciphertext intact so the module's projection is what gets tested.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

/** Transpile a local TS module (and its local imports) so fixtures need no ts-node hook. */
function loadTs(filename, mocks) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      return loadTs(path.resolve(__dirname, "..", "..", "apps/web", `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const crypto = loadTs(
  path.resolve(__dirname, "..", "..", "apps/web/lib/integrations/crypto.ts"),
  {},
);

const WEB = path.resolve(__dirname, "..", "..", "apps/web");

/** Scripted DB: per-query filters/selects/writes, scoped like PostgREST would be. */
function harness() {
  const state = {
    settings: [],
    requests: [],
    queries: [],
    nextId: 1,
  };
  function rowsFor(table) {
    return table === "integration_settings" ? state.settings : state.requests;
  }
  const supabaseAdmin = () => ({
    from(table) {
      const query = { table, filters: [], selects: [], write: null, single: false };
      state.queries.push(query);
      function finalize() {
        if (query.write) {
          const { kind, row } = query.write;
          if (kind === "insert") {
            const id = `req-${state.nextId++}`;
            state.requests.push({ id, ...row });
            return Promise.resolve({ data: query.single ? { id } : null, error: null });
          }
          const target = rowsFor(table).find(
            (existing) =>
              existing.workspace_id === row.workspace_id && existing.source_id === row.source_id,
          );
          if (target) Object.assign(target, row);
          else rowsFor(table).push({ ...row });
          return Promise.resolve({ data: null, error: null });
        }
        const rows = rowsFor(table).filter((row) =>
          query.filters.every((filter) => row[filter.column] === filter.value),
        );
        return Promise.resolve({
          data: query.single ? (rows[0] ?? null) : rows,
          error: null,
        });
      }
      const builder = {
        select(columns) {
          query.selects.push(columns);
          return builder;
        },
        eq(column, value) {
          query.filters.push({ column, value });
          return builder;
        },
        insert(row) {
          query.write = { kind: "insert", row };
          return builder;
        },
        upsert(row, options) {
          query.write = { kind: "upsert", row, options };
          return builder;
        },
        maybeSingle() {
          query.single = true;
          return finalize();
        },
        single() {
          query.single = true;
          return finalize();
        },
        then(resolve, reject) {
          return finalize().then(resolve, reject);
        },
      };
      return builder;
    },
  });
  const settings = loadTs(path.resolve(WEB, "lib/integrations/settings.ts"), {
    "@/lib/supabase/server": { supabaseAdmin },
  });
  return { settings, state };
}

test("getIntegrationSettings projects only sourceId, enabled and keyHint", async () => {
  const { settings, state } = harness();
  state.settings.push({
    workspace_id: "ws-1",
    source_id: "S01",
    enabled: true,
    key_hint: "1234",
    key_ciphertext: "v1:iv:tag:sk-abcdef1234",
    updated_at: "2026-11-19T00:00:00Z",
  });
  state.settings.push({
    workspace_id: "ws-1",
    source_id: "youtube",
    enabled: false,
    key_hint: null,
    key_ciphertext: null,
    updated_at: null,
  });

  const rows = await settings.getIntegrationSettings("ws-1");

  assert.deepEqual(rows, [
    { sourceId: "S01", enabled: true, keyHint: "1234" },
    { sourceId: "youtube", enabled: false, keyHint: null },
  ]);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ["enabled", "keyHint", "sourceId"]);
    assert.ok(!("key_ciphertext" in row), "ciphertext leaked into the projection");
    assert.ok(!JSON.stringify(row).includes("sk-abcdef1234"), "plaintext leaked into the projection");
  }
  const read = state.queries.find((q) => q.table === "integration_settings");
  assert.deepEqual(read.filters, [{ column: "workspace_id", value: "ws-1" }]);
  assert.ok(read.selects[0].includes("key_hint"));
  assert.ok(!read.selects[0].includes("key_ciphertext"), "the read requested ciphertext");
});

test("getSetupRequest applies workspace, user and id filters together", async () => {
  const { settings, state } = harness();
  state.requests.push({
    id: "req-1",
    workspace_id: "ws-1",
    user_id: "user-1",
    source_id: "tiktok",
    action: "open_browser",
    status: "done",
    result_message: "session ready",
  });

  const hit = await settings.getSetupRequest("ws-1", "user-1", "req-1");
  assert.deepEqual(hit, { id: "req-1", status: "done", resultMessage: "session ready" });
  assert.deepEqual(state.queries.at(-1).filters, [
    { column: "workspace_id", value: "ws-1" },
    { column: "user_id", value: "user-1" },
    { column: "id", value: "req-1" },
  ]);

  assert.equal(await settings.getSetupRequest("ws-2", "user-1", "req-1"), null, "wrong workspace");
  assert.equal(await settings.getSetupRequest("ws-1", "user-2", "req-1"), null, "wrong user");
  assert.equal(await settings.getSetupRequest("ws-1", "user-1", "req-2"), null, "wrong id");
});

test("createSetupRequest inserts a browser-login request scoped to workspace, user and source", async () => {
  const { settings, state } = harness();
  const id = await settings.createSetupRequest({
    workspaceId: "ws-1",
    userId: "user-1",
    sourceId: "tiktok",
  });

  assert.equal(typeof id, "string");
  assert.ok(id.length > 0);
  const write = state.queries.find((q) => q.write?.kind === "insert");
  assert.ok(write, "expected an insert");
  assert.equal(write.table, "integration_setup_requests");
  assert.deepEqual(write.write.row, {
    workspace_id: "ws-1",
    user_id: "user-1",
    source_id: "tiktok",
    action: "open_browser",
  });
  assert.deepEqual(state.requests[0], { id, ...write.write.row });
});

test("saveCredential stores an encrypted payload and a display hint", async () => {
  const original = process.env.INTEGRATION_KEY_SECRET;
  process.env.INTEGRATION_KEY_SECRET = "unit-integration-secret";
  try {
    const { settings, state } = harness();
    await settings.saveCredential({ workspaceId: "ws-1", sourceId: "S01", key: "abcd1234" });

    const write = state.queries.find((q) => q.write?.kind === "upsert");
    assert.ok(write, "expected an upsert");
    assert.equal(write.table, "integration_settings");
    assert.equal(write.write.options.onConflict, "workspace_id,source_id");
    const row = write.write.row;
    assert.equal(row.workspace_id, "ws-1");
    assert.equal(row.source_id, "S01");
    assert.equal(row.key_hint, "1234");
    assert.match(row.key_ciphertext, /^v1:[^:]+:[^:]+:[^:]+$/);
    assert.ok(!row.key_ciphertext.includes("abcd1234"), "plaintext was stored");
    assert.equal(crypto.decryptSecret(row.key_ciphertext, "unit-integration-secret"), "abcd1234");
    assert.ok(!("key" in row) && !("payload" in row), "only ciphertext and a hint are stored");
  } finally {
    if (original === undefined) delete process.env.INTEGRATION_KEY_SECRET;
    else process.env.INTEGRATION_KEY_SECRET = original;
  }
});

test("setSourceEnabled upserts the flag by workspace and source without dropping the hint", async () => {
  const { settings, state } = harness();
  state.settings.push({
    workspace_id: "ws-1",
    source_id: "youtube",
    enabled: true,
    key_hint: "1234",
    key_ciphertext: "v1:iv:tag:data",
    updated_at: null,
  });

  await settings.setSourceEnabled({ workspaceId: "ws-1", sourceId: "youtube", enabled: false });

  const write = state.queries.find((q) => q.write?.kind === "upsert");
  assert.ok(write, "expected an upsert");
  assert.equal(write.table, "integration_settings");
  assert.equal(write.write.options.onConflict, "workspace_id,source_id");
  assert.equal(write.write.row.workspace_id, "ws-1");
  assert.equal(write.write.row.source_id, "youtube");
  assert.equal(write.write.row.enabled, false);
  assert.equal(state.settings[0].enabled, false);
  assert.equal(state.settings[0].key_hint, "1234", "toggling wiped the credential hint");
});
