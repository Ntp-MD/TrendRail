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

function memoryStore(events) {
  const state = {
    events: events.map((event) => ({ ...event, status: "pending", attempts: 0 })),
    documents: new Map(),
    chunks: new Map(),
    done: [],
    failed: [],
  };
  const keyFor = (input) => `${input.workspaceId ?? "global"}|${input.sourceType}|${input.sourceId}|${input.indexerVersion}`;
  return {
    state,
    async listPending(limit) {
      return state.events.filter((event) => event.status === "pending").slice(0, limit);
    },
    async countPending() {
      return state.events.filter((event) => event.status === "pending").length;
    },
    async loadSource(event) {
      if (event.sourceType !== "items") throw new Error("unsupported source");
      return {
        id: event.sourceId,
        workspaceId: event.workspaceId,
        title: "Lunch promotion",
        content: "Siam Kitchen lunch set promotion.",
        url: "https://example.test/lunch",
        publishedAt: "2026-11-27T00:00:00Z",
        metadata: { source: "gnews", keyword: "lunch" },
      };
    },
    async upsertKnowledge(input) {
      const key = keyFor(input.document);
      const previous = state.documents.get(key);
      const changed = !previous || previous.contentHash !== input.document.contentHash;
      const id = previous?.id ?? `doc-${state.documents.size + 1}`;
      state.documents.set(key, { id, ...input.document });
      if (changed) state.chunks.set(id, input.chunks.map((chunk) => chunk.text));
      return { id, changed };
    },
    async deleteKnowledge(filter) {
      for (const [key, document] of state.documents) {
        if (
          document.workspaceId === filter.workspaceId &&
          document.sourceType === filter.sourceType &&
          document.sourceId === filter.sourceId &&
          (filter.indexerVersion === undefined || document.indexerVersion === filter.indexerVersion)
        ) {
          state.documents.delete(key);
          state.chunks.delete(document.id);
        }
      }
    },
    async markDone(id) {
      const event = state.events.find((entry) => entry.id === id);
      event.status = "done";
      state.done.push(id);
    },
    async markFailed(id, message) {
      const event = state.events.find((entry) => entry.id === id);
      event.status = "failed";
      event.attempts += 1;
      event.lastError = message;
      state.failed.push(id);
    },
  };
}

function event(overrides = {}) {
  return {
    id: 1,
    workspaceId: "ws-1",
    eventType: "update",
    sourceType: "items",
    sourceId: "item-1",
    indexerVersion: 1,
    ...overrides,
  };
}

test("index worker upserts chunks, skips unchanged content, and processes deletes", async () => {
  const store = memoryStore([event()]);
  const { createRailIndexWorker } = loadTs("lib/rail/index-worker.ts");
  const worker = createRailIndexWorker(store);
  const first = await worker.process();
  assert.equal(first.processed, 1);
  assert.equal(first.failed, 0, JSON.stringify(store.state.events));
  const document = [...store.state.documents.values()][0];
  assert.ok(store.state.chunks.get(document.id).length > 0);

  const duplicateStore = memoryStore([event()]);
  const duplicate = createRailIndexWorker(duplicateStore);
  await duplicate.process();
  const chunksBefore = [...duplicateStore.state.chunks.values()][0].length;
  const duplicateResult = await duplicate.process();
  assert.equal(duplicateResult.processed, 0);
  assert.equal([...duplicateStore.state.chunks.values()][0].length, chunksBefore);

  const deleteStore = memoryStore([event({ eventType: "delete" })]);
  deleteStore.state.documents.set("ws-1|items|item-1|1", { id: "doc-1", workspaceId: "ws-1", sourceType: "items", sourceId: "item-1", indexerVersion: 1 });
  deleteStore.state.chunks.set("doc-1", ["old"]);
  const deleteResult = await createRailIndexWorker(deleteStore).process();
  assert.equal(deleteResult.processed, 1);
  assert.equal(deleteStore.state.documents.size, 0);
  assert.equal(deleteStore.state.chunks.size, 0);
});

test("index worker isolates failures and clamps batch size", async () => {
  const store = memoryStore([event({ sourceType: "unknown" }), event({ id: 2, sourceId: "item-2" })]);
  const { createRailIndexWorker, RAIL_INDEX_BATCH_LIMIT } = loadTs("lib/rail/index-worker.ts");
  assert.equal(RAIL_INDEX_BATCH_LIMIT, 10);
  const result = await createRailIndexWorker(store).process(999);
  assert.equal(result.processed, 1);
  assert.equal(result.failed, 1);
  assert.equal(store.state.events[0].attempts, 1);
});

test("global knowledge artifacts contain approved product facts only", () => {
  const { prepareGlobalKnowledgeArtifacts } = loadTs("lib/rail/global-knowledge.ts");
  const artifacts = prepareGlobalKnowledgeArtifacts();
  assert.ok(artifacts.length >= 15);
  assert.ok(artifacts.every((artifact) => artifact.evidenceKind === "product"));
  assert.ok(artifacts.every((artifact) => artifact.approved));
  assert.ok(artifacts.every((artifact) => /^[a-f0-9]{16,}$/.test(artifact.contentHash)));
  assert.ok(artifacts.some((artifact) => artifact.sourceId === "overview"));
});
