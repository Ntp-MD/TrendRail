// Task-6 Business Profile: validation, permission/quota gates, mockup fixtures.
// Local adapters only — never Supabase, never the network.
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

function loadHelper() {
  // Pure module: no runtime imports, so no mocks needed.
  return loadTs(resolveApp("app/live/(shell)/settings/business-profile.ts"), {});
}

function loadProvider() {
  return loadTs(resolveApp("lib/ai/provider.ts"), {});
}

/** Real settings actions with local-adapter fakes (no Next, no Supabase). */
function loadSettingsActions({ deny = false, owner = true } = {}) {
  const calls = {
    toasts: [],
    revalidate: [],
    redirect: null,
    savedProfiles: [],
    savedQuotas: [],
    writeScopes: 0,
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
    "@/lib/data/jobs": {
      createCollectJob: async () => {
        throw new Error("business action must not queue collect jobs");
      },
    },
    "@/lib/log-event": { logEvent: () => {} },
    "@/lib/supabase/server": {
      supabaseAdmin: () => {
        throw new Error("settings action must not touch Supabase in tests");
      },
    },
    "@/lib/supabase/ssr": {
      createSupabaseServerClient: async () => {
        throw new Error("settings action must not touch Supabase in tests");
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
      writeScope: async () => {
        calls.writeScopes += 1;
        return { workspaceId: "ws-1", ownerId: "owner-1" };
      },
    },
    "@/lib/workspaces/context": {
      getWorkspaceContext: async () =>
        owner
          ? { enabled: true, workspace: { workspaceId: "ws-1", isOwner: true } }
          : { enabled: true, workspace: { workspaceId: "ws-1", isOwner: false } },
    },
    "@/lib/ai/store": {
      saveBusinessProfile: async (profile) => {
        calls.savedProfiles.push(profile);
      },
      saveQuotaBytes: async (maxBytes) => {
        calls.savedQuotas.push(maxBytes);
      },
    },
  };
  const actions = loadTs(resolveApp("app/live/(shell)/settings/actions.ts"), mocks);
  return { actions, calls };
}

/** Real store with the mockup variant: fixtures only, Supabase unreachable. */
function loadStoreMockup() {
  const mocks = {
    "@/lib/supabase/server": {
      supabaseAdmin: () => {
        throw new Error("store must not touch Supabase in mockup tests");
      },
    },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => "ws-1",
      writeScope: async () => ({ workspaceId: "ws-1", ownerId: "owner-1" }),
    },
    "@/lib/variant": {
      appVariant: () => "mockup",
      assertWritable: () => {
        throw new Error("mockup is read-only");
      },
    },
  };
  return loadTs(resolveApp("lib/ai/store.ts"), mocks);
}

function businessForm(overrides = {}) {
  const form = new FormData();
  form.set("business_name", "ร้านกาแฟสเปเชียลตี้");
  form.set("products", "ร้านกาแฟสเปเชียลตี้ใจกลางเมือง");
  form.set("audience", "คนทำงานวัย 25-35 ปี");
  form.set("goals", "เพิ่มลูกค้าประจำ");
  form.set("competitors", "");
  form.set("tone", "casual");
  for (const [key, value] of Object.entries(overrides)) form.set(key, value);
  return form;
}

/** Run the action, capturing the redirect target instead of navigating. */
async function runAction(fn, calls) {
  try {
    await fn();
  } catch (error) {
    if (error && typeof error === "object" && "__redirect" in error) {
      calls.redirect = error.__redirect;
      return;
    }
    throw error;
  }
}

/* ---------------- validation: rejects empty/all-blank ---------------- */

test("validation rejects empty and all-blank profiles with a clear Thai message", () => {
  const helper = loadHelper();
  for (const input of [
    {},
    { business_name: "", products: "", audience: "", goals: "" },
    { business_name: "  ", products: "   ", audience: "\n", goals: "\t" },
    { business_name: "ร้านกาแฟ", products: "  ", audience: "", goals: "" },
  ]) {
    const result = helper.validateBusinessProfile(input);
    assert.equal(result.ok, false);
    assert.ok(result.error.includes("อย่างน้อยหนึ่งข้อ"), `got: ${result.error}`);
  }
});

test("validation trims fields, defaults tone to casual, nulls empty competitors", () => {
  const helper = loadHelper();
  const result = helper.validateBusinessProfile({
    business_name: "  ร้านกาแฟ  ",
    products: "  กาแฟ  ",
    audience: "",
    goals: "",
    competitors: "   ",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.profile, {
    business_name: "ร้านกาแฟ",
    products: "กาแฟ",
    audience: "",
    goals: "",
    competitors: null,
    tone: "casual",
  });
});

test("validation accepts an optional market and caps it at 200 characters", () => {
  const helper = loadHelper();
  const result = helper.validateBusinessProfile({
    products: "Refill packaging",
    audience: "Hotels",
    market: "  Thailand  ",
  });
  assert.equal(result.ok, true);
  assert.equal(result.profile.market, "Thailand");
  assert.equal(
    helper.validateBusinessProfile({ products: "x", market: "x".repeat(201) }).ok,
    false,
  );
  assert.equal(
    helper.validateBusinessProfile({ products: "x", market: "x".repeat(200) }).ok,
    true,
  );
  const without = helper.validateBusinessProfile({ products: "x" });
  assert.equal("market" in without.profile, false);
});

test("validation rejects a bad tone but accepts the four content styles", () => {
  const helper = loadHelper();
  const bad = helper.validateBusinessProfile({ products: "กาแฟ", tone: "super-sales" });
  assert.equal(bad.ok, false);
  assert.ok(bad.error.includes("โทนเสียง"), `got: ${bad.error}`);
  for (const tone of ["formal", "casual", "sales", "storytelling"]) {
    const result = helper.validateBusinessProfile({ products: "กาแฟ", tone });
    assert.equal(result.ok, true);
    assert.equal(result.profile.tone, tone);
  }
  // Whitespace-padded valid tone still passes after trimming.
  const padded = helper.validateBusinessProfile({ products: "กาแฟ", tone: " sales " });
  assert.equal(padded.ok, true);
  assert.equal(padded.profile.tone, "sales");
});

test("validation enforces length caps (~200 name, ~500 fields) with boundary acceptance", () => {
  const helper = loadHelper();
  assert.equal(
    helper.validateBusinessProfile({ business_name: "x".repeat(201), products: "กาแฟ" }).ok,
    false,
  );
  assert.equal(
    helper.validateBusinessProfile({ products: "x".repeat(501) }).ok,
    false,
  );
  const atBoundary = helper.validateBusinessProfile({
    business_name: "x".repeat(200),
    products: "x".repeat(500),
  });
  assert.equal(atBoundary.ok, true);
});

test("validated profiles satisfy the store guard and tones match the content styles", () => {
  const helper = loadHelper();
  const provider = loadProvider();
  assert.deepEqual([...helper.BUSINESS_TONES], [...provider.CONTENT_STYLES]);
  const result = helper.validateBusinessProfile({
    business_name: "ร้านกาแฟ",
    products: "กาแฟ",
    audience: "คนทำงาน",
    goals: "ยอดขายเช้า",
    tone: "sales",
  });
  assert.equal(result.ok, true);
  assert.equal(provider.isBusinessProfile(result.profile), true);
  assert.equal("excluded_topics" in result.profile, false);
});

test("excluded_topics parse from comma/newline input, cap at 20 terms, and store as list", () => {
  const helper = loadHelper();
  const provider = loadProvider();
  const result = helper.validateBusinessProfile({
    products: "กาแฟ",
    excluded_topics: "casino, gambling\nenterprise software , , casino",
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.profile.excluded_topics, ["casino", "gambling", "enterprise software"]);
  assert.equal(provider.isBusinessProfile(result.profile), true);
  const capped = helper.validateBusinessProfile({
    products: "กาแฟ",
    excluded_topics: Array.from({ length: 30 }, (_, i) => `topic-${i}`).join(","),
  });
  assert.equal(capped.ok, true);
  assert.equal(capped.profile.excluded_topics.length, 20);
  const empty = helper.validateBusinessProfile({ products: "กาแฟ", excluded_topics: " , , " });
  assert.equal(empty.ok, true);
  assert.equal("excluded_topics" in empty.profile, false);
});

/* ---------------- quota parsing: min/empty handling ---------------- */

test("quota parse: empty means unlimited, minimum is 1 MB", () => {
  const helper = loadHelper();
  for (const raw of ["", "   ", null, undefined]) {
    assert.deepEqual(helper.parseQuotaMB(raw), { ok: true, maxBytes: null });
  }
  assert.deepEqual(helper.parseQuotaMB("1"), { ok: true, maxBytes: 1024 * 1024 });
  assert.deepEqual(helper.parseQuotaMB("100"), { ok: true, maxBytes: 100 * 1024 * 1024 });
  assert.deepEqual(helper.parseQuotaMB(" 50 "), { ok: true, maxBytes: 50 * 1024 * 1024 });
  for (const raw of ["0", "-5", "0.5", "abc", "NaN"]) {
    const result = helper.parseQuotaMB(raw);
    assert.equal(result.ok, false, `expected rejection for ${JSON.stringify(raw)}`);
    assert.ok(result.error.includes("1 MB"), `got: ${result.error}`);
  }
  assert.equal(helper.quotaBytesToMB(null), "");
  assert.equal(helper.quotaBytesToMB(100 * 1024 * 1024), "100");
});

/* ---------------- actions: viewer denied, zero writes ---------------- */

test("viewer business submit is denied with a Thai toast, never saves, never throws", async () => {
  const { actions, calls } = loadSettingsActions({ deny: true });
  await runAction(() => actions.saveBusinessProfileAction(businessForm()), calls);
  assert.equal(calls.redirect, null);
  assert.equal(calls.toasts.length, 1);
  assert.equal(calls.toasts[0].kind, "error");
  assert.ok(calls.toasts[0].message.includes("สิทธิ์ไม่พอ"), `got: ${calls.toasts[0].message}`);
  assert.deepEqual(calls.savedProfiles, []);
  assert.ok(calls.revalidate.some((args) => args[0] === "/live/settings"));
});

test("invalid business submit shows the validation message and saves nothing", async () => {
  const { actions, calls } = loadSettingsActions();
  await runAction(() => actions.saveBusinessProfileAction(businessForm({ products: "", audience: "", goals: "" })), calls);
  assert.equal(calls.redirect, null);
  assert.equal(calls.toasts.length, 1);
  assert.equal(calls.toasts[0].kind, "error");
  assert.ok(calls.toasts[0].message.includes("อย่างน้อยหนึ่งข้อ"));
  assert.deepEqual(calls.savedProfiles, []);
});

test("valid business submit saves the trimmed profile and toasts success in Thai", async () => {
  const { actions, calls } = loadSettingsActions();
  await runAction(
    () =>
      actions.saveBusinessProfileAction(
        businessForm({ business_name: "  ร้านกาแฟ  ", tone: "sales" }),
      ),
    calls,
  );
  assert.equal(calls.redirect, null);
  assert.equal(calls.savedProfiles.length, 1);
  assert.equal(calls.savedProfiles[0].business_name, "ร้านกาแฟ");
  assert.equal(calls.savedProfiles[0].tone, "sales");
  assert.equal(calls.toasts.length, 1);
  assert.equal(calls.toasts[0].message, "บันทึกข้อมูลธุรกิจแล้ว");
  assert.ok(calls.revalidate.some((args) => args[0] === "/live/settings"));
});

test("valid business submit carries the optional market", async () => {
  const { actions, calls } = loadSettingsActions();
  await runAction(
    () => actions.saveBusinessProfileAction(businessForm({ market: "Thailand" })),
    calls,
  );
  assert.equal(calls.savedProfiles.length, 1);
  assert.equal(calls.savedProfiles[0].market, "Thailand");
});

test("non-owner quota submit is denied with a Thai toast and zero writes", async () => {
  const { actions, calls } = loadSettingsActions({ owner: false });
  const form = new FormData();
  form.set("quota_mb", "100");
  await runAction(() => actions.saveQuotaAction(form), calls);
  assert.equal(calls.redirect, null);
  assert.equal(calls.toasts.length, 1);
  assert.equal(calls.toasts[0].kind, "error");
  assert.ok(calls.toasts[0].message.includes("เจ้าของ workspace"), `got: ${calls.toasts[0].message}`);
  assert.deepEqual(calls.savedQuotas, []);
});

test("owner quota submit saves bytes, empty clears to unlimited, bad input saves nothing", async () => {
  const { actions, calls } = loadSettingsActions({ owner: true });
  const mb100 = new FormData();
  mb100.set("quota_mb", "100");
  await runAction(() => actions.saveQuotaAction(mb100), calls);
  assert.deepEqual(calls.savedQuotas, [100 * 1024 * 1024]);
  assert.equal(calls.toasts.at(-1).message, "บันทึกเพดานโควตาแล้ว");

  const empty = new FormData();
  empty.set("quota_mb", "");
  await runAction(() => actions.saveQuotaAction(empty), calls);
  assert.deepEqual(calls.savedQuotas, [100 * 1024 * 1024, null]);
  assert.ok(calls.toasts.at(-1).message.includes("ไม่จำกัด"));

  const bad = new FormData();
  bad.set("quota_mb", "abc");
  await runAction(() => actions.saveQuotaAction(bad), calls);
  assert.equal(calls.savedQuotas.length, 2);
  assert.equal(calls.toasts.at(-1).kind, "error");

  const zero = new FormData();
  zero.set("quota_mb", "0");
  await runAction(() => actions.saveQuotaAction(zero), calls);
  assert.equal(calls.savedQuotas.length, 2);
  assert.equal(calls.toasts.at(-1).kind, "error");
});

/* ---------------- mockup fixtures: deterministic, no writes ---------------- */

test("mockup returns the fixed business fixture deterministically, writes are no-ops", async () => {
  process.env.APP_VARIANT = "mockup";
  try {
    const first = loadStoreMockup();
    const second = loadStoreMockup();
    const a = await first.getBusinessProfile();
    const b = await second.getBusinessProfile();
    assert.deepEqual(a, b);
    assert.ok(a && a.business_name.length > 0);
    // The read returns a copy: mutating one result must not affect the next.
    a.business_name = "MUTATED";
    const c = await first.getBusinessProfile();
    assert.notEqual(c.business_name, "MUTATED");

    const quotaA = await first.getQuotaBytes();
    const quotaB = await second.getQuotaBytes();
    assert.equal(quotaA, 100 * 1024 * 1024);
    assert.equal(quotaB, quotaA);

    // Mockup saves never write and never throw.
    await first.saveBusinessProfile(b);
    await first.saveQuotaBytes(1024 * 1024);
    await first.saveQuotaBytes(null);

    // Kind constants and the prompt block stay coherent with the fixture.
    assert.equal(first.PROFILE_KIND, "profile");
    assert.equal(first.QUOTA_KIND, "quota");
    assert.equal(first.SWOT_KIND, "swot");
    assert.ok(first.profileBlock(b).includes("ธุรกิจ"));

    const fixtures = loadTs(resolveApp("lib/mock/fixtures.ts"), {});
    assert.deepEqual(fixtures.MOCK_BUSINESS_PROFILE, b);
    assert.deepEqual(fixtures.MOCK_QUOTA, { maxBytes: 100 * 1024 * 1024 });
  } finally {
    delete process.env.APP_VARIANT;
  }
});

/* ---------------- static wiring: section, nudge, owner gate ---------------- */

test("settings page wires the business section, form, and empty-state nudge", () => {
  const page = fs.readFileSync(
    resolveApp("app/live/(shell)/settings/page.tsx"),
    "utf8",
  );
  assert.ok(page.includes('section === "business"'));
  assert.ok(page.includes("saveBusinessProfileAction"));
  assert.ok(page.includes('name="business_name"'));
  assert.ok(page.includes('name="tone"'));
  assert.ok(page.includes("AI จะเก่งขึ้นมากถ้าบอกมันว่าคุณขายอะไร"));
  assert.ok(page.includes("อัปเดตล่าสุด"));
});

test("business-profile copy states external AI processing in both languages", () => {
  const page = fs.readFileSync(resolveApp("app/live/(shell)/settings/page.tsx"), "utf8");
  // The false claim that profile data is never sent anywhere is gone.
  assert.ok(!page.includes("ไม่ถูกส่งออกไปไหน"));
  const i18n = loadTs(resolveApp("lib/i18n.ts"), {});
  const sources = [...page.matchAll(/<T th="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(sources.length > 0);
  for (const source of sources) {
    assert.match(source, /\p{Script=Thai}/u);
    assert.ok(Object.hasOwn(i18n.EN, source), `EN mapping missing for ${source}`);
    assert.notEqual(i18n.tr("en", source), source);
  }
  const external = sources.find((source) => source.includes("Google Gemini"));
  assert.ok(external, "profile note must name the external AI provider");
  assert.ok(i18n.tr("en", external).includes("Google Gemini"));
});

test("workspace admin gates the quota setter on isOwner with a read-only cap", () => {
  const admin = fs.readFileSync(resolveApp("components/live/workspace-admin.tsx"), "utf8");
  assert.ok(admin.includes("workspace.isOwner"));
  assert.ok(admin.includes('name="quota_mb"'));
  assert.ok(admin.includes("saveQuotaAction"));
  assert.ok(admin.includes("ไม่จำกัด"));
});
