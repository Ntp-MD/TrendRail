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

const memberScope = {
  mode: "member",
  workspaceId: "ws-1",
  accountId: "acct-1",
  role: "editor",
};
const viewerScope = { ...memberScope, role: "viewer" };
const workspaceEvidence = {
  id: "W:item-1",
  kind: "workspace",
  sourceId: "item-1",
  title: "Collected record",
  content: "Lunch set 199 baht",
  checkedAt: new Date().toISOString(),
  workspaceId: "ws-1",
};

function runtime(overrides = {}) {
  const calls = [];
  const deps = {
    plan: () => ({ subqueries: ["lunch"], tools: ["search_workspace_records"], risk: "low" }),
    retrieve: async () => ({ ok: true, evidence: [workspaceEvidence] }),
    runTool: async (name) => {
      calls.push(name);
      return { ok: true, evidence: [workspaceEvidence] };
    },
    readMemory: async () => ({ ok: true, evidence: [] }),
    writeMemory: async () => ({ ok: true, id: "memory-1" }),
    ...overrides,
  };
  return {
    calls,
    ...loadTs("lib/rail/knowledge-runtime.ts", {
      "./knowledge-runtime-deps": { railKnowledgeRuntimeDeps: deps },
    }),
  };
}

test("knowledge runtime merges retrieval, approved tools, and deduplicates evidence", async () => {
  const { calls, createRailKnowledgeRuntime } = runtime();
  const result = await createRailKnowledgeRuntime().prepare({
    message: "Show my lunch records",
    scope: memberScope,
    lang: "en",
    topics: ["items"],
  });
  assert.deepEqual(calls, ["search_workspace_records"]);
  assert.equal(result.evidence.length, 1);
  assert.deepEqual(result.toolEvents, [
    { tool: "search_workspace_records", ok: true, evidenceIds: ["W:item-1"] },
  ]);
});

test("viewer scope executes no private tools or reads and reports a denied scope", async () => {
  const { calls, createRailKnowledgeRuntime } = runtime({
    plan: () => ({ subqueries: ["records"], tools: ["search_workspace_records"], risk: "low" }),
    retrieve: async () => ({ ok: false, code: "unavailable" }),
  });
  const result = await createRailKnowledgeRuntime().prepare({
    message: "Show my records",
    scope: viewerScope,
    lang: "en",
    topics: ["items"],
  });
  assert.deepEqual(calls, []);
  assert.deepEqual(result.evidence, []);
  assert.equal(result.scopeDenied, true);
  assert.equal(result.retrievalUnavailable, false);
});

test("memory is written only for explicit remember requests", async () => {
  let writes = 0;
  const { createRailKnowledgeRuntime } = runtime({
    writeMemory: async () => {
      writes += 1;
      return { ok: true, id: "memory-1" };
    },
  });
  const instance = createRailKnowledgeRuntime();
  await instance.remember({ message: "What is my plan?", scope: memberScope });
  assert.equal(writes, 0);
  const result = await instance.remember({
    message: "Remember that I prefer short answers",
    scope: memberScope,
  });
  assert.equal(writes, 1);
  assert.deepEqual(result, { ok: true, kind: "preference" });
});

test("knowledge flag defaults off and supports an owner/admin canary", () => {
  const previousEnabled = process.env.RAIL_KNOWLEDGE_ENABLED;
  const previousPercent = process.env.RAIL_KNOWLEDGE_ROLLOUT_PERCENT;
  try {
    const { railKnowledgeEnabled } = loadTs("lib/rail/knowledge-config.ts");
    delete process.env.RAIL_KNOWLEDGE_ENABLED;
    delete process.env.RAIL_KNOWLEDGE_ROLLOUT_PERCENT;
    assert.equal(railKnowledgeEnabled({ accountId: "acct-1", role: "owner" }), false);

    process.env.RAIL_KNOWLEDGE_ENABLED = "true";
    process.env.RAIL_KNOWLEDGE_ROLLOUT_PERCENT = "5";
    let canaryAccount = "";
    for (let index = 0; index < 100; index += 1) {
      if (railKnowledgeEnabled({ accountId: `acct-${index}`, role: "owner" })) {
        canaryAccount = `acct-${index}`;
        break;
      }
    }
    assert.ok(canaryAccount);
    assert.equal(railKnowledgeEnabled({ accountId: canaryAccount, role: "editor" }), false);
    assert.equal(railKnowledgeEnabled({ accountId: canaryAccount, role: "admin" }), true);

    process.env.RAIL_KNOWLEDGE_ROLLOUT_PERCENT = "100";
    assert.equal(railKnowledgeEnabled({ accountId: canaryAccount, role: "editor" }), true);
  } finally {
    if (previousEnabled === undefined) delete process.env.RAIL_KNOWLEDGE_ENABLED;
    else process.env.RAIL_KNOWLEDGE_ENABLED = previousEnabled;
    if (previousPercent === undefined) delete process.env.RAIL_KNOWLEDGE_ROLLOUT_PERCENT;
    else process.env.RAIL_KNOWLEDGE_ROLLOUT_PERCENT = previousPercent;
  }
});

test("prod handler wires scoped private knowledge while config and UI stay wired", () => {
  const handler = fs.readFileSync(path.join(WEB, "lib/rail/handler.ts"), "utf8");
  const config = fs.readFileSync(path.join(WEB, "lib/rail/knowledge-config.ts"), "utf8");
  const ui = fs.readFileSync(path.join(WEB, "components/rail/rail-chat.tsx"), "utf8");
  assert.match(config, /RAIL_KNOWLEDGE_ENABLED/);
  assert.match(handler, /readWorkspaceFacts/);
  assert.match(handler, /createRailKnowledgeRuntime/);
  assert.match(handler, /session\.role !== "viewer"/);
  assert.match(handler, /privateEvidence\.length/);
  assert.match(handler, /!privateEvidence\.length\s*&&\s*!privateOnly/);
  assert.doesNotMatch(handler, /memoryEvidence/);
  assert.match(handler, /operation: "model"/);
  assert.match(handler, /operation: "web"/);
  assert.match(ui, /event\.type === "knowledge"/);
  assert.match(ui, /event\.type === "citations"/);
  assert.match(ui, /rail-evidence/);
});
