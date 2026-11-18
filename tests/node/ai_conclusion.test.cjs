// Phase 1 AI conclusion: mockup fixture path (no fetch), LLM failure fallback,
// valid LLM parse, and daily quota read/increment. Fixtures + local adapters only,
// never Supabase or the network.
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
    // `server-only` throws outside a React Server Component; the fixture stubs it out.
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      // Resolve the app's `@/` alias to the real .ts module, reusing this loader's mocks.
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

function loadAi(mocks = {}) {
  return loadTs(path.resolve(__dirname, "..", "..", "apps/web/lib/ai/provider.ts"), mocks);
}

function sampleInput() {
  return {
    items: [
      { title: "Nvidia ร่วงระนาว", url: "https://x/1", source: "gnews", score: 9000, keyword: "nvidia" },
      { title: "เอเจนซี AI SEO", url: "https://x/2", source: "gnews", score: 5000, keyword: "SEO" },
      { title: "ขายสเปกคอม", url: "https://x/3", source: "fbads", score: 1000, keyword: "Nvidia" },
    ],
    topTerms: [
      ["nvidia", 9],
      ["seo", 4],
    ],
  };
}

function withEnv(overrides, run) {
  const saved = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  const savedFetch = globalThis.fetch;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      for (const key of Object.keys(overrides)) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
      globalThis.fetch = savedFetch;
    });
}

test("mockup returns the fixture conclusion without fetch", () =>
  withEnv({ APP_VARIANT: "mockup", GEMINI_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("must not fetch in mockup");
    };
    const provider = loadAi();
    const fixtures = loadTs(
      path.resolve(__dirname, "..", "..", "apps/web/lib/mock/fixtures.ts"),
      {},
    );
    const result = await provider.summarize(sampleInput());
    assert.deepEqual(result, fixtures.MOCK_AI_CONCLUSION);
    assert.equal(fetched, false);
    const meta = await provider.summarizeWithSource(sampleInput());
    assert.equal(meta.source, "fixture");
  }));

test("network failure falls back to rule-based content, never throws", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    const provider = loadAi();
    const { conclusion, source } = await provider.summarizeWithSource(sampleInput());
    assert.equal(source, "fallback");
    for (const key of ["issues", "risks", "suggestions"]) {
      assert.ok(Array.isArray(conclusion[key]) && conclusion[key].length > 0, key);
    }
    // Fallback is grounded in the input: top item title and top term appear.
    const joined = [...conclusion.issues, ...conclusion.suggestions].join("\n");
    assert.ok(joined.includes("Nvidia ร่วงระนาว"));
    assert.ok(conclusion.suggestions.join("\n").includes("nvidia"));
  }));

test("missing API key falls back without fetching", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("must not fetch without a key");
    };
    const provider = loadAi();
    const conclusion = await provider.summarize(sampleInput());
    assert.equal(fetched, false);
    assert.ok(conclusion.issues.length > 0);
  }));

test("unparseable LLM output falls back to rule-based content", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }),
    });
    const provider = loadAi();
    const { conclusion, source } = await provider.summarizeWithSource(sampleInput());
    assert.equal(source, "fallback");
    assert.ok(conclusion.issues.join("\n").includes("Nvidia ร่วงระนาว"));
  }));

test("valid LLM JSON is parsed and returned", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    const payload = { issues: ["ป1"], risks: ["ส1"], suggestions: ["ท1"] };
    let seen = null;
    globalThis.fetch = async (url, options) => {
      seen = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
        }),
      };
    };
    const provider = loadAi();
    const { conclusion, source } = await provider.summarizeWithSource(sampleInput());
    assert.equal(source, "llm");
    assert.deepEqual(conclusion, payload);
    // Server-only auth: key header, configured model, UTF-8 JSON body object.
    assert.ok(seen.url.includes("gemini-3.1-flash-lite"));
    assert.equal(seen.options.headers["X-goog-api-key"], "test-key");
    assert.ok(seen.options.body.includes("สรุปภาพรวม"));
  }));

/** Minimal chainable PostgREST stand-in for the quota usage row. */
function quotaClient(state, captures) {
  const chain = {
    eq: () => chain,
    maybeSingle: async () => ({ data: state.row, error: null }),
  };
  return {
    from: (table) => {
      captures.from.push(table);
      return {
        select: () => chain,
        upsert: async (row, options) => {
          captures.upsert = { row, options };
          return { error: null };
        },
      };
    },
  };
}

function loadQuota(state, captures) {
  const mocks = {
    "@/lib/supabase/server": { supabaseAdmin: () => quotaClient(state, captures) },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => "ws-1",
      writeScope: async () => ({ workspaceId: "ws-1", ownerId: "owner-1" }),
    },
  };
  return loadTs(path.resolve(__dirname, "..", "..", "apps/web/lib/ai/quota.ts"), mocks);
}

test("quota reads today's usage and reports remaining budget", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const captures = { from: [], upsert: null };
    const quota = loadQuota({ row: { payload: { count: 19 } } }, captures);
    const status = await quota.readQuota();
    assert.deepEqual(status, { used: 19, limit: 20, remaining: 1 });
    assert.deepEqual(captures.from, ["ai_outputs"]);
  }));

test("quota exhaustion reports zero remaining", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const captures = { from: [], upsert: null };
    const quota = loadQuota({ row: { payload: { count: 20 } } }, captures);
    const status = await quota.readQuota();
    assert.equal(status.remaining, 0);
  }));

test("quota increment upserts count+1 on (workspace_id, kind, scope_key)", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const captures = { from: [], upsert: null };
    const quota = loadQuota({ row: { payload: { count: 7 } } }, captures);
    const status = await quota.incrementQuota();
    assert.deepEqual(status, { used: 8, limit: 20, remaining: 12 });
    assert.equal(captures.upsert.row.workspace_id, "ws-1");
    assert.equal(captures.upsert.row.kind, "usage");
    assert.match(captures.upsert.row.scope_key, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(captures.upsert.row.payload, { count: 8 });
    assert.equal(captures.upsert.options.onConflict, "workspace_id,kind,scope_key");
  }));

test("mockup quota skips DB entirely", () =>
  withEnv({ APP_VARIANT: "mockup" }, async () => {
    const captures = { from: [], upsert: null };
    const quota = loadQuota({ row: { payload: { count: 20 } } }, captures);
    assert.deepEqual(await quota.readQuota(), { used: 0, limit: 20, remaining: 20 });
    assert.deepEqual(await quota.incrementQuota(), { used: 0, limit: 20, remaining: 20 });
    assert.deepEqual(captures.from, []);
  }));
