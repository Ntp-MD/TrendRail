// Task-8 Business Profile delivery: Plan F1 prefill + reset shape, Overview SWOT
// card contract, and the generateSwotAction gates (permission + quota +
// fallback + invalid scope). Fixtures + local adapters only, never Supabase.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

/** Transpile a local TS module (and its local imports) so tests need no ts-node hook. */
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

const SAMPLE_PROFILE = {
  products: "ร้านกาแฟสเปเชียลตี้ใจกลางเมือง",
  audience: "คนทำงานวัย 25-35 ปีที่ดื่มกาแฟทุกเช้า",
  goals: "เพิ่มลูกค้าประจำและยอดขายช่วงเช้า",
};

const SAMPLE_INTERVIEW = {
  product: "ร้านชาไข่มุก",
  audience: "นักเรียน",
  goal: "เพิ่มยอดขายหลังเลิกเรียน",
};

function loadF1() {
  // Pure helpers: no imports, no mocks needed.
  return loadTs(resolveApp("app/live/(shell)/plan/f1.ts"), {});
}

test("F1 prefill: stored interview wins over the saved profile", () => {
  const { f1Defaults } = loadF1();
  assert.deepEqual(
    f1Defaults({ interview: SAMPLE_INTERVIEW, profile: SAMPLE_PROFILE }),
    SAMPLE_INTERVIEW,
  );
});

test("F1 prefill: profile fills the blanks when no interview is stored", () => {
  const { f1Defaults } = loadF1();
  assert.deepEqual(f1Defaults({ interview: null, profile: SAMPLE_PROFILE }), {
    product: SAMPLE_PROFILE.products,
    audience: SAMPLE_PROFILE.audience,
    goal: SAMPLE_PROFILE.goals,
  });
});

test("F1 prefill: blanks when neither interview nor profile exists", () => {
  const { f1Defaults } = loadF1();
  assert.deepEqual(f1Defaults({ interview: null, profile: null }), {
    product: "",
    audience: "",
    goal: "",
  });
});

test("F1 prefill: explicit override wins over both (reset-link round-trip)", () => {
  const { f1Defaults, profileResetHref } = loadF1();
  const href = profileResetHref("default", SAMPLE_PROFILE);
  assert.ok(href.startsWith("/live/plan?"));
  const params = new URL(href, "http://localhost").searchParams;
  assert.equal(params.get("plan"), "default");
  assert.deepEqual(
    f1Defaults({
      override: {
        product: params.get("product") ?? undefined,
        audience: params.get("audience") ?? undefined,
        goal: params.get("goal") ?? undefined,
      },
      interview: SAMPLE_INTERVIEW,
      profile: SAMPLE_PROFILE,
    }),
    {
      product: SAMPLE_PROFILE.products,
      audience: SAMPLE_PROFILE.audience,
      goal: SAMPLE_PROFILE.goals,
    },
  );
});

test("reset link carries every profile value and omits an empty plan id", () => {
  const { profileResetHref } = loadF1();
  const href = profileResetHref("  ", SAMPLE_PROFILE);
  const params = new URL(href, "http://localhost").searchParams;
  assert.equal(params.has("plan"), false);
  assert.equal(params.get("product"), SAMPLE_PROFILE.products);
  assert.equal(params.get("audience"), SAMPLE_PROFILE.audience);
  assert.equal(params.get("goal"), SAMPLE_PROFILE.goals);
});

test("F1 never writes the profile: no saveBusinessProfile in plan UI or AI actions", () => {
  for (const relative of ["app/live/(shell)/plan/page.tsx", "lib/ai/actions.ts"]) {
    const source = fs.readFileSync(resolveApp(relative), "utf8");
    assert.ok(!source.includes("saveBusinessProfile"), relative);
  }
  const planPage = fs.readFileSync(resolveApp("app/live/(shell)/plan/page.tsx"), "utf8");
  assert.ok(planPage.includes("getBusinessProfile"));
  assert.ok(planPage.includes("profileResetHref"));
});

test("Overview SWOT card contract: quadrants, action, and profile nudge link", () => {
  const source = fs.readFileSync(resolveApp("app/live/(shell)/page.tsx"), "utf8");
  for (const label of ["จุดแข็ง", "จุดอ่อน", "โอกาส", "อุปสรรค"]) {
    assert.ok(source.includes(label), label);
  }
  assert.ok(source.includes("generateSwotAction"));
  assert.ok(source.includes("getSwot"));
  assert.ok(source.includes("/live/settings?section=business"));
});

/** Load generateSwotAction with local-adapter fakes (no Next, no Supabase). */
function loadSwotActions({
  deny = false,
  remaining = 20,
  genSource = "llm",
  profile = SAMPLE_PROFILE,
  variant = "prod",
} = {}) {
  const calls = {
    toasts: [],
    revalidate: [],
    generated: 0,
    saved: [],
    reserved: 0,
    refunded: 0,
    swotInput: null,
  };
  const sampleSwot = {
    strengths: ["แข็งแกร่ง 1", "แข็งแกร่ง 2", "แข็งแกร่ง 3"],
    weaknesses: ["อ่อนแอ 1", "อ่อนแอ 2", "อ่อนแอ 3"],
    opportunities: ["โอกาส 1", "โอกาส 2", "โอกาส 3"],
    threats: ["อุปสรรค 1", "อุปสรรค 2", "อุปสรรค 3"],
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
      // Real guards + validators; only the task-7 SWOT generator is stubbed
      // here by its contract: input { items, topTerms, profile? } -> { swot, source }.
      ...loadTs(resolveApp("lib/ai/provider.ts"), {}),
      generateSwotWithSource: async (input) => {
        calls.generated += 1;
        calls.swotInput = input;
        return {
          swot: { ...sampleSwot },
          source: genSource,
          ...(genSource === "llm" ? { model: "gemini-3.1-flash-lite" } : {}),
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
        `kw:${(scope.keyword || "").trim() || "all"}|days:${Number(scope.days) || 0}|2030-01-01`,
      contentScopeKey: (...parts) => parts.join("|"),
      getBusinessProfile: async () => (profile ? { ...profile } : null),
      getPlan: async () => ({ plan: null, stored: false }),
      planScopeKey: (planId, step) => `plan:${planId || "default"}|step:${step}`,
      saveConclusion: async () => {},
      saveContent: async () => {},
      savePlan: async () => {},
      saveSwot: async (scopeKey, swot) => {
        calls.saved.push({ scopeKey, swot });
      },
    },
    "@/lib/data/live": {
      getSummary: async () => ({
        items: [
          {
            title: "รีวิวร้านกาแฟยามเช้า",
            url: "https://x/1",
            source: "gnews",
            score: 9000,
            keyword: "กาแฟ",
          },
        ],
        topTerms: [["กาแฟ", 9]],
      }),
      listProfiles: async () => [],
    },
    "@/lib/toast": {
      flashToast: async (message, kind) => {
        calls.toasts.push({ message, kind: kind ?? "success" });
      },
    },
    "@/lib/variant": { assertWritable: () => {}, appVariant: () => variant },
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

const SWOT_SCOPE = "kw:all|days:7|2030-01-01";

function swotForm(overrides = {}) {
  const form = new FormData();
  form.set("scopeKey", SWOT_SCOPE);
  form.set("keyword", "กาแฟ");
  form.set("days", "7");
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) form.delete(key);
    else form.set(key, value);
  }
  return form;
}

test("viewer is denied with a Thai toast and zero generation or writes", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadSwotActions({ deny: true });
    await actions.generateSwotAction(swotForm());
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("Editor"));
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.equal(calls.reserved, 0);
    assert.ok(calls.revalidate.some((args) => args[0] === "/live"));
  }));

test("exhausted quota shows a clear message and never generates", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadSwotActions({ remaining: 0 });
    await actions.generateSwotAction(swotForm());
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("โควตา AI รายเดือนหมดแล้ว (20 ครั้ง/เดือน)"));
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 0);
  }));

test("successful LLM analysis saves, counts quota, and passes the profile through", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadSwotActions({ remaining: 20, genSource: "llm" });
    await actions.generateSwotAction(swotForm());
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.saved[0].scopeKey, SWOT_SCOPE);
    assert.deepEqual(calls.saved[0].swot.strengths.length, 3);
    assert.deepEqual(calls.swotInput.profile, SAMPLE_PROFILE);
    assert.ok(Array.isArray(calls.swotInput.items) && calls.swotInput.items.length > 0);
    assert.ok(Array.isArray(calls.swotInput.topTerms));
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 0);
    assert.ok(calls.toasts[0].message.includes("เหลือโควตา 19/20"));
    assert.ok(calls.revalidate.some((args) => args[0] === "/live"));
  }));

test("generation works generic when no profile is saved", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadSwotActions({ remaining: 20, genSource: "llm", profile: null });
    await actions.generateSwotAction(swotForm());
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.swotInput.profile, null);
  }));

test("fallback saves without counting quota", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadSwotActions({ remaining: 20, genSource: "fallback" });
    await actions.generateSwotAction(swotForm());
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 1);
    assert.equal(calls.toasts[0].kind, "info");
    assert.ok(calls.toasts[0].message.includes("ไม่คิดโควตา"));
  }));

test("mockup serves the stored fixture offline: no gates, no quota", () =>
  withEnv({ APP_VARIANT: "mockup" }, async () => {
    // Even a denied viewer gets the fixture in mockup (gates skipped, no fetch).
    const { actions, calls } = loadSwotActions({
      deny: true,
      genSource: "fixture",
      variant: "mockup",
    });
    await actions.generateSwotAction(swotForm());
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.reserved, 0);
    assert.equal(calls.toasts[0].kind, "info");
    assert.ok(calls.toasts[0].message.includes("โหมดตัวอย่าง"));
  }));

test("invalid scope is rejected before generation (empty and garbage)", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    for (const scopeKey of ["", "not-a-scope-key"]) {
      const { actions, calls } = loadSwotActions({ remaining: 20 });
      await actions.generateSwotAction(swotForm({ scopeKey }));
      assert.equal(calls.toasts.length, 1);
      assert.equal(calls.toasts[0].kind, "error");
      assert.ok(calls.toasts[0].message.includes("ขอบเขต"), scopeKey || "(empty)");
      assert.equal(calls.generated, 0);
      assert.equal(calls.saved.length, 0);
      assert.equal(calls.reserved, 0);
    }
  }));
