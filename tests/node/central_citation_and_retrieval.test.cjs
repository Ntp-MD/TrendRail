// Focused checks for inline [n] citation alignment to receipt.sources
// indices, single-domain high-consensus labelling, broad-overview Thai
// patterns, and generic filler stopwords in weak-hit filtering. Offline:
// search, LLM, quota, and Supabase are all injected mocks, following
// central_free_chat / central_query_expansion.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const CHAT_NOW = new Date("2026-12-11T09:00:00.000Z");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(ROOT, relativePath);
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
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      return load(base.endsWith(".ts") ? path.relative(ROOT, base) : `${path.relative(ROOT, base)}.ts`, mocks);
    }
    if (id.startsWith("@/")) {
      return load(path.join("apps/web", id.slice(2)) + ".ts", mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const mockState = {
  searchCalls: [],
  llmCalls: [],
  reserveCalls: [],
  searchImpl: async () => [],
  llmImpl: async () => ({ ok: true, text: "ok", provider: "gemini", model: "x" }),
  reserveImpl: async () => true,
};

function resetMocks() {
  mockState.searchCalls = [];
  mockState.llmCalls = [];
  mockState.reserveCalls = [];
  mockState.searchImpl = async () => [];
  mockState.llmImpl = async () => ({ ok: true, text: "ok", provider: "gemini", model: "x" });
  mockState.reserveImpl = async () => true;
}

const fakeSupabaseClient = {
  from() {
    const builder = {
      select: () => builder,
      in: () => builder,
      eq: () => builder,
      order: () => builder,
      limit: () => builder,
      then: (resolve) => resolve({ data: [], error: null }),
    };
    return builder;
  },
};

const freeChatMocks = {
  "@/lib/supabase/server": { supabaseAdmin: () => fakeSupabaseClient },
  "@/lib/central-rag/search": {
    searchCentralKnowledge: async (query, options) => {
      mockState.searchCalls.push([query, options]);
      return mockState.searchImpl(query, options);
    },
  },
  "@/lib/ai/adapters/server": {
    callServerLlm: async (prompt, options) => {
      mockState.llmCalls.push([prompt, options]);
      return mockState.llmImpl(prompt, options);
    },
    callServerLlmStream: async () => ({ ok: false }),
  },
  "@/lib/rail/guest-quota": {
    hashGuestIp: (ip) => `hashed:${ip}`,
    guestQuotaDay: () => "2026-12-10",
    reserveGuestQuota: async (ipHash, day, limit) => {
      mockState.reserveCalls.push([ipHash, day, limit]);
      return mockState.reserveImpl(ipHash, day, limit);
    },
  },
  "@/lib/rail/rate-limit": {
    clientIpKey: (headers) =>
      headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown",
  },
};

const freeChat = load("apps/web/lib/central-rag/free-chat.ts", freeChatMocks);

function chatRequest(body) {
  return new Request("http://localhost:3000/api/central/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9" },
    body: JSON.stringify(body),
  });
}

function result(over = {}) {
  return {
    id: uuid(801),
    cluster_key: "alpha-cluster",
    title: "Alpha cluster title",
    summary: "Alpha summary about short video budgets",
    lane: "media",
    confidence_tier: "high_consensus",
    source_count: 2,
    has_tier1_authority: true,
    is_evergreen: false,
    sources: [
      {
        title: "Alpha: first",
        url: "https://alpha.example.com/first",
        source_domain: "alpha.example.com",
        source_tier: 1,
        published_at: "2026-12-10T09:00:00.000Z",
      },
      {
        title: "Beta: second",
        url: "https://beta.example.com/second",
        source_domain: "beta.example.com",
        source_tier: 2,
        published_at: "2026-12-10T08:00:00.000Z",
      },
    ],
    published_at: "2026-12-10T09:00:00.000Z",
    semantic_score: 0.9,
    freshness_weight: 1,
    final_score: 0.9,
    kind: "promoted",
    label: "Verified Market Consensus",
    is_emerging: false,
    ...over,
  };
}

// ------------------------------------------ citation alignment to receipt

test("LLM prompt tags evidence with exact receipt indices [1][2] then [3], never renumbered", async () => {
  resetMocks();
  const second = result({
    id: uuid(802),
    cluster_key: "gamma-cluster",
    title: "Gamma cluster title",
    summary: "Gamma summary about consumer spending",
    sources: [
      {
        title: "Gamma: third",
        url: "https://gamma.example.com/third",
        source_domain: "gamma.example.com",
        source_tier: 2,
        published_at: "2026-12-10T07:00:00.000Z",
      },
    ],
  });
  mockState.searchImpl = async () => [result(), second];

  const res = await freeChat.handleFreeChatRequest(
    chatRequest({ message: "ถามเรื่องวิดีโอสั้น", lang: "th" }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  // Receipt order is source order: alpha=1, beta=2, gamma=3.
  assert.deepEqual(
    body.receipt.sources.map((source) => source.url),
    [
      "https://alpha.example.com/first",
      "https://beta.example.com/second",
      "https://gamma.example.com/third",
    ],
  );
  assert.equal(mockState.llmCalls.length, 1);
  const prompt = mockState.llmCalls[0][0];
  assert.match(prompt, /^- \[1\]\[2\] Alpha cluster title/m, prompt);
  assert.match(prompt, /^- \[3\] Gamma cluster title/m, prompt);
  assert.ok(!/^- \[1\] Gamma/m.test(prompt), "second cluster must not be renumbered to [1]");
  assert.ok(!/^- \[2\] Gamma/m.test(prompt), "second cluster must not be renumbered to [2]");
  assert.ok(!prompt.includes("https://"), "prompt must contain no URL");

  // Hygiene instructions (Thai): exact indices, never renumber, no meta
  // phrasing, in negated form.
  assert.match(prompt, /เลขในวงเล็บเหลี่ยมที่แสดงข้างรายการ/);
  assert.ok(prompt.includes("ห้ามเปลี่ยนเลข"), prompt);
  assert.ok(prompt.includes("never renumber"), prompt);
  assert.ok(prompt.includes('ห้ามใช้วลี meta อย่าง "ในหลักฐานที่ให้มา"'), prompt);
  // No history yet: the repeated-greeting instruction stays out entirely.
  assert.ok(!prompt.includes("สวัสดี"), prompt);
});

test("LLM prompt omits repeated greeting only when history exists — สวัสดี instruction is conditional", async () => {
  resetMocks();
  mockState.searchImpl = async () => [result()];

  let res = await freeChat.handleFreeChatRequest(
    chatRequest({
      message: "ถามต่อเรื่องวิดีโอสั้น",
      lang: "th",
      history: [
        { role: "user", content: "สวัสดี" },
        { role: "assistant", content: "สวัสดีครับ ช่วยอะไรได้บ้าง" },
      ],
    }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  let prompt = mockState.llmCalls.at(-1)[0];
  assert.match(prompt, /ห้ามทักทายซ้ำว่า "สวัสดี"/, prompt);

  // English prompt carries the same exact-index / never-renumber wording.
  resetMocks();
  mockState.searchImpl = async () => [result()];
  res = await freeChat.handleFreeChatRequest(
    chatRequest({
      message: "Tell me about short video ads",
      lang: "en",
      history: [{ role: "user", content: "hello" }],
    }),
    { nowFn: () => CHAT_NOW },
  );
  assert.equal(res.status, 200);
  prompt = mockState.llmCalls.at(-1)[0];
  assert.match(prompt, /exact bracketed number\(s\) shown next to each item/);
  assert.ok(prompt.includes("never renumber them"), prompt);
  assert.ok(prompt.includes('"ในหลักฐานที่ให้มา"'), prompt);
  assert.match(prompt, /Do not repeat a greeting such as "สวัสดี"/, prompt);
  assert.match(prompt, /^- \[1\]\[2\] Alpha cluster title/m, prompt);
});

// --------------------------------- single-domain high consensus labelling

test("single-domain high_consensus uses official-authority label without changing tier", () => {
  const singleDomain = [
    result({
      sources: [
        {
          title: "Example: a",
          url: "https://example.com/a",
          source_domain: "example.com",
          source_tier: 1,
          published_at: null,
        },
        {
          title: "Example: b",
          url: "https://example.com/b",
          source_domain: "example.com",
          source_tier: 1,
          published_at: null,
        },
      ],
    }),
  ];
  const th = freeChat.buildConsensusReceipt(singleDomain, "th");
  assert.equal(th.confidenceTier, "high_consensus", "tier calculation unchanged");
  assert.equal(th.verifiedSourceCount, 2);
  assert.equal(th.label, "ข้อมูลอ้างอิงทางการ — แหล่งข้อมูลระดับสถาบัน");

  const en = freeChat.buildConsensusReceipt(singleDomain, "en");
  assert.equal(en.confidenceTier, "high_consensus");
  assert.equal(en.label, "Official authority source — institutional data");

  // Multi-domain high consensus keeps the multiple-independent-sources copy.
  const multiDomain = [
    result({
      sources: [
        {
          title: "Example: a",
          url: "https://example.com/a",
          source_domain: "example.com",
          source_tier: 1,
          published_at: null,
        },
        {
          title: "Example: b",
          url: "https://example.org/b",
          source_domain: "example.org",
          source_tier: 1,
          published_at: null,
        },
      ],
    }),
  ];
  assert.equal(
    freeChat.buildConsensusReceipt(multiDomain, "th").label,
    "ฉันทามติสูง — ยืนยันโดยหลายแหล่งอิสระ",
  );
  assert.equal(
    freeChat.buildConsensusReceipt(multiDomain, "en").label,
    "High consensus — verified by multiple independent sources",
  );

  // The override is high_consensus-only: corroborated keeps its own label.
  const corroborated = freeChat.buildConsensusReceipt(
    [result({ confidence_tier: "corroborated", sources: singleDomain[0].sources })],
    "th",
  );
  assert.equal(corroborated.confidenceTier, "corroborated");
  assert.equal(corroborated.label, "ยืนยันโดยหลายแหล่ง");
});

// ------------------------------------------------ broad overview patterns

test("isBroadOverviewQuery covers the new เทรนด์ตอนนี้ family and stays narrow elsewhere", () => {
  for (const pattern of [
    "เทรนด์ตอนนี้",
    "เทรนด์วันนี้",
    "เทรนด์ล่าสุด",
    "กระแสตอนนี้",
    "กระแสวันนี้",
    "เทรนด์ไทย",
  ]) {
    assert.equal(freeChat.isBroadOverviewQuery(pattern), true, pattern);
    assert.equal(
      freeChat.isBroadOverviewQuery(`${pattern}เป็นยังไงบ้าง`),
      true,
      `${pattern} in a sentence`,
    );
  }
  // Specific trend questions (with a topic between เทรนด์ and วันนี้) stay narrow.
  assert.equal(freeChat.isBroadOverviewQuery("เทรนด์วิดีโอสั้นวันนี้คืออะไร"), false);
  assert.equal(freeChat.isBroadOverviewQuery("ราคาทุเรียนบนดาวอังคาร"), false);
});

// ------------------------------------------- filler stopwords / TEN Bangkok

test("generic filler tokens no longer let an unrelated TEN Bangkok chunk pass via ไทย", () => {
  const tenBangkok = result({
    id: uuid(803),
    cluster_key: "ten-bangkok-store",
    title: "TEN Bangkok opens new branch in Thailand",
    summary: "TEN Bangkok Thailand store opening news update Thailand retail expansion",
    confidence_tier: "emerging",
    kind: "emerging",
    is_emerging: true,
    semantic_score: 0.05,
    final_score: 0.05,
    sources: [
      {
        title: "TEN Bangkok: new branch",
        url: "https://example.com/ten-bangkok",
        source_domain: "example.com",
        source_tier: 2,
        published_at: null,
      },
    ],
  });

  // Concatenated and spaced filler-heavy Thai queries: ไทย / thailand /
  // ตอนนี้ / วันนี้ / ยังไง / บ้าง / ครับ / ช่วย / สรุป / หน่อย are stopwords,
  // and the remaining tokens (trend / เทรนด์) do not occur in the chunk.
  for (const query of [
    "เทรนด์ตอนนี้ในประเทศไทยเป็นยังไงบ้างครับ",
    "เทรนด์ ตอนนี้ ไทย เป็นยังไง บ้าง ครับ ช่วยสรุปหน่อย",
    "ไทยวันนี้เป็นยังไงบ้างค่ะ",
  ]) {
    assert.equal(freeChat.hasDirectQueryMatch(query, tenBangkok), false, query);
    assert.deepEqual(freeChat.filterWeakCentralResults(query, [tenBangkok]), [], query);
  }

  // A stopword-only query does not pass verbatim against a Thai chunk either.
  const thaiTen = {
    ...tenBangkok,
    title: "TEN Bangkok เปิดสาขาใหม่ในประเทศไทย",
    summary: "ข่าวเปิดสาขาใหม่ Bangkok Thailand",
  };
  assert.equal(freeChat.hasDirectQueryMatch("ไทย", thaiTen), false);

  // Macro/marketing queries still match via their distinctive expanded
  // tokens (market / marketing / inflation / consumer / purchasing).
  const inflationChunk = {
    ...tenBangkok,
    id: uuid(804),
    cluster_key: "thailand-inflation-outlook",
    title: "Thailand inflation and consumer spending outlook",
    summary:
      "World Bank Thailand inflation consumer prices purchasing power consumer spending " +
      "GDP growth economy Thailand market marketing outlook for this year",
    semantic_score: 0.169,
    final_score: 0.169,
  };
  const macroQuery = "สรุปสัญญาณตลาดไทยและกำลังซื้อปีนี้";
  assert.equal(freeChat.hasDirectQueryMatch(macroQuery, inflationChunk), true);
  assert.deepEqual(freeChat.filterWeakCentralResults(macroQuery, [inflationChunk]), [
    inflationChunk,
  ]);
});

// ---------------------------------------------------------------- source pins

test("free-chat source pins indexByUrl, single-domain guard, broad patterns, and stopwords", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/central-rag/free-chat.ts"), "utf8");
  assert.ok(src.includes("indexByUrl"), "receipt index map must be named indexByUrl");
  assert.ok(src.includes("uniqueDomains.size === 1"), "single-domain guard must be explicit");
  assert.ok(src.includes("uniqueDomains.size >= 2"), "multi-domain branch must be explicit");
  assert.ok(src.includes("ข้อมูลอ้างอิงทางการ — แหล่งข้อมูลระดับสถาบัน"));
  assert.ok(src.includes("Official authority source — institutional data"));
  assert.ok(src.includes("ฉันทามติสูง — ยืนยันโดยหลายแหล่งอิสระ"));
  for (const pattern of [
    "เทรนด์ตอนนี้",
    "เทรนด์วันนี้",
    "เทรนด์ล่าสุด",
    "กระแสตอนนี้",
    "กระแสวันนี้",
    "เทรนด์ไทย",
  ]) {
    assert.ok(src.includes(`"${pattern}"`), `broad pattern missing: ${pattern}`);
  }
  for (const token of [
    "ไทย",
    "thailand",
    "thai",
    "ตอนนี้",
    "ปีนี้",
    "ช่วงนี้",
    "วันนี้",
    "ยังไง",
    "อย่างไร",
    "แบบไหน",
    "อะไร",
    "ควร",
    "ช่วย",
    "สรุป",
    "วิเคราะห์",
    "บ้าง",
    "หน่อย",
    "ครับ",
    "ค่ะ",
  ]) {
    assert.ok(src.includes(`"${token}"`), `stopword missing: ${token}`);
  }
});
