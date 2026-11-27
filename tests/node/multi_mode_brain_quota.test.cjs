// Monthly per-user AI trial quota & fail-closed actor contract.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

function loadTs(filename, mocks = {}) {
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
    if (id.startsWith("@/")) return loadTs(path.join(WEB, `${id.slice(2)}.ts`), mocks);
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

test("usagePeriodKey formats UTC YYYY-MM across month boundaries", () => {
  const quota = loadTs(path.join(WEB, "lib/ai/quota.ts"), {
    "@/lib/supabase/server": { supabaseAdmin: () => ({}) },
    "@/lib/workspaces/scoped": { requireActorId: async () => "u-1" },
  });
  assert.equal(quota.usagePeriodKey(new Date("2026-11-30T23:59:59Z")), "2026-11");
  assert.equal(quota.usagePeriodKey(new Date("2026-12-01T00:00:00Z")), "2026-12");
});

test("readQuota and reserveQuota fail closed when actor identity is missing", async () => {
  process.env.APP_VARIANT = "prod";
  try {
    const quota = loadTs(path.join(WEB, "lib/ai/quota.ts"), {
      "@/lib/supabase/server": { supabaseAdmin: () => ({}) },
      "@/lib/workspaces/scoped": {
        requireActorId: async () => {
          throw new Error("authenticated user missing");
        },
      },
    });
    await assert.rejects(() => quota.readQuota(), /authenticated user missing/);
    await assert.rejects(() => quota.reserveQuota(), /authenticated user missing/);
  } finally {
    delete process.env.APP_VARIANT;
  }
});

test("monthlyTrialLimit reads positive env override or falls back to 20", () => {
  const saved = process.env.AI_MONTHLY_TRIAL_LIMIT;
  try {
    const quota = loadTs(path.join(WEB, "lib/ai/quota.ts"), {
      "@/lib/supabase/server": { supabaseAdmin: () => ({}) },
      "@/lib/workspaces/scoped": { requireActorId: async () => "u-1" },
    });
    delete process.env.AI_MONTHLY_TRIAL_LIMIT;
    assert.equal(quota.monthlyTrialLimit(), 20);
    process.env.AI_MONTHLY_TRIAL_LIMIT = "35";
    assert.equal(quota.monthlyTrialLimit(), 35);
    process.env.AI_MONTHLY_TRIAL_LIMIT = "-5";
    assert.equal(quota.monthlyTrialLimit(), 20);
  } finally {
    if (saved === undefined) delete process.env.AI_MONTHLY_TRIAL_LIMIT;
    else process.env.AI_MONTHLY_TRIAL_LIMIT = saved;
  }
});

test("draftAnalysisFromEvidence refunds reserved monthly quota when Gemini throws", async () => {
  process.env.APP_VARIANT = "prod";
  try {
    let refunds = 0;
    const actions = loadTs(path.join(WEB, "app/live/(shell)/analysis/actions.ts"), {
      "@/lib/variant": { assertWritable: () => {}, appVariant: () => "prod" },
      "@/lib/workspaces/scoped": { requireWorkspacePermission: async () => {} },
      "@/lib/ai/quota": {
        reserveQuota: async () => ({
          allowed: true,
          used: 1,
          limit: 20,
          remaining: 19,
          period: "2026-11",
          scope: "user_monthly",
        }),
        refundQuota: async () => {
          refunds += 1;
          return { used: 0, limit: 20, remaining: 20, period: "2026-11", scope: "user_monthly" };
        },
      },
      "@/lib/ai/provider": {
        draftAnalysisWithSource: async () => {
          throw new Error("provider boom");
        },
      },
      "@/lib/ai/store": { contentScopeKey: (a) => a, saveContent: async () => {} },
      "@/lib/data/analysis-store": {
        createAnalysis: async () => "a-1",
        getAnalysis: async () => null,
        saveSearchKeyword: async () => {},
        findImportByRequest: async () => null,
        saveRevision: async () => ({ ok: true, revision: 1 }),
      },
    });
    await assert.rejects(
      () =>
        actions.draftAnalysisFromEvidence({
          question: "Test?",
          snapshots: [
            { id: "s1", channel: "facebook", url: "https://a.example", excerpt: "hi", metrics: [] },
          ],
          context: {},
          lang: "en",
        }),
      /provider boom/,
    );
    assert.equal(refunds, 1);
  } finally {
    delete process.env.APP_VARIANT;
  }
});
