// Phase 3 AI content plan (F1 strategy → F2 pillars → F3 calendar): provider steps,
// fixture plan, store scope keys, and the plan action gates (permission + quota +
// pillar approval). Fixtures + local adapters only, never Supabase or the network.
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

function resolveApp(relative) {
  return path.resolve(__dirname, "..", "..", "apps/web", relative);
}

function loadProvider() {
  return loadTs(resolveApp("lib/ai/provider.ts"), {});
}

function loadStore() {
  return loadTs(resolveApp("lib/ai/store.ts"), {
    "@/lib/supabase/server": {
      supabaseAdmin: () => {
        throw new Error("store must not touch Supabase in mockup tests");
      },
    },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => "ws-1",
      writeScope: async () => ({ workspaceId: "ws-1", ownerId: "owner-1" }),
    },
  });
}

function loadPermissions() {
  return loadTs(resolveApp("lib/workspaces/permissions.ts"), {});
}

function sampleInput() {
  return {
    product: "ร้านกาแฟสเปเชียลตี้",
    audience: "คนทำงานวัย 25-35 ปี",
    goal: "เพิ่มลูกค้าประจำ",
  };
}

const SAMPLE_PROFILE = {
  business_name: "ร้านกาแฟสเปเชียลตี้",
  products: "ร้านกาแฟสเปเชียลตี้ใจกลางเมือง",
  audience: "คนทำงานวัย 25-35 ปี",
  goals: "เพิ่มลูกค้าประจำ",
};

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

test("mockup returns deterministic fixture plan without fetch", () =>
  withEnv({ APP_VARIANT: "mockup", GEMINI_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("must not fetch in mockup");
    };
    const provider = loadProvider();
    for (const step of provider.PLAN_STEPS) {
      const first = await provider.generatePlan(sampleInput(), step);
      const second = await provider.generatePlan(sampleInput(), step);
      assert.deepEqual(second, first);
    }
    assert.equal(fetched, false);
    const strategy = await provider.generatePlanWithSource(sampleInput(), "strategy");
    assert.equal(strategy.source, "fixture");
    // Fixture covers all three steps with deterministic Thai copy.
    const fixtures = loadTs(resolveApp("lib/mock/fixtures.ts"), {});
    assert.deepEqual(strategy.plan, { strategy: fixtures.MOCK_AI_PLAN.strategy });
    assert.ok(strategy.plan.strategy.summary.length > 0);
    assert.ok(strategy.plan.strategy.angles.length > 0);
    const pillars = await provider.generatePlan(sampleInput(), "pillars");
    assert.deepEqual(pillars, { pillars: fixtures.MOCK_AI_PLAN.pillars });
    assert.ok(pillars.pillars.length >= 3 && pillars.pillars.length <= 5);
    for (const pillar of pillars.pillars) {
      assert.ok(pillar.name.length > 0);
      assert.ok(pillar.idea.length > 0);
      assert.ok(pillar.imagePrompt.length > 0);
    }
    const calendar = await provider.generatePlan(sampleInput(), "calendar");
    assert.deepEqual(calendar, { calendar: fixtures.MOCK_AI_PLAN.calendar });
    assert.equal(calendar.calendar.length, 7);
  }));

test("network failure falls back to a grounded plan, never throws", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    const provider = loadProvider();
    const strategy = await provider.generatePlanWithSource(sampleInput(), "strategy");
    assert.equal(strategy.source, "fallback");
    assert.ok(strategy.plan.strategy.summary.includes("ร้านกาแฟสเปเชียลตี้"));
    const pillars = await provider.generatePlanWithSource(sampleInput(), "pillars");
    assert.equal(pillars.source, "fallback");
    assert.ok(pillars.plan.pillars.length >= 3);
    const calendar = await provider.generatePlanWithSource(sampleInput(), "calendar");
    assert.equal(calendar.source, "fallback");
    assert.equal(calendar.plan.calendar.length, 7);
  }));

test("missing API key falls back without fetching", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("must not fetch without a key");
    };
    const provider = loadProvider();
    const result = await provider.generatePlan(sampleInput(), "strategy");
    assert.equal(fetched, false);
    assert.ok(result.strategy.summary.includes("ร้านกาแฟสเปเชียลตี้"));
  }));

test("calendar fallback keeps the approved F2 pillars instead of hardcoded names", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    const provider = loadProvider();
    const approved = [
      { name: "เสาคาเฟ่ยามเช้า", idea: "ไอเดีย 1", imagePrompt: "ภาพ 1" },
      { name: "เสาเบเกอรี่โฮมเมด", idea: "ไอเดีย 2", imagePrompt: "ภาพ 2" },
      { name: "เสารีวิวลูกค้าประจำ", idea: "ไอเดีย 3", imagePrompt: "ภาพ 3" },
    ];
    const { plan, source } = await provider.generatePlanWithSource(
      sampleInput(),
      "calendar",
      "",
      approved,
    );
    assert.equal(source, "fallback");
    assert.equal(plan.calendar.length, 7);
    const names = approved.map((pillar) => pillar.name);
    for (const row of plan.calendar) {
      assert.ok(names.includes(row.pillar), `unapproved pillar in calendar: ${row.pillar}`);
    }
    const joined = plan.calendar.map((row) => row.pillar).join("|");
    for (const hardcoded of ["รู้จักสินค้า", "รีวิวและความเชื่อใจ", "เกร็ดน่ารู้", "เบื้องหลังและโปรโมชัน"]) {
      assert.ok(!joined.includes(hardcoded), `hardcoded pillar leaked: ${hardcoded}`);
    }
    // Without approved pillars the legacy generic calendar still renders.
    const generic = provider.fallbackPlan(sampleInput(), "calendar");
    assert.ok(generic.calendar.some((row) => row.pillar === "รู้จักสินค้า"));
  }));

test("unparseable LLM output falls back to rule-based plan", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }),
    });
    const provider = loadProvider();
    const { plan, source } = await provider.generatePlanWithSource(sampleInput(), "pillars");
    assert.equal(source, "fallback");
    assert.ok(plan.pillars.length >= 3);
  }));

test("valid LLM JSON is parsed per step", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    let seen = null;
    globalThis.fetch = async (url, options) => {
      seen = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      calendar: [
                        { day: "จันทร์", pillar: "เสา ก", format: "คลิปสั้น", topic: "หัวข้อ 1" },
                        { day: "อังคาร", pillar: "เสา ก", format: "โพสต์ SEO", topic: "หัวข้อ 2" },
                        { day: "พุธ", pillar: "เสา ข", format: "FAQ 3 ข้อ", topic: "หัวข้อ 3" },
                        { day: "พฤหัสบดี", pillar: "เสา ข", format: "คลิปสั้น", topic: "หัวข้อ 4" },
                        { day: "ศุกร์", pillar: "เสา ก", format: "โพสต์ SEO", topic: "หัวข้อ 5" },
                        { day: "เสาร์", pillar: "เสา ข", format: "FAQ 3 ข้อ", topic: "หัวข้อ 6" },
                        { day: "อาทิตย์", pillar: "เสา ก", format: "คลิปสั้น", topic: "หัวข้อ 7" },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    };
    const provider = loadProvider();
    const { plan, source } = await provider.generatePlanWithSource(sampleInput(), "calendar");
    assert.equal(source, "llm");
    assert.equal(plan.calendar.length, 7);
    assert.equal(plan.calendar[0].day, "จันทร์");
    // Server-only auth: key header, configured model, UTF-8 JSON body object.
    assert.ok(seen.url.includes("gemini-3.1-flash-lite"));
    assert.equal(seen.options.headers["X-goog-api-key"], "test-key");
    assert.ok(seen.options.body.includes("วางแผนคอนเทนต์"));
  }));

test("429/503 retries once, then succeeds", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 503 };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ strategy: { summary: "รอบสอง", angles: ["มุมเดียว"] } }) }],
              },
            },
          ],
        }),
      };
    };
    const provider = loadProvider();
    const { plan, source } = await provider.generatePlanWithSource(sampleInput(), "strategy");
    assert.equal(source, "llm");
    assert.deepEqual(plan, { strategy: { summary: "รอบสอง", angles: ["มุมเดียว"] } });
    assert.equal(calls, 2);
  }));

test("invalid step degrades gracefully to the strategy fallback", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: undefined }, async () => {
    const provider = loadProvider();
    assert.equal(provider.isPlanStep("bogus"), false);
    assert.equal(provider.isPlanStep("strategy"), true);
    const result = await provider.generatePlan(sampleInput(), "bogus");
    assert.ok(result.strategy.summary.includes("ร้านกาแฟสเปเชียลตี้"));
  }));

test("plan scope key is stable and distinct per plan and step", () =>
  withEnv({ APP_VARIANT: "mockup" }, async () => {
    const store = loadStore();
    assert.equal(store.planScopeKey("default", "strategy"), "plan:default|step:strategy");
    assert.equal(store.planScopeKey("default", "strategy"), store.planScopeKey("default", "strategy"));
    assert.notEqual(store.planScopeKey("default", "strategy"), store.planScopeKey("default", "pillars"));
    assert.notEqual(store.planScopeKey("default", "strategy"), store.planScopeKey("other", "strategy"));
    assert.equal(store.parsePlanStep("plan:default|step:calendar"), "calendar");
    assert.equal(store.parsePlanStep("garbage"), null);
  }));

test("mockup store returns the full fixture plan state", () =>
  withEnv({ APP_VARIANT: "mockup" }, async () => {
    const store = loadStore();
    const fixtures = loadTs(resolveApp("lib/mock/fixtures.ts"), {});
    const row = await store.getPlan(store.planScopeKey("default", "strategy"));
    assert.equal(row.stored, true);
    assert.deepEqual(row.plan.input, fixtures.MOCK_AI_PLAN.input);
    assert.deepEqual(row.plan.strategy, fixtures.MOCK_AI_PLAN.strategy);
    assert.deepEqual(row.plan.pillars, fixtures.MOCK_AI_PLAN.pillars);
    assert.equal(row.plan.approved, true);
    assert.deepEqual(row.plan.calendar, fixtures.MOCK_AI_PLAN.calendar);
    // Empty/whitespace plan ids degrade to the default plan instead of throwing.
    const fallback = await store.getPlan(store.planScopeKey("   ", "strategy"));
    assert.equal(fallback.stored, true);
    assert.deepEqual(fallback.plan.strategy, fixtures.MOCK_AI_PLAN.strategy);
  }));

test("role matrix: editor may generate plans, viewer may not", () => {
  const permissions = loadPermissions();
  const editor = permissions.DEFAULT_ROLES.find((role) => role.name === "editor");
  const viewer = permissions.DEFAULT_ROLES.find((role) => role.name === "viewer");
  assert.ok(editor && viewer);
  assert.equal(permissions.can(editor, "items.manage"), true);
  assert.equal(permissions.can(viewer, "items.manage"), false);
  assert.deepEqual(viewer.permissions, ["items.view"]);
});

/** Load the real plan actions with local-adapter fakes (no Next, no Supabase). */
function loadActions({
  deny = false,
  remaining = 20,
  genSource = "llm",
  stored = null,
  profile = null,
} = {}) {
  const calls = {
    toasts: [],
    redirect: null,
    revalidate: [],
    generated: 0,
    saved: [],
    reserved: 0,
    refunded: 0,
    planInput: null,
    planStep: null,
    planContext: null,
    approvedPillars: null,
  };
  const mocks = {
    "next/cache": {
      revalidatePath: (...args) => {
        calls.revalidate.push(args);
      },
    },
    "next/navigation": {
      // Real redirect() never returns; the sentinel carries the target URL.
      redirect: (url) => {
        throw { __redirect: url };
      },
    },
    "@/lib/ai/provider": {
      // Real guards + validators; only the LLM call is stubbed per test.
      ...loadTs(resolveApp("lib/ai/provider.ts"), {}),
      generatePlanWithSource: async (input, step, context, approvedPillars) => {
        calls.generated += 1;
        calls.planInput = input;
        calls.planStep = step;
        calls.planContext = context;
        calls.approvedPillars = approvedPillars;
        if (step === "calendar") {
          const pillarName = approvedPillars?.[0]?.name ?? "เสา";
          return {
            plan: {
              calendar: Array.from({ length: 7 }, (_, index) => ({
                day: `วัน ${index + 1}`,
                pillar: pillarName,
                format: "คลิปสั้น",
                topic: "หัวข้อ",
              })),
            },
            source: genSource === "fallback" ? "fallback" : genSource,
            ...(genSource === "llm" ? { model: "gemini-3.1-flash-lite" } : {}),
          };
        }
        if (genSource === "fallback") {
          return {
            plan: { strategy: { summary: "สำรอง", angles: ["มุมสำรอง"] } },
            source: "fallback",
          };
        }
        return {
          plan: { strategy: { summary: "กลยุทธ์จริง", angles: ["มุมจริง"] } },
          source: genSource,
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
      planScopeKey: (planId, step) => `plan:${planId || "default"}|step:${step}`,
      getBusinessProfile: async () => (profile ? { ...profile } : null),
      getPlan: async (scopeKey) =>
        typeof stored === "function" ? stored(scopeKey) : (stored ?? { plan: null, stored: false }),
      savePlan: async (scopeKey, plan) => {
        calls.saved.push({ scopeKey, plan });
      },
    },
    "@/lib/toast": {
      flashToast: async (message, kind) => {
        calls.toasts.push({ message, kind: kind ?? "success" });
      },
    },
    "@/lib/variant": { assertWritable: () => {}, appVariant: () => "prod" },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async () => {
        if (deny) throw new Error("workspace permission denied: items.manage");
      },
      requireActorId: async () => "actor-1",
    },
  };
  const actions = loadTs(resolveApp("lib/ai/actions.ts"), mocks);
  return { actions, calls };
}

function planForm(overrides = {}) {
  const form = new FormData();
  form.set("planId", "default");
  form.set("step", "strategy");
  form.set("product", "ร้านกาแฟสเปเชียลตี้");
  form.set("audience", "คนทำงานวัย 25-35 ปี");
  form.set("goal", "เพิ่มลูกค้าประจำ");
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

/** Run the action, capturing the redirect target instead of navigating. */
async function runAction(actions, name, form, calls) {
  try {
    await actions[name](form);
  } catch (error) {
    if (error && typeof error === "object" && "__redirect" in error) {
      calls.redirect = error.__redirect;
      return;
    }
    throw error;
  }
}

test("viewer is denied with a message and never generates", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ deny: true });
    await runAction(actions, "generatePlanAction", planForm(), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("Editor"));
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.equal(calls.reserved, 0);
    // Denied viewers return to the plan — no step param, no error page.
    assert.ok(calls.redirect && calls.redirect.startsWith("/live/plan"));
    assert.ok(!calls.redirect.includes("step="));
  }));

test("exhausted quota shows a clear message and never generates", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 0 });
    await runAction(actions, "generatePlanAction", planForm(), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("โควตา AI รายเดือนหมดแล้ว (20 ครั้ง/เดือน)"));
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 0);
  }));

test("successful LLM generation saves, counts quota, and redirects to the step", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20, genSource: "llm" });
    await runAction(actions, "generatePlanAction", planForm(), calls);
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.saved[0].scopeKey, "plan:default|step:strategy");
    assert.deepEqual(calls.saved[0].plan.strategy, { summary: "กลยุทธ์จริง", angles: ["มุมจริง"] });
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 0);
    assert.ok(calls.toasts[0].message.includes("เหลือโควตา 19/20"));
    assert.ok(calls.redirect.includes("step=strategy"));
  }));

test("fallback plan saves without counting quota", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20, genSource: "fallback" });
    await runAction(actions, "generatePlanAction", planForm(), calls);
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 1);
    assert.equal(calls.toasts[0].kind, "info");
    assert.ok(calls.toasts[0].message.includes("ไม่คิดโควตา"));
    assert.ok(calls.redirect.includes("step=strategy"));
  }));

test("invalid step is rejected before generation", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20 });
    await runAction(actions, "generatePlanAction", planForm({ step: "bogus" }), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.ok(!calls.redirect.includes("step="));
  }));

test("missing interview answers are rejected before generation", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20 });
    await runAction(actions, "generatePlanAction", planForm({ product: "" }), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.equal(calls.generated, 0);
  }));

test("calendar requires approved pillars and never generates without them", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const stored = {
      plan: {
        pillars: [{ name: "เสา ก", idea: "ไอเดีย", imagePrompt: "ภาพ" }],
        approved: false,
      },
      stored: true,
    };
    const { actions, calls } = loadActions({ remaining: 20, stored });
    await runAction(actions, "generatePlanAction", planForm({ step: "calendar" }), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("อนุมัติเสาหลัก"));
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.equal(calls.reserved, 0);
  }));

test("calendar generation passes the saved profile and approved pillars through", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const approvedPillars = [
      { name: "เสาคาเฟ่ยามเช้า", idea: "ไอเดีย 1", imagePrompt: "ภาพ 1" },
      { name: "เสาเบเกอรี่โฮมเมด", idea: "ไอเดีย 2", imagePrompt: "ภาพ 2" },
      { name: "เสารีวิวลูกค้าประจำ", idea: "ไอเดีย 3", imagePrompt: "ภาพ 3" },
    ];
    const storedFor = (scopeKey) =>
      scopeKey.endsWith("|step:pillars")
        ? { plan: { pillars: approvedPillars, approved: true }, stored: true }
        : {
            plan: { strategy: { summary: "กลยุทธ์หลัก", angles: ["มุมหลัก"] } },
            stored: true,
          };
    const { actions, calls } = loadActions({ stored: storedFor, profile: SAMPLE_PROFILE });
    await runAction(actions, "generatePlanAction", planForm({ step: "calendar" }), calls);
    assert.equal(calls.generated, 1);
    assert.equal(calls.planStep, "calendar");
    // Finding 14: the saved profile reaches the plan provider input.
    assert.deepEqual(calls.planInput.profile, SAMPLE_PROFILE);
    // Finding 15: the approved F2 pillars are handed to the provider fallback.
    assert.deepEqual(calls.approvedPillars, approvedPillars);
    assert.ok(calls.planContext.includes("เสาหลักที่อนุมัติ"));
    assert.ok(calls.planContext.includes("เสาคาเฟ่ยามเช้า"));
    assert.equal(calls.saved.length, 1);
  }));

test("saving fewer than 3 pillars is rejected without writing", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20 });
    const form = planForm({ step: "pillars" });
    form.set("name_0", "เสา ก");
    form.set("name_1", "เสา ข");
    await runAction(actions, "savePlanAction", form, calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.equal(calls.saved.length, 0);
  }));

test("saving pillars persists edits and the approval flag without quota", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20 });
    const form = planForm({ step: "pillars" });
    form.set("name_0", "เสา ก");
    form.set("idea_0", "ไอเดีย ก");
    form.set("image_0", "ภาพ ก");
    form.set("name_1", "เสา ข");
    form.set("name_2", "เสา ค");
    form.set("approved", "yes");
    await runAction(actions, "savePlanAction", form, calls);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.saved[0].plan.pillars.length, 3);
    assert.equal(calls.saved[0].plan.pillars[0].name, "เสา ก");
    assert.equal(calls.saved[0].plan.approved, true);
    assert.equal(calls.reserved, 0);
    assert.ok(calls.toasts[0].message.includes("อนุมัติเสาหลักแล้ว"));
    assert.ok(calls.redirect.includes("step=pillars"));
  }));
