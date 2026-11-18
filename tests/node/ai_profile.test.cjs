// Task-7 Business Profile prompt wiring: optional profile on the three prompt
// builders (byte-identical when absent), profileBlock budget cap, and the SWOT
// generator (fixture / llm / grounded fallback + 429/503 retry). Fixtures +
// local adapters only, never Supabase or the network. Viewer/permission gates
// are NOT tested here (page task covers them).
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

function loadFixtures() {
  return loadTs(resolveApp("lib/mock/fixtures.ts"), {});
}

function sampleSummaryInput() {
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

function samplePlanInput() {
  return {
    product: "ร้านกาแฟสเปเชียลตี้",
    audience: "คนทำงานวัย 25-35 ปี",
    goal: "เพิ่มลูกค้าประจำ",
  };
}

function sampleSwot() {
  return {
    strengths: ["จ1", "จ2", "จ3"],
    weaknesses: ["อ1", "อ2", "อ3"],
    opportunities: ["โ1", "โ2", "โ3"],
    threats: ["อป1", "อป2", "อป3"],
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

/** Prompt text + generation config captured from the stubbed Gemini fetch body. */
function captureFetch(replyText, calls) {
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: replyText }] } }] }),
    };
  };
}

function promptOf(call) {
  return JSON.parse(call.options.body).contents[0].parts[0].text;
}

function configOf(call) {
  return JSON.parse(call.options.body).generationConfig;
}

/* Pre-change prompt shapes: null-profile output must stay byte-identical. */
const SNAPSHOT_SUMMARIZE = [
  "สรุปภาพรวมโซเชียลต่อไปนี้เป็นภาษาไทย ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่น:",
  '{"issues": ["ประเด็นเด่น 3 ข้อ"], "risks": ["ความเสี่ยง 3 ข้อ"], "suggestions": ["ควรทำอะไรต่อ 3 ข้อ"]}',
  "",
  "รายการเด่น:",
  "1. Nvidia ร่วงระนาว (แหล่ง: gnews, คีย์เวิร์ด: nvidia, reach: 9000)",
  "2. เอเจนซี AI SEO (แหล่ง: gnews, คีย์เวิร์ด: SEO, reach: 5000)",
  "3. ขายสเปกคอม (แหล่ง: fbads, คีย์เวิร์ด: Nvidia, reach: 1000)",
  "",
  "คำยอดนิยม: nvidia (9), seo (4)",
].join("\n");

const SNAPSHOT_CONTENT = [
  "เขียนดราฟต์คอนเทนต์ภาษาไทยจากข่าวต่อไปนี้ ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่น:",
  '{"draft": "ดราฟต์คอนเทนต์ฉบับเต็ม"}',
  "",
  "หัวข้อ: Nvidia ร่วงระนาว",
  "แหล่ง: gnews · คีย์เวิร์ด: nvidia",
  "สไตล์: น้ำเสียงชวนซื้อ เน้นประโยชน์และความคุ้มค่า ปิดด้วยคำชวนตัดสินใจ",
  "รูปแบบ: สคริปต์คลิปสั้น: เปิดด้วย hook 1 บรรทัด ตามด้วยประเด็นสั้นๆ 3 ข้อ ปิดด้วย CTA 1 บรรทัด",
  "เงื่อนไข: อ้างอิงเฉพาะประเด็นจากหัวข้อที่ให้ ห้ามแต่งข้อเท็จจริงเพิ่ม",
].join("\n");

const SNAPSHOT_PLAN_STRATEGY = [
  "วางแผนคอนเทนต์ภาษาไทยจากบรีฟต่อไปนี้ ตอบเป็น JSON เท่านั้น ห้ามมีข้อความอื่น:",
  '{"strategy": {"summary": "กลยุทธ์ 1 ย่อหน้า", "angles": ["มุมสื่อสาร 3 ข้อ"]}}',
  "",
  "บรีฟ:",
  "สินค้า/บริการ: ร้านกาแฟสเปเชียลตี้",
  "กลุ่มเป้าหมาย: คนทำงานวัย 25-35 ปี",
  "เป้าหมาย: เพิ่มลูกค้าประจำ",
].join("\n");

test("null-profile summarize prompt is byte-identical to the pre-change shape", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    const provider = loadProvider();
    const reply = JSON.stringify({ issues: ["ป1"], risks: ["ส1"], suggestions: ["ท1"] });
    for (const input of [sampleSummaryInput(), { ...sampleSummaryInput(), profile: null }]) {
      const calls = [];
      captureFetch(reply, calls);
      const { conclusion, source } = await provider.summarizeWithSource(input);
      assert.equal(source, "llm");
      assert.ok(conclusion.issues.length > 0);
      assert.equal(calls.length, 1);
      assert.equal(promptOf(calls[0]), SNAPSHOT_SUMMARIZE);
    }
  }));

test("null-profile content prompt is byte-identical to the pre-change shape", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    const provider = loadProvider();
    for (const input of [{ item: sampleItem() }, { item: sampleItem(), profile: null }]) {
      const calls = [];
      captureFetch(JSON.stringify({ draft: "ดราฟต์จริง" }), calls);
      const { draft, source } = await provider.generateContentWithSource(input, "sales", "คลิปสั้น");
      assert.equal(source, "llm");
      assert.ok(draft.draft.length > 0);
      assert.equal(calls.length, 1);
      assert.equal(promptOf(calls[0]), SNAPSHOT_CONTENT);
    }
  }));

test("null-profile plan prompt is byte-identical to the pre-change shape", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    const provider = loadProvider();
    for (const input of [samplePlanInput(), { ...samplePlanInput(), profile: undefined }]) {
      const calls = [];
      captureFetch(
        JSON.stringify({ strategy: { summary: "รอบสอง", angles: ["มุมเดียว"] } }),
        calls,
      );
      const { plan, source } = await provider.generatePlanWithSource(input, "strategy");
      assert.equal(source, "llm");
      assert.ok(plan.strategy.summary.length > 0);
      assert.equal(calls.length, 1);
      assert.equal(promptOf(calls[0]), SNAPSHOT_PLAN_STRATEGY);
    }
  }));

test("profile present prepends the business block to all three prompts", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    const provider = loadProvider();
    const fixtures = loadFixtures();
    const profile = fixtures.MOCK_BUSINESS_PROFILE;
    const block = provider.profileBlock(profile);
    assert.ok(block.includes("ร้านกาแฟสเปเชียลตี้"));
    assert.ok(block.includes("คนทำงานวัย 25-35 ปี"));
    assert.ok(block.includes("เพิ่มลูกค้าประจำ"));
    assert.ok(block.includes("ร้านกาแฟเจ้าดังในย่าน"));
    assert.ok(block.includes("casual"));

    const summaryCalls = [];
    captureFetch(JSON.stringify({ issues: ["ป1"], risks: ["ส1"], suggestions: ["ท1"] }), summaryCalls);
    await provider.summarizeWithSource({ ...sampleSummaryInput(), profile });
    assert.equal(promptOf(summaryCalls[0]), `${block}\n\n${SNAPSHOT_SUMMARIZE}`);

    const contentCalls = [];
    captureFetch(JSON.stringify({ draft: "ดราฟต์จริง" }), contentCalls);
    await provider.generateContentWithSource({ item: sampleItem(), profile }, "sales", "คลิปสั้น");
    assert.equal(promptOf(contentCalls[0]), `${block}\n\n${SNAPSHOT_CONTENT}`);

    const planCalls = [];
    captureFetch(
      JSON.stringify({ strategy: { summary: "รอบสอง", angles: ["มุมเดียว"] } }),
      planCalls,
    );
    await provider.generatePlanWithSource({ ...samplePlanInput(), profile }, "strategy");
    assert.equal(promptOf(planCalls[0]), `${block}\n\n${SNAPSHOT_PLAN_STRATEGY}`);
  }));

test("empty/invalid profile is skipped, prompt stays byte-identical", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    const provider = loadProvider();
    const empty = { business_name: "", products: "", audience: "", goals: "" };
    assert.equal(provider.profileBlock(empty), "");
    assert.equal(provider.profileBlock(null), "");
    assert.equal(provider.profileBlock(undefined), "");
    const calls = [];
    captureFetch(JSON.stringify({ issues: ["ป1"], risks: ["ส1"], suggestions: ["ท1"] }), calls);
    await provider.summarizeWithSource({ ...sampleSummaryInput(), profile: empty });
    assert.equal(promptOf(calls[0]), SNAPSHOT_SUMMARIZE);
  }));

test("budget cap truncates the block with a marker", () =>
  withEnv({ APP_VARIANT: "prod" }, async () => {
    const provider = loadProvider();
    assert.equal(provider.PROFILE_BUDGET, 600);
    const profile = {
      business_name: "ร้านกาแฟ",
      products: `กาแฟ${"ก".repeat(2000)}`,
      audience: "คนทำงาน",
      goals: "เพิ่มยอดขาย",
    };
    const block = provider.profileBlock(profile);
    // Same truncation semantics as the store copy: head slice + marker suffix.
    const marker = "…[ตัดทอน]";
    assert.equal(block.length, provider.PROFILE_BUDGET - 1 + marker.length);
    assert.ok(block.endsWith(marker));
    assert.ok(block.includes("ร้านกาแฟ"));
    // A normal-size profile passes through untouched (no marker).
    const small = provider.profileBlock(loadFixtures().MOCK_BUSINESS_PROFILE);
    assert.ok(small.length < provider.PROFILE_BUDGET);
    assert.ok(!small.endsWith(marker));
  }));

test("mockup SWOT returns the fixture without fetch", () =>
  withEnv({ APP_VARIANT: "mockup", GEMINI_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("must not fetch in mockup");
    };
    const provider = loadProvider();
    const fixtures = loadFixtures();
    const { swot, source } = await provider.generateSwotWithSource(sampleSummaryInput());
    assert.equal(source, "fixture");
    assert.deepEqual(swot, fixtures.MOCK_AI_SWOT);
    assert.ok(provider.isAiSwot(swot));
    assert.equal(await provider.generateSwot(sampleSummaryInput()), swot);
    assert.equal(fetched, false);
  }));

test("valid LLM SWOT JSON is parsed with the hardened envelope", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    const provider = loadProvider();
    const fixtures = loadFixtures();
    const calls = [];
    captureFetch(JSON.stringify(sampleSwot()), calls);
    const input = { ...sampleSummaryInput(), profile: fixtures.MOCK_BUSINESS_PROFILE };
    const { swot, source } = await provider.generateSwotWithSource(input);
    assert.equal(source, "llm");
    assert.deepEqual(swot, sampleSwot());
    assert.ok(provider.isAiSwot(swot));
    // Hardened pattern unchanged: server-only key, model, Thai UTF-8 JSON body.
    assert.ok(calls[0].url.includes("gemini-3.1-flash-lite"));
    assert.equal(calls[0].options.headers["X-goog-api-key"], "test-key");
    assert.equal(calls[0].options.headers["Content-Type"], "application/json");
    assert.deepEqual(configOf(calls[0]), {
      responseMimeType: "application/json",
      temperature: 0.4,
      maxOutputTokens: 1024,
    });
    // Profile is prepended and the prompt forbids inventing facts/figures.
    const text = promptOf(calls[0]);
    assert.ok(text.startsWith(provider.profileBlock(fixtures.MOCK_BUSINESS_PROFILE)));
    assert.ok(text.includes("ห้ามแต่งข้อเท็จจริง/ตัวเลขที่ไม่มีในข้อมูล"));
  }));

test("SWOT network failure falls back grounded in summary + profile", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    const provider = loadProvider();
    const fixtures = loadFixtures();
    const input = { ...sampleSummaryInput(), profile: fixtures.MOCK_BUSINESS_PROFILE };
    const { swot, source } = await provider.generateSwotWithSource(input);
    assert.equal(source, "fallback");
    assert.ok(provider.isAiSwot(swot));
    for (const key of ["strengths", "weaknesses", "opportunities", "threats"]) {
      assert.equal(swot[key].length, 3);
      for (const bullet of swot[key]) assert.ok(bullet.trim().length > 0, key);
    }
    // Grounded: top item title, top term, and business product appear.
    const joined = [...swot.strengths, ...swot.weaknesses, ...swot.opportunities, ...swot.threats].join("\n");
    assert.ok(joined.includes("Nvidia ร่วงระนาว"));
    assert.ok(joined.includes("nvidia"));
    assert.ok(joined.includes("ร้านกาแฟสเปเชียลตี้ใจกลางเมือง"));
  }));

test("SWOT fallback on empty input never throws and never returns empty", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: undefined }, async () => {
    const provider = loadProvider();
    const swot = provider.fallbackSwot({ items: [], topTerms: [] });
    assert.ok(provider.isAiSwot(swot));
    const empty = provider.fallbackSwot({ items: [], topTerms: [], profile: null });
    assert.ok(provider.isAiSwot(empty));
    const direct = await provider.generateSwot({ items: [], topTerms: [] });
    assert.ok(provider.isAiSwot(direct));
  }));

test("SWOT unparseable LLM output falls back to rule-based content", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }),
    });
    const provider = loadProvider();
    const { swot, source } = await provider.generateSwotWithSource(sampleSummaryInput());
    assert.equal(source, "fallback");
    assert.ok(provider.isAiSwot(swot));
    assert.ok(swot.strengths.join("\n").includes("Nvidia ร่วงระนาว"));
  }));

test("SWOT 429/503 retries once, then succeeds", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 429 };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify(sampleSwot()) }] } }],
        }),
      };
    };
    const provider = loadProvider();
    const { swot, source } = await provider.generateSwotWithSource(sampleSummaryInput());
    assert.equal(source, "llm");
    assert.deepEqual(swot, sampleSwot());
    assert.equal(calls, 2);
  }));

test("SWOT persistent 503 exhausts the single retry then falls back", () =>
  withEnv({ APP_VARIANT: "prod", GEMINI_API_KEY: "test-key" }, async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return { ok: false, status: 503 };
    };
    const provider = loadProvider();
    const { swot, source } = await provider.generateSwotWithSource(sampleSummaryInput());
    assert.equal(source, "fallback");
    assert.ok(provider.isAiSwot(swot));
    assert.equal(calls, 2);
  }));
