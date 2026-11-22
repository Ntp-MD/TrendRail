// Analysis actions: validate before write, idempotent import, permission gates.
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
    if (id === "server-only" || id === "next/cache") return {};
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

const ACTIONS = path.resolve(
  __dirname,
  "..",
  "..",
  "apps/web/app/live/(shell)/analysis/actions.ts",
);

function document() {
  return {
    question: "Which offers?",
    context: {},
    snapshots: [{ id: "s1", channel: "facebook", url: "https://a.example", excerpt: "set", metrics: [] }],
    rows: [{ id: "r1", snapshotId: "s1", message: "set", offer: "199", terms: [], note: "", includeInCsv: true }],
    findings: [{ id: "f1", text: "one set", snapshotIds: ["s1"] }],
    keywords: [{ id: "k1", text: "set", observed: true, rationale: "occurs in passage", findingId: "f1" }],
    gaps: [],
  };
}

function loadActions(overrides = {}) {
  const calls = { creates: [], saves: [], keywords: [], content: [], denied: 0, writes: 0 };
  const mocks = {
    "@/lib/variant": {
      assertWritable: () => {
        if (overrides.readOnly) throw new Error("read-only");
        calls.writes += 1;
      },
    },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async (permission) => {
        if (overrides.deny) {
          calls.denied += 1;
          throw new Error(`workspace permission denied: ${permission}`);
        }
      },
    },
    "@/lib/ai/store": {
      contentScopeKey: (itemId, style, format) => `${itemId}:${style}:${format}`,
      saveContent: async (key, draft) => {
        calls.content.push([key, draft]);
      },
    },
    "@/lib/data/analysis-store": {
      createAnalysis: async (origin) => {
        calls.creates.push(origin);
        return "new-analysis";
      },
      getAnalysis: async (id, revision) => overrides.stored ?? null,
      saveSearchKeyword: async (keyword) => {
        calls.keywords.push(keyword);
      },
      findImportByRequest: async (requestId) => overrides.importedFor?.(requestId) ?? null,
      saveRevision: async (input) => {
        calls.saves.push(input);
        return { ok: true, revision: 1 };
      },
    },
  };
  return { actions: loadTs(ACTIONS, mocks), calls };
}

function file(text) {
  return { size: text.length, text: async () => text };
}

test("import rejects malformed JSON before creating anything", async () => {
  const { actions, calls } = loadActions();
  await assert.rejects(() => actions.importAnalysis(file("not json"), "req-1"));
  assert.deepEqual(calls.creates, []);
  assert.deepEqual(calls.saves, []);
});

test("import rejects an unsupported version without a write", async () => {
  const { actions, calls } = loadActions();
  const payload = {
    format: "trendrail.analysis",
    version: 99,
    exportedAt: "2026-11-21T00:00:00Z",
    document: document(),
  };
  await assert.rejects(() => actions.importAnalysis(file(JSON.stringify(payload)), "req-1"));
  assert.deepEqual(calls.creates, []);
});

test("import creates one analysis and saves with the request id", async () => {
  const { actions, calls } = loadActions();
  const payload = {
    format: "trendrail.analysis",
    version: 1,
    exportedAt: "2026-11-21T00:00:00Z",
    document: document(),
  };
  const result = await actions.importAnalysis(file(JSON.stringify(payload)), "req-1");
  assert.deepEqual(result, { ok: true, analysisId: "new-analysis", revision: 1 });
  assert.deepEqual(calls.creates, ["file_import"]);
  assert.equal(calls.saves[0].requestId, "req-1");
});

test("save rejects a document with a foreign finding citation", async () => {
  const { actions, calls } = loadActions();
  const doc = document();
  doc.keywords[0].findingId = "foreign";
  await assert.rejects(() => actions.saveAnalysis("a-1", 0, doc));
  assert.deepEqual(calls.saves, []);
});

test("save returns the conflict result from the store", async () => {
  const { actions } = loadActions();
  const result = await actions.saveAnalysis("a-1", 3, document());
  assert.deepEqual(result, { ok: true, revision: 1 });
});

test("a retried import reuses the stored copy without creating another", async () => {
  const { actions, calls } = loadActions({
    importedFor: () => ({ analysisId: "existing", revision: 1 }),
  });
  const payload = {
    format: "trendrail.analysis",
    version: 1,
    exportedAt: "2026-11-21T00:00:00Z",
    document: document(),
  };
  assert.deepEqual(await actions.importAnalysis(file(JSON.stringify(payload)), "req-1"), {
    ok: true,
    analysisId: "existing",
    revision: 1,
  });
  assert.deepEqual(calls.creates, []);
  assert.deepEqual(calls.saves, []);
});

function storedAnalysis() {
  return {
    id: "a-1",
    workspaceId: "ws-1",
    currentRevision: 1,
    revision: 1,
    origin: "manual",
    updatedAt: "2026-11-21T00:00:00Z",
    document: document(),
  };
}

test("handoff saves a content draft anchored on the cited passage", async () => {
  const { actions, calls } = loadActions({ stored: storedAnalysis() });
  const result = await actions.handoffFindingToIdeas("a-1", 1, "f1");
  assert.equal(result.itemId, "https://a.example");
  assert.equal(result.style, "formal");
  const url = new URL(result.href, "http://localhost");
  assert.equal(url.pathname, "/live/ideas");
  assert.equal(url.hash, "#content-draft");
  assert.deepEqual(Object.fromEntries(url.searchParams), { analysis: "a-1", revision: "1", finding: "f1" });
  assert.equal(calls.content.length, 1);
  assert.ok(calls.content[0][1].draft.includes("one set"));
  assert.ok(calls.content[0][1].draft.includes("https://a.example"));
});

test("two findings sharing a passage and subsequent revisions retain independent drafts", async () => {
  const stored = storedAnalysis();
  stored.document.findings.push({ ...stored.document.findings[0], id: "f2", text: "another finding" });
  const { actions, calls } = loadActions({stored});
  await actions.handoffFindingToIdeas("a-1", 1, "f1");
  await actions.handoffFindingToIdeas("a-1", 1, "f2");
  stored.revision = 2;
  await actions.handoffFindingToIdeas("a-1", 2, "f1");
  assert.equal(new Set(calls.content.map(([key]) => key)).size, 3);
});

test("handoff rejects a finding with no cited passage", async () => {
  const stored = storedAnalysis();
  stored.document.findings[0].snapshotIds = [];
  const { actions, calls } = loadActions({ stored });
  await assert.rejects(() => actions.handoffFindingToIdeas("a-1", 1, "f1"));
  assert.deepEqual(calls.content, []);
});

test("an observed keyword must occur in its cited passage", async () => {
  const { actions, calls } = loadActions({ stored: storedAnalysis() });
  const result = await actions.saveKeywordForSearch("a-1", 1, "k1");
  assert.deepEqual(result, { ok: true, keyword: "set" });
  assert.deepEqual(calls.keywords, ["set"]);
});

test("an observed keyword absent from its passage is rejected", async () => {
  const stored = storedAnalysis();
  stored.document.keywords[0].text = "not in passage";
  const { actions, calls } = loadActions({ stored });
  await assert.rejects(() => actions.saveKeywordForSearch("a-1", 1, "k1"));
  assert.deepEqual(calls.keywords, []);
});

test("a suggested keyword needs a rationale", async () => {
  const stored = storedAnalysis();
  stored.document.keywords[0].observed = false;
  stored.document.keywords[0].rationale = "";
  const { actions } = loadActions({ stored });
  await assert.rejects(() => actions.saveKeywordForSearch("a-1", 1, "k1"));
});

test("create uses the manual origin after the permission gate", async () => {
  const { actions, calls } = loadActions();
  assert.equal(await actions.createAnalysisAction(), "new-analysis");
  assert.deepEqual(calls.creates, ["manual"]);
});

test("import fails closed when permission is denied", async () => {
  const { actions, calls } = loadActions({ deny: true });
  const payload = {
    format: "trendrail.analysis",
    version: 1,
    exportedAt: "2026-11-21T00:00:00Z",
    document: document(),
  };
  await assert.rejects(() => actions.importAnalysis(file(JSON.stringify(payload)), "req-1"));
  assert.equal(calls.denied, 1);
  assert.deepEqual(calls.creates, []);
});
