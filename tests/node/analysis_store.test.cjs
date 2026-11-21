// Analysis store: workspace scoping, mockup offline path, revision conflict and replay.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function loadTs(filename, mocks = {}) {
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

const STORE = path.resolve(__dirname, "..", "..", "apps/web/lib/data/analysis-store.ts");

function fakeDb(overrides = {}) {
  const calls = { from: [], rpc: [], selects: [], eq: [], inserts: [], updates: [] };
  const revisionResult = overrides.revisionResult ?? { revision: 1, replay: false, conflict: false };
  const selectRows = overrides.selectRows ?? [];
  const chain = {
    select: (columns) => {
      calls.selects.push(columns);
      return chain;
    },
    eq: (column, value) => {
      calls.eq.push([column, value]);
      return chain;
    },
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: selectRows[0] ?? null, error: null }),
    single: async () => ({ data: selectRows[0] ?? null, error: null }),
    then: (resolve) => Promise.resolve({ data: selectRows, error: null }).then(resolve),
    insert: (row) => {
      calls.inserts.push(row);
      return chain;
    },
    update: (row) => {
      calls.updates.push(row);
      return chain;
    },
  };
  const db = {
    from: (table) => {
      calls.from.push(table);
      return chain;
    },
    rpc: async (name, args) => {
      calls.rpc.push([name, args]);
      return { data: [revisionResult], error: null };
    },
  };
  return { db, calls };
}

function loadStore({ variant = "prod", workspaceId = "ws-1", ownerId = "user-1", ...rest } = {}) {
  const { db, calls } = fakeDb(rest);
  const mocks = {
    "@/lib/supabase/server": { supabaseAdmin: () => db },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => workspaceId,
      writeScope: async () => ({ workspaceId, ownerId }),
    },
    "@/lib/variant": {
      appVariant: () => variant,
      assertWritable: () => {
        if (variant !== "prod") throw new Error("read-only");
      },
    },
    "@/lib/mock/previews": {
      MOCK_ANALYSES: [{ id: "mock-a", current_revision: 1, origin: "manual", updated_at: "2026-11-21T00:00:00Z" }],
      MOCK_ANALYSIS_REVISION: {
        id: "mock-a",
        workspace_id: "mock-ws",
        current_revision: 1,
        origin: "manual",
        revision: 1,
        document: { question: "Fixture question", snapshots: [], rows: [], findings: [], keywords: [], gaps: [] },
      },
    },
  };
  return { store: loadTs(STORE, mocks), calls, db };
}

const document = {
  question: "Which offers?",
  context: {},
  snapshots: [{ id: "s1", channel: "facebook", url: "https://a.example", excerpt: "set", metrics: [] }],
  rows: [{ id: "r1", snapshotId: "s1", message: "set", offer: "199", terms: [], note: "", includeInCsv: true }],
  findings: [{ id: "f1", text: "one set", snapshotIds: ["s1"] }],
  keywords: [],
  gaps: [],
};

test("mockup lists fixture analyses without touching Supabase", async () => {
  const { store, calls } = loadStore({ variant: "mockup" });
  const list = await store.listAnalyses();
  assert.equal(list[0].id, "mock-a");
  assert.deepEqual(calls.from, []);
});

test("prod list is scoped to the active workspace", async () => {
  const { store, calls } = loadStore({ selectRows: [] });
  await store.listAnalyses();
  assert.ok(calls.from.includes("analyses"));
  assert.ok(calls.eq.some(([column, value]) => column === "workspace_id" && value === "ws-1"));
});

test("getAnalysis returns null when the row is not in the workspace", async () => {
  const { store } = loadStore({ selectRows: [] });
  assert.equal(await store.getAnalysis("a-1"), null);
});

test("saveRevision calls the atomic RPC with the workspace and expected revision", async () => {
  const { store, calls } = loadStore();
  const result = await store.saveRevision({
    analysisId: "a-1",
    expectedRevision: 0,
    document,
    requestId: "req-1",
  });
  assert.deepEqual(result, { ok: true, revision: 1 });
  assert.equal(calls.rpc[0][0], "save_analysis_revision");
  assert.equal(calls.rpc[0][1].p_workspace, "ws-1");
  assert.equal(calls.rpc[0][1].p_expected_revision, 0);
  assert.equal(calls.rpc[0][1].p_request_id, "req-1");
});

test("saveRevision reports a stale editor as a conflict without throwing", async () => {
  const { store } = loadStore({
    revisionResult: { revision: 3, replay: false, conflict: true },
  });
  assert.deepEqual(
    await store.saveRevision({ analysisId: "a-1", expectedRevision: 1, document }),
    { ok: false, reason: "conflict", revision: 3 },
  );
});

test("saveRevision fails closed when there is no workspace", async () => {
  const { store, calls } = loadStore({ workspaceId: null });
  assert.deepEqual(
    await store.saveRevision({ analysisId: "a-1", expectedRevision: 0, document }),
    { ok: false, reason: "no_workspace" },
  );
  assert.deepEqual(calls.rpc, []);
});

test("createAnalysis records file import origin and workspace", async () => {
  const { store, calls } = loadStore({ selectRows: [{ id: "a-new" }] });
  assert.equal(await store.createAnalysis("file_import"), "a-new");
  assert.ok(calls.inserts.some((row) => row.origin === "file_import" && row.workspace_id === "ws-1"));
});
