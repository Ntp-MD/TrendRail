const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative, mocks = {}) {
  const filename = path.join(WEB, relative);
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
    if (id.startsWith(".")) return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)), mocks);
    if (id.startsWith("@/")) return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const MIGRATION_MOCKS = {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when clientFactory is injected");
    },
  },
};

function loadMigration() {
  return loadTs("lib/rail/memory-migration.ts", MIGRATION_MOCKS);
}

function loadCore() {
  return loadTs("lib/rail/jarvis-brain-core.ts");
}

const NOW = new Date("2026-06-01T00:00:00.000Z");
const FUTURE = "2026-12-01T00:00:00.000Z";

function legacyRow(overrides = {}) {
  return {
    id: "row-1",
    workspaceId: "ws-1",
    accountId: "acct-1",
    kind: "summary",
    content: "A confirmed note",
    confirmed: true,
    expiresAt: FUTURE,
    updatedAt: "2026-05-01T00:00:00.000Z",
    ...overrides,
  };
}

function classificationRows() {
  return [
    legacyRow({
      id: "monday",
      kind: "summary",
      content: "Weekly Monday report",
      updatedAt: "2026-05-03T00:00:00.000Z",
    }),
    legacyRow({
      id: "secret",
      kind: "preference",
      content: "password: hunter2secret",
      updatedAt: "2026-05-06T00:00:00.000Z",
    }),
    legacyRow({
      id: "older",
      kind: "summary",
      content: "Older fact",
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: "2026-05-01T00:00:00.000Z",
    }),
    legacyRow({
      id: "unconfirmed",
      kind: "preference",
      content: "Unconfirmed preference",
      confirmed: false,
      updatedAt: "2026-05-07T00:00:00.000Z",
    }),
    legacyRow({
      id: "dup-earlier",
      kind: "summary",
      content: "older FACT",
      updatedAt: "2026-05-05T00:00:00.000Z",
    }),
    legacyRow({
      id: "pref",
      kind: "preference",
      content: "Prefers Thai captions",
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-05-02T00:00:00.000Z"),
    }),
    legacyRow({
      id: "expired",
      kind: "summary",
      content: "Expires exactly at now",
      expiresAt: NOW.toISOString(),
      updatedAt: "2026-05-08T00:00:00.000Z",
    }),
    legacyRow({
      id: "dup-existing",
      kind: "preference",
      content: "already in BRAIN",
      updatedAt: "2026-05-04T00:00:00.000Z",
    }),
    legacyRow({
      id: "empty",
      kind: "summary",
      content: "   ",
      updatedAt: "2026-05-09T00:00:00.000Z",
    }),
  ];
}

test("merge classifies secret/unconfirmed/expired/duplicate and maps kinds newest-first", () => {
  const core = loadCore();
  const { mergeLegacyRailMemoryRows } = loadMigration();

  let brain = core.createDefaultJarvisBrain();
  brain = core.addMemoryToBrain(brain, {
    id: "existing-1",
    kind: "fact",
    text: "Already in brain",
    createdAt: "2026-04-01T00:00:00.000Z",
  });

  const result = mergeLegacyRailMemoryRows(brain, classificationRows(), NOW);

  assert.deepEqual(result.skipped, { secret: 2, unconfirmed: 1, expired: 1, duplicate: 2 });
  // "older" was folded first, then replaced by its duplicate survivor
  // "dup-earlier" (same trimmed-lowercase text), so legacy-older is not
  // in the result and therefore not migrated.
  assert.deepEqual(result.migratedIds, ["pref", "monday", "dup-existing", "dup-earlier"]);
  assert.deepEqual(
    result.brain.memories.map((memory) => memory.id),
    ["legacy-dup-earlier", "legacy-dup-existing", "legacy-monday", "legacy-pref"],
  );
  assert.deepEqual(
    result.brain.memories.map((memory) => memory.kind),
    ["fact", "preference", "fact", "preference"],
  );
  const byId = new Map(result.brain.memories.map((memory) => [memory.id, memory]));
  assert.equal(byId.get("legacy-pref").text, "Prefers Thai captions");
  assert.equal(byId.get("legacy-pref").createdAt, "2026-05-02T00:00:00.000Z");
  assert.equal(byId.get("legacy-monday").createdAt, "2026-05-03T00:00:00.000Z");
  assert.equal(result.brain.memories.length, 4);
});

test("merge re-run migrates nothing and refreshes duplicates deterministically", () => {
  const core = loadCore();
  const { mergeLegacyRailMemoryRows } = loadMigration();

  let brain = core.createDefaultJarvisBrain();
  brain = core.addMemoryToBrain(brain, {
    id: "existing-1",
    kind: "fact",
    text: "Already in brain",
    createdAt: "2026-04-01T00:00:00.000Z",
  });

  const rows = classificationRows();
  const first = mergeLegacyRailMemoryRows(brain, rows, NOW);
  const second = mergeLegacyRailMemoryRows(first.brain, rows, NOW);

  assert.deepEqual(second.migratedIds, []);
  assert.deepEqual(second.skipped, { secret: 2, unconfirmed: 1, expired: 1, duplicate: 5 });
  assert.deepEqual(second.brain, first.brain);
});

test("merge enforces the 40-memory cap, keeping the newest survivors", () => {
  const core = loadCore();
  const { mergeLegacyRailMemoryRows } = loadMigration();

  const base = Date.UTC(2026, 4, 1);
  const rows = Array.from({ length: 45 }, (_, index) =>
    legacyRow({
      id: `cap-${index}`,
      kind: index % 2 === 0 ? "summary" : "preference",
      content: `Memory number ${index}`,
      updatedAt: new Date(base + index * 60_000),
    }),
  );

  const result = mergeLegacyRailMemoryRows(core.createDefaultJarvisBrain(), rows, NOW);

  assert.deepEqual(result.skipped, { secret: 0, unconfirmed: 0, expired: 0, duplicate: 0 });
  assert.equal(result.brain.memories.length, 40);
  assert.equal(result.brain.memories[0].id, "legacy-cap-44");
  assert.equal(result.brain.memories[0].text, "Memory number 44");
  assert.equal(result.brain.memories[39].id, "legacy-cap-5");
  assert.equal(result.migratedIds.length, 40);
  assert.equal(result.migratedIds.includes("cap-44"), true);
  assert.equal(result.migratedIds.includes("cap-0"), false);
  assert.equal(result.migratedIds.includes("cap-4"), false);
});

/* ------------------------------------------------------------------ */
/* Fake Supabase client for the runner                                 */
/* ------------------------------------------------------------------ */

function clone(value) {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

class FakeQuery {
  constructor(state, table) {
    this.state = state;
    this.table = table;
    this.filters = [];
    this.orderSpec = null;
    this.limitCount = null;
  }

  select() {
    return this;
  }

  eq(column, value) {
    this.filters.push({ op: "eq", column, value });
    return this;
  }

  gt(column, value) {
    this.filters.push({ op: "gt", column, value });
    return this;
  }

  order(column, options = {}) {
    this.orderSpec = { column, ascending: options.ascending !== false };
    return this;
  }

  limit(count) {
    this.limitCount = count;
    return this;
  }

  matchingRows() {
    let rows =
      this.table === "rail_memory"
        ? [...this.state.railMemory]
        : [...this.state.aiOutputs.values()];
    for (const filter of this.filters) {
      if (filter.op === "eq") rows = rows.filter((row) => row[filter.column] === filter.value);
      if (filter.op === "gt") rows = rows.filter((row) => String(row[filter.column]) > String(filter.value));
    }
    if (this.orderSpec) {
      const { column, ascending } = this.orderSpec;
      rows.sort((a, b) => {
        const cmp = String(a[column]).localeCompare(String(b[column]));
        return ascending ? cmp : -cmp;
      });
    }
    if (this.limitCount !== null) rows = rows.slice(0, this.limitCount);
    return rows;
  }

  execute() {
    if (this.table === "rail_memory" && this.state.failRailRead) {
      return { data: null, error: { message: "rail_memory boom" } };
    }
    return { data: clone(this.matchingRows()), error: null };
  }

  maybeSingle() {
    const { data, error } = this.execute();
    if (error) return Promise.resolve({ data: null, error });
    return Promise.resolve({ data: data[0] ?? null, error: null });
  }

  upsert(row, options) {
    this.state.upsertCalls.push({ table: this.table, row: clone(row), options: clone(options) });
    const key = `${row.workspace_id}|${row.kind}|${row.scope_key}`;
    this.state.aiOutputs.set(key, clone(row));
    return Promise.resolve({ error: null });
  }

  then(onFulfilled, onRejected) {
    return Promise.resolve(this.execute()).then(onFulfilled, onRejected);
  }
}

function fakeClient(state) {
  return { from: (table) => new FakeQuery(state, table) };
}

function runnerState() {
  return {
    failRailRead: false,
    upsertCalls: [],
    aiOutputs: new Map(),
    railMemory: [
      {
        id: "r1",
        workspace_id: "ws-1",
        account_id: "acct-1",
        kind: "preference",
        content: "Prefers concise Thai captions",
        confirmed: true,
        expires_at: FUTURE,
        updated_at: "2026-05-01T00:00:00.000Z",
      },
      {
        id: "r2",
        workspace_id: "ws-1",
        account_id: "acct-1",
        kind: "summary",
        content: "Weekly Monday report",
        confirmed: true,
        expires_at: FUTURE,
        updated_at: "2026-05-02T00:00:00.000Z",
      },
      {
        id: "s1",
        workspace_id: "ws-1",
        account_id: "acct-1",
        kind: "preference",
        content: "password: hunter2secret",
        confirmed: true,
        expires_at: FUTURE,
        updated_at: "2026-05-03T00:00:00.000Z",
      },
      {
        id: "u1",
        workspace_id: "ws-1",
        account_id: "acct-1",
        kind: "preference",
        content: "Unconfirmed note",
        confirmed: false,
        expires_at: FUTURE,
        updated_at: "2026-05-04T00:00:00.000Z",
      },
      {
        id: "e1",
        workspace_id: "ws-1",
        account_id: "acct-1",
        kind: "summary",
        content: "Expired note",
        confirmed: true,
        expires_at: "2026-05-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
      },
      {
        id: "o1",
        workspace_id: "ws-other",
        account_id: "acct-2",
        kind: "preference",
        content: "Other workspace note",
        confirmed: true,
        expires_at: FUTURE,
        updated_at: "2026-05-05T00:00:00.000Z",
      },
    ],
  };
}

test("runner migrates confirmed unexpired rows once and writes the payload once", async () => {
  const { migrateRailMemoryForWorkspace } = loadMigration();
  const state = runnerState();
  const client = fakeClient(state);

  const first = await migrateRailMemoryForWorkspace("ws-1", () => client, NOW);
  assert.deepEqual(first, {
    scanned: 3,
    migrated: 2,
    skipped: { secret: 1, unconfirmed: 0, expired: 0, duplicate: 0 },
  });
  assert.equal(state.upsertCalls.length, 1);
  assert.equal(state.upsertCalls[0].table, "ai_outputs");
  assert.deepEqual(state.upsertCalls[0].options, { onConflict: "workspace_id,kind,scope_key" });
  assert.equal(state.upsertCalls[0].row.workspace_id, "ws-1");
  assert.equal(state.upsertCalls[0].row.kind, "profile");
  assert.equal(state.upsertCalls[0].row.scope_key, "raily:jarvis-brain");

  const payload = state.upsertCalls[0].row.payload;
  assert.deepEqual(
    payload.memories.map((memory) => memory.id),
    ["legacy-r2", "legacy-r1"],
  );
  assert.deepEqual(
    payload.memories.map((memory) => memory.kind),
    ["fact", "preference"],
  );
  assert.equal(payload.memories[1].createdAt, "2026-05-01T00:00:00.000Z");
  assert.equal(payload.memories[0].createdAt, "2026-05-02T00:00:00.000Z");

  const second = await migrateRailMemoryForWorkspace("ws-1", () => client, NOW);
  assert.deepEqual(second, {
    scanned: 3,
    migrated: 0,
    skipped: { secret: 1, unconfirmed: 0, expired: 0, duplicate: 2 },
  });
  assert.equal(state.upsertCalls.length, 1, "second run must write nothing");
});

test("runner throws on rail_memory read errors", async () => {
  const { migrateRailMemoryForWorkspace } = loadMigration();
  const state = runnerState();
  state.failRailRead = true;
  const client = fakeClient(state);

  await assert.rejects(
    migrateRailMemoryForWorkspace("ws-1", () => client, NOW),
    /rail_memory read failed/,
  );
  assert.equal(state.upsertCalls.length, 0);
});
