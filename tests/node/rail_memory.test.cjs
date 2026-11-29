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

function repo(overrides = {}) {
  const rows = [];
  const calls = { list: [], insert: [], clear: [] };
  return {
    rows,
    calls,
    async isEnabled() {
      return true;
    },
    async list(scope) {
      calls.list.push(scope);
      return rows;
    },
    async insert(row) {
      calls.insert.push(row);
      rows.push(row);
      return row.id;
    },
    async clear(scope) {
      calls.clear.push(scope);
      rows.splice(0, rows.length);
    },
    ...overrides,
  };
}

const scope = { workspaceId: "ws-1", accountId: "acct-1" };

test("memory is disabled by default and rejects unconfirmed writes", async () => {
  const disabled = repo({ isEnabled: async () => false });
  const { createRailMemory } = loadTs("lib/rail/memory.ts");
  const memory = createRailMemory(disabled);
  assert.deepEqual(await memory.read({ ...scope, query: "report" }), {
    ok: false,
    code: "disabled",
  });
  assert.deepEqual(
    await memory.write({ ...scope, kind: "summary", content: "Weekly report", confirmed: false }),
    { ok: false, code: "disabled" },
  );
});

test("confirmed memory writes use 30/90-day TTLs and scoped evidence", async () => {
  const store = repo();
  const now = new Date("2026-11-29T00:00:00Z");
  const { createRailMemory } = loadTs("lib/rail/memory.ts");
  const memory = createRailMemory(store, () => now);
  const summary = await memory.write({
    ...scope,
    kind: "summary",
    content: "Owner prefers a Monday weekly report.",
    confirmed: true,
  });
  assert.equal(summary.ok, true, JSON.stringify(summary));
  const preference = await memory.write({
    ...scope,
    kind: "preference",
    content: "Use concise Thai captions.",
    confirmed: true,
  });
  assert.equal(preference.ok, true);
  assert.equal(store.rows[0].expiresAt.getTime() - now.getTime(), 30 * 86_400_000);
  assert.equal(store.rows[1].expiresAt.getTime() - now.getTime(), 90 * 86_400_000);
  const read = await memory.read({ ...scope, query: "Monday" });
  assert.equal(read.ok, true, JSON.stringify(read));
  assert.equal(read.evidence[0]?.kind, "memory", JSON.stringify(read));
  assert.equal(read.evidence[0].id.startsWith("M:"), true);
  assert.deepEqual(store.calls.list[0], scope);
});

test("memory filters expired rows and clears only the current scope", async () => {
  const now = new Date("2026-11-29T00:00:00Z");
  const store = repo();
  store.rows.push(
    {
      id: "expired",
      workspaceId: "ws-1",
      accountId: "acct-1",
      kind: "summary",
      content: "Old report",
      confirmed: true,
      expiresAt: new Date("2026-11-28T00:00:00Z"),
      updatedAt: new Date("2026-11-20T00:00:00Z"),
    },
    {
      id: "active",
      workspaceId: "ws-1",
      accountId: "acct-1",
      kind: "preference",
      content: "Active preference",
      confirmed: true,
      expiresAt: new Date("2027-02-01T00:00:00Z"),
      updatedAt: new Date("2026-11-28T00:00:00Z"),
    },
  );
  const { createRailMemory } = loadTs("lib/rail/memory.ts");
  const memory = createRailMemory(store, () => now);
  const read = await memory.read({ ...scope, query: "" });
  assert.equal(read.ok, true);
  assert.deepEqual(read.evidence.map((item) => item.id), ["M:active"]);
  await memory.clear(scope);
  assert.deepEqual(store.calls.clear[0], scope);
});

test("memory rejects secrets, payment data, and cross-scope reads", async () => {
  const store = repo();
  const { createRailMemory } = loadTs("lib/rail/memory.ts");
  const memory = createRailMemory(store);
  assert.deepEqual(
    await memory.write({ ...scope, kind: "preference", content: "API key sk-test-123", confirmed: true }),
    { ok: false, code: "invalid" },
  );
  assert.deepEqual(
    await memory.write({ ...scope, kind: "preference", content: "credit card 4111 1111 1111 1111", confirmed: true }),
    { ok: false, code: "invalid" },
  );
  store.rows.push({
    id: "other",
    workspaceId: "ws-2",
    accountId: "acct-2",
    kind: "summary",
    content: "Other workspace",
    confirmed: true,
    expiresAt: new Date("2027-01-01T00:00:00Z"),
    updatedAt: new Date("2026-11-28T00:00:00Z"),
  });
  const read = await memory.read({ ...scope, query: "" });
  assert.equal(read.ok, true);
  assert.deepEqual(read.evidence, []);
});
