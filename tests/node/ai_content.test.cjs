// Phase 2 AI content generation: provider styles/formats, fixture drafts, store
// scope keys, role matrix, and the generateContentAction gates (permission +
// quota). Fixtures + local adapters only, never Supabase or the network.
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

const SAMPLE_PROFILE = {
  business_name: "ร้านกาแฟสเปเชียลตี้",
  products: "ร้านกาแฟสเปเชียลตี้ใจกลางเมือง",
  audience: "คนทำงานวัย 25-35 ปี",
  goals: "เพิ่มลูกค้าประจำ",
};

function sampleItem() {
  return {
    id: "mock-1",
    title: "Nvidia ร่วงระนาว",
    url: "https://x/1",
    source: "gnews",
    score: 9000,
    keyword: "nvidia",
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

test("mockup returns deterministic fixture drafts without fetch", () =>
  withEnv({ APP_VARIANT: "mockup", GEMINI_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("must not fetch in mockup");
    };
    const provider = loadProvider();
    for (const style of provider.CONTENT_STYLES) {
      for (const format of provider.CONTENT_FORMATS) {
        const first = await provider.generateContent({ item: sampleItem() }, style, format);
        const second = await provider.generateContent({ item: sampleItem() }, style, format);
        assert.deepEqual(second, first);
        assert.ok(first.draft.length > 0, `${style}|${format}`);
      }
    }
    assert.equal(fetched, false);
    const meta = await provider.generateContentWithSource(
      { item: sampleItem() },
      "sales",
      "คลิปสั้น",
    );
    assert.equal(meta.source, "fixture");
  }));

test("different style x format pairs map to different fixture drafts", () =>
  withEnv({ APP_VARIANT: "mockup", GEMINI_API_KEY: undefined }, async () => {
    globalThis.fetch = async () => {
      throw new Error("must not fetch in mockup");
    };
    const provider = loadProvider();
    const formal = await provider.generateContent({ item: sampleItem() }, "formal", "FAQ 3 ข้อ");
    const sales = await provider.generateContent({ item: sampleItem() }, "sales", "FAQ 3 ข้อ");
    assert.notEqual(formal.draft, sales.draft);
  }));

test("network failure falls back to a grounded draft, never throws", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    const provider = loadProvider();
    const { draft, source } = await provider.generateContentWithSource(
      { item: sampleItem() },
      "casual",
      "คลิปสั้น",
    );
    assert.equal(source, "fallback");
    assert.ok(draft.draft.includes("Nvidia ร่วงระนาว"));
    assert.ok(draft.draft.includes("nvidia"));
  }));

test("missing API key falls back without fetching", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("must not fetch without a key");
    };
    const provider = loadProvider();
    const draft = await provider.generateContent({ item: sampleItem() }, "formal", "โพสต์ SEO");
    assert.equal(fetched, false);
    assert.ok(draft.draft.includes("Nvidia ร่วงระนาว"));
  }));

test("unparseable LLM output falls back to rule-based draft", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }),
    });
    const provider = loadProvider();
    const { draft, source } = await provider.generateContentWithSource(
      { item: sampleItem() },
      "storytelling",
      "FAQ 3 ข้อ",
    );
    assert.equal(source, "fallback");
    assert.ok(draft.draft.includes("Nvidia ร่วงระนาว"));
  }));

test("valid LLM {draft} JSON is parsed and returned", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    let seen = null;
    globalThis.fetch = async (url, options) => {
      seen = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ draft: "ดราฟต์จริง" }) }] } }],
        }),
      };
    };
    const provider = loadProvider();
    const { draft, source } = await provider.generateContentWithSource(
      { item: sampleItem() },
      "sales",
      "คลิปสั้น",
    );
    assert.equal(source, "llm");
    assert.deepEqual(draft, { draft: "ดราฟต์จริง" });
    // Server-only auth: key header, configured model, UTF-8 JSON body object.
    assert.ok(seen.url.includes("gemini-3.1-flash-lite"));
    assert.equal(seen.options.headers["X-goog-api-key"], "test-key");
    assert.ok(seen.options.body.includes("เขียนดราฟต์คอนเทนต์"));
  }));

test("LLM {title, body} split is combined into one draft", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          { content: { parts: [{ text: JSON.stringify({ title: "พาดหัว", body: "เนื้อหา" }) }] } },
        ],
      }),
    });
    const provider = loadProvider();
    const { draft, source } = await provider.generateContentWithSource(
      { item: sampleItem() },
      "formal",
      "โพสต์ SEO",
    );
    assert.equal(source, "llm");
    assert.deepEqual(draft, { draft: "พาดหัว\n\nเนื้อหา" });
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
          candidates: [{ content: { parts: [{ text: JSON.stringify({ draft: "รอบสอง" }) }] } }],
        }),
      };
    };
    const provider = loadProvider();
    const { draft, source } = await provider.generateContentWithSource(
      { item: sampleItem() },
      "casual",
      "คลิปสั้น",
    );
    assert.equal(source, "llm");
    assert.deepEqual(draft, { draft: "รอบสอง" });
    assert.equal(calls, 2);
  }));

test("content scope key is stable and distinct per style x format", () =>
  withEnv({ APP_VARIANT: "mockup" }, async () => {
    const store = loadStore();
    assert.equal(store.contentScopeKey("mock-1", "sales", "คลิปสั้น"), "item:mock-1|style:sales|format:คลิปสั้น");
    assert.equal(
      store.contentScopeKey("mock-1", "sales", "คลิปสั้น"),
      store.contentScopeKey("mock-1", "sales", "คลิปสั้น"),
    );
    assert.notEqual(
      store.contentScopeKey("mock-1", "sales", "คลิปสั้น"),
      store.contentScopeKey("mock-1", "formal", "คลิปสั้น"),
    );
    assert.notEqual(
      store.contentScopeKey("mock-1", "sales", "คลิปสั้น"),
      store.contentScopeKey("mock-1", "sales", "FAQ 3 ข้อ"),
    );
    assert.notEqual(
      store.contentScopeKey("mock-1", "sales", "คลิปสั้น"),
      store.contentScopeKey("mock-2", "sales", "คลิปสั้น"),
    );
  }));

test("mockup store returns the fixture draft for the scope key", () =>
  withEnv({ APP_VARIANT: "mockup" }, async () => {
    const store = loadStore();
    const fixtures = loadTs(resolveApp("lib/mock/fixtures.ts"), {});
    const scopeKey = store.contentScopeKey("mock-1", "sales", "คลิปสั้น");
    const first = await store.getContent(scopeKey);
    assert.equal(first.stored, true);
    assert.deepEqual(first.draft, { draft: fixtures.MOCK_AI_DRAFTS["sales|คลิปสั้น"] });
    const second = await store.getContent(scopeKey);
    assert.deepEqual(second, first);
    // An unparseable key degrades to the default fixture instead of throwing.
    const fallback = await store.getContent("garbage");
    assert.equal(fallback.stored, true);
    assert.ok(fallback.draft && fallback.draft.draft.length > 0);
  }));

test("role matrix: editor may generate content, viewer may not", () => {
  const permissions = loadPermissions();
  const editor = permissions.DEFAULT_ROLES.find((role) => role.name === "editor");
  const viewer = permissions.DEFAULT_ROLES.find((role) => role.name === "viewer");
  assert.ok(editor && viewer);
  assert.equal(permissions.can(editor, "items.manage"), true);
  assert.equal(permissions.can(viewer, "items.manage"), false);
  assert.equal(permissions.can(editor, "exports.run"), true);
  assert.equal(permissions.can(viewer, "exports.run"), false);
  assert.deepEqual(viewer.permissions, ["items.view"]);
});

/** Load the real actions module with local-adapter fakes (no Next, no Supabase). */
function loadActions({ deny = false, remaining = 20, genSource = "llm", profile = null } = {}) {
  const calls = {
    toasts: [],
    redirect: null,
    revalidate: [],
    generated: 0,
    saved: [],
    reserved: 0,
    refunded: 0,
    contentInput: null,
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
      // Real guards + real module shape; only the LLM call is stubbed per test.
      ...loadTs(resolveApp("lib/ai/provider.ts"), {}),
      generateContentWithSource: async (input) => {
        calls.generated += 1;
        calls.contentInput = input;
        return {
          draft: { draft: "DRAFT-TEXT" },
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
      contentScopeKey: (itemId, style, format) => `item:${itemId}|style:${style}|format:${format}`,
      getBusinessProfile: async () => (profile ? { ...profile } : null),
      saveContent: async (scopeKey, draft, meta) => {
        calls.saved.push({ scopeKey, draft, meta });
      },
    },
    "@/lib/data/live": {
      getSummary: async () => {
        throw new Error("content action must not fetch the summary");
      },
      listProfiles: async () => [],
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

function contentForm(overrides = {}) {
  const form = new FormData();
  form.set("itemId", "mock-1");
  form.set("title", "Nvidia ร่วงระนาว");
  form.set("url", "https://x/1");
  form.set("source", "gnews");
  form.set("score", "9000");
  form.set("keyword", "nvidia");
  form.set("style", "sales");
  form.set("format", "คลิปสั้น");
  form.set("scopeKeyword", "nvidia");
  form.set("scopeDays", "7");
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

/** Run the action, capturing the redirect target instead of navigating. */
async function runAction(actions, form, calls) {
  try {
    await actions.generateContentAction(form);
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
    await runAction(actions, contentForm(), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("Editor"));
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.equal(calls.reserved, 0);
    // Denied viewers return to the scope — no draft params, no error page.
    assert.ok(calls.redirect && calls.redirect.startsWith("/live/ideas?"));
    assert.ok(!calls.redirect.includes("style="));
  }));

test("exhausted quota shows a clear message and never generates", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 0 });
    await runAction(actions, contentForm(), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.ok(calls.toasts[0].message.includes("โควตา AI รายเดือนหมดแล้ว (20 ครั้ง/เดือน)"));
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 0);
  }));

test("successful LLM generation saves, counts quota, and redirects to the draft", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20, genSource: "llm" });
    await runAction(actions, contentForm(), calls);
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.saved[0].scopeKey, "item:mock-1|style:sales|format:คลิปสั้น");
    assert.deepEqual(calls.saved[0].draft, { draft: "DRAFT-TEXT" });
    assert.equal(calls.saved[0].meta.mode, "owner");
    assert.equal(calls.saved[0].meta.provider, "gemini");
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 0);
    assert.ok(calls.toasts[0].message.includes("เหลือโควตา 19/20"));
    assert.ok(calls.redirect.includes("item=mock-1"));
    assert.ok(calls.redirect.includes("style=sales"));
    assert.ok(calls.redirect.includes(`format=${encodeURIComponent("คลิปสั้น")}`));
  }));

test("saved business profile is passed into the content provider input", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ profile: SAMPLE_PROFILE });
    await runAction(actions, contentForm(), calls);
    assert.equal(calls.generated, 1);
    assert.deepEqual(calls.contentInput.profile, SAMPLE_PROFILE);
    assert.equal(calls.contentInput.item.id, "mock-1");
    // No saved profile stays a null context rather than crashing generation.
    const empty = loadActions({ profile: null });
    await runAction(empty.actions, contentForm(), empty.calls);
    assert.equal(empty.calls.contentInput.profile, null);
  }));

test("fallback draft saves without counting quota", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20, genSource: "fallback" });
    await runAction(actions, contentForm(), calls);
    assert.equal(calls.generated, 1);
    assert.equal(calls.saved.length, 1);
    assert.equal(calls.reserved, 1);
    assert.equal(calls.refunded, 1);
    assert.equal(calls.toasts[0].kind, "info");
    assert.ok(calls.toasts[0].message.includes("ไม่คิดโควตา"));
    assert.ok(calls.redirect.includes("item=mock-1"));
  }));

test("invalid style or format is rejected before generation", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const { actions, calls } = loadActions({ remaining: 20 });
    await runAction(actions, contentForm({ style: "unknown" }), calls);
    assert.equal(calls.toasts.length, 1);
    assert.equal(calls.toasts[0].kind, "error");
    assert.equal(calls.generated, 0);
    assert.equal(calls.saved.length, 0);
    assert.ok(!calls.redirect.includes("style="));
  }));
