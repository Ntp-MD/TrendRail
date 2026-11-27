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

/** Load the real summary action with local-adapter fakes (no Next, no Supabase). */
function loadSummaryAction({ profile = null, deny = false, remaining = 20, genSource = "llm" } = {}) {
  const calls = {
    generated: 0,
    summaryInput: null,
    savedMeta: null,
    toasts: [],
    reserved: 0,
    refunded: 0,
  };
  const mocks = {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": {
      // Real redirect() never returns; the sentinel carries the target URL.
      redirect: (url) => {
        throw { __redirect: url };
      },
    },
    "@/lib/ai/provider": {
      // Real guards + validators; only the summary call is stubbed per test.
      ...loadAi(),
      summarizeWithSource: async (input) => {
        calls.generated += 1;
        calls.summaryInput = input;
        if (genSource === "fallback") {
          return {
            conclusion: { issues: ["สำรอง"], risks: ["ส1"], suggestions: ["ท1"] },
            source: "fallback",
            errorCode: "provider_error",
          };
        }
        return {
          conclusion: { issues: ["ป1"], risks: ["ส1"], suggestions: ["ท1"] },
          source: "llm",
          model: "gemini-3.1-flash-lite",
        };
      },
    },
    "@/lib/ai/quota": {
      AI_QUOTA_LIMIT: 20,
      readQuota: async () => ({
        used: 20 - remaining,
        limit: 20,
        remaining,
        period: "2026-11",
        scope: "user_monthly",
      }),
      reserveQuota: async () => {
        calls.reserved += 1;
        if (remaining <= 0) {
          return {
            allowed: false,
            used: 20,
            limit: 20,
            remaining: 0,
            period: "2026-11",
            scope: "user_monthly",
          };
        }
        return {
          allowed: true,
          used: 20 - remaining + 1,
          limit: 20,
          remaining: remaining - 1,
          period: "2026-11",
          scope: "user_monthly",
          actorId: "actor-1",
        };
      },
      refundQuota: async () => {
        calls.refunded += 1;
        return {
          used: 20 - remaining,
          limit: 20,
          remaining,
          period: "2026-11",
          scope: "user_monthly",
        };
      },
    },
    "@/lib/ai/store": {
      conclusionScopeKey: (scope) =>
        `kw:${scope.keyword || "all"}|days:${Number(scope.days) || 0}|2030-01-01`,
      getBusinessProfile: async () => (profile ? { ...profile } : null),
      saveConclusion: async (_key, _conclusion, meta) => {
        calls.savedMeta = meta ?? null;
      },
    },
    "@/lib/data/live": {
      getSummary: async () => ({
        items: [
          {
            title: "Nvidia ร่วงระนาว",
            body: "รายละเอียดข่าว Nvidia ล่าสุด",
            url: "https://x/1",
            source: "gnews",
            score: 9000,
            keyword: "nvidia",
            published: "2026-11-20T00:00:00Z",
            created_at: "2026-11-20T01:00:00Z",
          },
        ],
        topTerms: [["nvidia", 9]],
      }),
      listProfiles: async () => [],
    },
    "@/lib/toast": {
      flashToast: async (message, kind) => {
        calls.toasts.push({ message, kind: kind ?? "success" });
      },
    },
    "@/lib/variant": { assertWritable: () => {}, appVariant: () => "prod" },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async (perm) => {
        if (deny) throw new Error(`workspace permission denied: ${perm}`);
      },
      requireActorId: async () => "actor-1",
    },
  };
  const actions = loadTs(
    path.resolve(__dirname, "..", "..", "apps/web/lib/ai/actions.ts"),
    mocks,
  );
  return { actions, calls };
}

const SAMPLE_PROFILE = {
  business_name: "ร้านกาแฟสเปเชียลตี้",
  products: "ร้านกาแฟสเปเชียลตี้ใจกลางเมือง",
  audience: "คนทำงานวัย 25-35 ปี",
  goals: "เพิ่มลูกค้าประจำ",
};

function summaryForm() {
  const form = new FormData();
  form.set("keyword", "nvidia");
  form.set("days", "7");
  return form;
}

test("summary action loads the saved business profile into the provider input", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadSummaryAction({ profile: SAMPLE_PROFILE });
    await actions.generateConclusion(summaryForm());
    assert.equal(calls.generated, 1);
    assert.deepEqual(calls.summaryInput.profile, SAMPLE_PROFILE);
    assert.ok(calls.summaryInput.items.length > 0);
    assert.equal(calls.summaryInput.items[0].body, "รายละเอียดข่าว Nvidia ล่าสุด");
    assert.equal(calls.summaryInput.items[0].published, "2026-11-20T00:00:00Z");
    assert.equal(calls.savedMeta.origin, "llm");
    assert.equal(calls.savedMeta.mode, "owner");
    assert.equal(calls.savedMeta.provider, "gemini");
    assert.equal(calls.savedMeta.itemCount, 1);
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 0);
    // Fallback refunds the reserved monthly credit immediately.
    const fb = loadSummaryAction({ genSource: "fallback" });
    await fb.actions.generateConclusion(summaryForm());
    assert.equal(fb.calls.reserved, 1);
    assert.equal(fb.calls.refunded, 1);
    // No saved profile stays a null context rather than crashing generation.
    const empty = loadSummaryAction({ profile: null });
    await empty.actions.generateConclusion(summaryForm());
    assert.equal(empty.calls.summaryInput.profile, null);
  }));

test("viewer is denied conclusion generation without burning quota or generating", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadSummaryAction({ deny: true });
    await actions.generateConclusion(summaryForm());
    assert.equal(calls.generated, 0);
    assert.equal(calls.reserved, 0);
    assert.equal(calls.savedMeta, null);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("Editor"));
  }));

/** Minimal PostgREST + RPC stand-in for monthly per-user usage. */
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
      };
    },
    rpc: async (fn, args) => {
      captures.rpc.push({ fn, args });
      if (fn === "reserve_ai_monthly_quota") {
        const current = state.row?.used ?? 0;
        const limit = args.p_limit ?? 20;
        if (current >= limit) {
          return { data: [{ allowed: false, used: current, limit_count: limit, remaining: 0 }], error: null };
        }
        state.row = { used: current + 1 };
        return {
          data: [{ allowed: true, used: current + 1, limit_count: limit, remaining: limit - (current + 1) }],
          error: null,
        };
      }
      if (fn === "refund_ai_monthly_quota") {
        const next = Math.max(0, (state.row?.used ?? 0) - 1);
        state.row = { used: next };
        return { data: [{ used: next }], error: null };
      }
      return { data: null, error: new Error(`unexpected rpc: ${fn}`) };
    },
  };
}

function loadQuota(state, captures) {
  const mocks = {
    "@/lib/supabase/server": { supabaseAdmin: () => quotaClient(state, captures) },
    "@/lib/workspaces/scoped": {
      requireActorId: async () => "user-1",
    },
  };
  return loadTs(path.resolve(__dirname, "..", "..", "apps/web/lib/ai/quota.ts"), mocks);
}

test("quota reads this month's per-user usage and reports remaining budget", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const captures = { from: [], rpc: [] };
    const quota = loadQuota({ row: { used: 19 } }, captures);
    const status = await quota.readQuota(new Date("2026-11-28T00:00:00Z"));
    assert.deepEqual(status, {
      used: 19,
      limit: 20,
      remaining: 1,
      period: "2026-11",
      scope: "user_monthly",
    });
    assert.deepEqual(captures.from, ["ai_user_monthly_usage"]);
  }));

test("quota exhaustion denies reservation cleanly", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const captures = { from: [], rpc: [] };
    const quota = loadQuota({ row: { used: 20 } }, captures);
    const res = await quota.reserveQuota(new Date("2026-11-28T00:00:00Z"));
    assert.equal(res.allowed, false);
    assert.equal(res.remaining, 0);
  }));

test("quota reserve & refund invoke atomic per-user RPCs", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const captures = { from: [], rpc: [] };
    const quota = loadQuota({ row: { used: 7 } }, captures);
    const reserved = await quota.reserveQuota(new Date("2026-11-28T00:00:00Z"));
    assert.deepEqual(reserved, {
      allowed: true,
      used: 8,
      limit: 20,
      remaining: 12,
      period: "2026-11",
      scope: "user_monthly",
      actorId: "user-1",
    });
    assert.deepEqual(captures.rpc[0], {
      fn: "reserve_ai_monthly_quota",
      args: { p_user: "user-1", p_period: "2026-11", p_limit: 20 },
    });
    const refunded = await quota.refundQuota("2026-11");
    assert.equal(refunded.used, 7);
    assert.deepEqual(captures.rpc[1], {
      fn: "refund_ai_monthly_quota",
      args: { p_user: "user-1", p_period: "2026-11" },
    });
  }));

test("mockup quota skips DB entirely", () =>
  withEnv({ APP_VARIANT: "mockup" }, async () => {
    const captures = { from: [], rpc: [] };
    const quota = loadQuota({ row: { used: 20 } }, captures);
    const d = new Date("2026-11-28T00:00:00Z");
    assert.deepEqual(await quota.readQuota(d), {
      used: 0,
      limit: 20,
      remaining: 20,
      period: "2026-11",
      scope: "user_monthly",
    });
    assert.equal((await quota.reserveQuota(d)).allowed, true);
    assert.equal((await quota.refundQuota("2026-11")).used, 0);
    assert.deepEqual(captures.from, []);
    assert.deepEqual(captures.rpc, []);
  }));
