// Phase 3: device jobs must never be touched by owner runners or the inline path.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

function load(relativePath, mocks = {}) {
  const filename = path.join(ROOT, relativePath);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  const moduleRequire = Module.createRequire(filename);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "@/lib/data/sources") return load("apps/web/lib/data/sources.ts");
    if (id === "server-only") return {};
    return moduleRequire(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function noInlineMocks() {
  const claims = [];
  const client = {
    from: () => ({
      update: (body) => {
        const builder = {
          eq: () => builder,
          select: async () => {
            claims.push(body);
            return { data: [{ id: 9 }], error: null };
          },
          then: (resolve) => Promise.resolve({ data: null, error: null }).then(resolve),
        };
        return builder;
      },
    }),
  };
  return {
    claims,
    mocks: {
      "@/lib/supabase/server": { supabaseAdmin: () => client },
      "@/lib/log-event": { logEvent: () => {} },
      "./merge": { mergeItems: async () => ({ added: 0, duplicates: 0, errors: [] }) },
      "./agent-reach": { collectReachWeb: async () => ({ items: [], errors: [] }) },
      "./sources": {
        collectYoutube: async () => ({ items: [], errors: [] }),
        collectGnews: async () => ({ items: [], errors: [] }),
        collectGoogleTrends: async () => ({ items: [], errors: [] }),
        collectWikipedia: async () => ({ items: [], errors: [] }),
      },
    },
  };
}

test("the inline runner refuses a device-targeted scope", async () => {
  const { claims, mocks } = noInlineMocks();
  const scope = {
    jobId: 9,
    q: "AI",
    sources: ["youtube"],
    maxAgeDays: 30,
    workspaceId: "ws-1",
    ownerId: "owner-1",
    executionTarget: "device",
  };
  await load("apps/web/lib/collect/run-fetch.ts", mocks).runInlineFetch(scope);
  assert.equal(claims.length, 0, "a device job must never be claimed inline");
});

test("the node worker claim and recovery exclude device jobs", () => {
  const src = read("apps/worker/src/index.ts");
  const occurrences = src.match(/execution_target=eq\.server/g) || [];
  assert.ok(occurrences.length >= 2, "both claim and recovery need the server predicate");
});

test("createFetchJob records execution_target and requested_by", () => {
  const src = read("apps/web/lib/data/jobs.ts");
  assert.match(src, /execution_target/);
  assert.match(src, /requested_by/);
});
