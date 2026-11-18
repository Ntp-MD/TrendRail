// Inline Search Now must not report a phantom success when collection produced no items
// but hit errors. Regression: runInlineFetch set status "done" even when merge added 0.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const OWNER = "owner-user-0000";
const WORKSPACE = "workspace-0000";

function deps({ mergeResult, collectErrors = [] } = {}) {
  const patches = [];
  const client = {
    from: () => ({
      update: (body) => ({
        eq: async () => {
          patches.push(body);
          return { error: null };
        },
      }),
    }),
  };
  const mocks = {
    "@/lib/supabase/server": { supabaseAdmin: () => client },
    "./merge": { mergeItems: async () => mergeResult },
    "./sources": {
      collectYoutube: async () => ({ items: [{ url: "https://e.com/a", title: "T" }], errors: collectErrors }),
      collectGnews: async () => ({ items: [], errors: [] }),
    },
  };
  return { patches, mocks };
}

function loadRunner(mocks) {
  return load("apps/web/lib/collect/run-fetch.ts", mocks);
}

const scope = { jobId: 9, q: "AI", sources: ["youtube"], maxAgeDays: 30, workspaceId: WORKSPACE, ownerId: OWNER };

test("zero items plus an error finishes the job as error", async () => {
  const { patches, mocks } = deps({ mergeResult: { added: 0, duplicates: 0, errors: ["upsert: boom"] } });
  await loadRunner(mocks).runInlineFetch(scope);
  const final = patches[patches.length - 1];
  assert.equal(final.status, "error");
  assert.match(final.error, /upsert: boom/);
});

test("items written despite a warning still finishes as done", async () => {
  const { patches, mocks } = deps({ mergeResult: { added: 3, duplicates: 0, errors: ["minor warning"] } });
  await loadRunner(mocks).runInlineFetch(scope);
  assert.equal(patches[patches.length - 1].status, "done");
});

test("a clean collect finishes as done with no error", async () => {
  const { patches, mocks } = deps({ mergeResult: { added: 5, duplicates: 0, errors: [] } });
  await loadRunner(mocks).runInlineFetch(scope);
  const final = patches[patches.length - 1];
  assert.equal(final.status, "done");
  assert.equal(final.error, null);
});

test("Playwright-only selection leaves the job for the worker (no inline patch)", async () => {
  const { patches, mocks } = deps({ mergeResult: { added: 0, duplicates: 0, errors: [] } });
  await loadRunner(mocks).runInlineFetch({
    ...scope,
    sources: ["ttads"],
  });
  assert.equal(patches.length, 0);
});
