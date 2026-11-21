// Analysis file routes: permission gates, portable JSON download and private-note CSV.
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

const APP = path.resolve(__dirname, "..", "..", "apps/web");
const DOWNLOAD = path.join(APP, "app/api/analysis/download/route.ts");
const EXPORT = path.join(APP, "app/api/analysis/export/route.ts");

function doc() {
  return {
    question: "Which offers?",
    context: {},
    snapshots: [
      { id: "s1", channel: "facebook", url: "https://a.example", excerpt: "set", metrics: [] },
      { id: "s2", channel: "tiktok", url: "https://b.example", excerpt: "เซต", metrics: [] },
    ],
    rows: [
      { id: "r1", snapshotId: "s1", message: "=FORMULA()", offer: "199", terms: [], note: "secret", includeInCsv: true },
      { id: "r2", snapshotId: "s2", message: "เซตกลางวัน", offer: "249", terms: [], note: "hidden", includeInCsv: false },
    ],
    findings: [{ id: "f1", text: "one set", snapshotIds: ["s1"] }],
    keywords: [],
    gaps: [],
  };
}

function mocks({ deny = false, stored = null } = {}) {
  return {
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async () => {
        if (deny) throw new Error("denied");
      },
    },
    "@/lib/data/analysis-store": {
      getAnalysis: async () => stored,
    },
    "@/lib/variant": { assertWritable: () => {} },
  };
}

test("download requires an analysis id", async () => {
  const route = loadTs(DOWNLOAD, mocks());
  const response = await route.GET(new Request("https://app.test/api/analysis/download"));
  assert.equal(response.status, 400);
});

test("download returns a portable versioned file", async () => {
  const stored = {
    id: "a-1",
    workspaceId: "ws",
    currentRevision: 2,
    revision: 1,
    origin: "manual",
    updatedAt: "2026-11-21T00:00:00Z",
    document: doc(),
  };
  const route = loadTs(DOWNLOAD, mocks({ stored }));
  const response = await route.GET(
    new Request("https://app.test/api/analysis/download?id=a-1&revision=1"),
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.match(response.headers.get("content-disposition"), /attachment/);
  const payload = await response.json();
  assert.equal(payload.format, "trendrail.analysis");
  assert.equal(payload.version, 1);
  assert.equal(payload.revision, 1);
  assert.deepEqual(payload.document, doc());
});

test("download is forbidden without export permission", async () => {
  const route = loadTs(DOWNLOAD, mocks({ deny: true }));
  const response = await route.GET(
    new Request("https://app.test/api/analysis/download?id=a-1"),
  );
  assert.equal(response.status, 403);
});

test("export returns selected rows with literal formulas and private notes omitted", async () => {
  const route = loadTs(EXPORT, mocks());
  const response = await route.POST(
    new Request("https://app.test/api/analysis/export", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(doc()),
    }),
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/csv/);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const csv = bytes.toString("utf8").replace(/^\uFEFF/, "");
  assert.ok(csv.includes("'=FORMULA()"));
  assert.ok(!csv.includes("secret"));
  assert.ok(!csv.includes("เซตกลางวัน"));
});

test("export rejects an invalid document without returning a file", async () => {
  const route = loadTs(EXPORT, mocks());
  const invalid = doc();
  invalid.keywords = [{ id: "k1", text: "x", observed: true, rationale: "", findingId: "foreign" }];
  const response = await route.POST(
    new Request("https://app.test/api/analysis/export", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(invalid),
    }),
  );
  assert.equal(response.status, 400);
});
