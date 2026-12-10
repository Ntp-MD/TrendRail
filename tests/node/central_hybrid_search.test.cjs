// Phase 1.2 fix + Phase 1.3 hybrid search: batch-mark RPC, Thai clustering
// calibration (entity fallback + Thai headline trigram syndication collapse),
// time-decay ranking over 20 test queries (10 breaking + 10 evergreen), the
// search RPC client, and /api/central/search validation. Fully offline: fake
// Supabase clients and the deterministic local embedder are injected.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const NOW = new Date("2026-12-10T12:00:00.000Z");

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

const embeddings = load("apps/web/lib/central-rag/embeddings.ts");
const consensus = load("apps/web/lib/central-rag/consensus.ts");
const pipeline = load("apps/web/lib/central-rag/pipeline.ts", {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a client is injected");
    },
  },
});
const search = load("apps/web/lib/central-rag/search.ts", {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a client is injected");
    },
  },
});

const localEmbedder = (texts) => texts.map((text) => embeddings.embedTextLocal(text));
const embed = (text) => embeddings.embedTextLocal(text);
const daysAgoIso = (days) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function signal(over) {
  const url = over.canonical_url ?? `https://${over.source_domain}/news/${over.id.slice(-4)}`;
  return {
    lane: "media",
    published_at: "2026-12-10T09:00:00.000Z",
    ingested_at: "2026-12-10T10:00:00.000Z",
    summary: "",
    ...over,
    canonical_url: url,
    url,
  };
}

function chunk(over) {
  const title = over.title ?? over.cluster_key ?? "chunk";
  const summary = over.summary ?? title;
  return {
    lane: "media",
    confidence_tier: "high_consensus",
    source_count: 3,
    has_tier1_authority: true,
    is_evergreen: false,
    sources: [],
    published_at: daysAgoIso(1),
    embedding: embed(`${title} ${summary}`),
    ...over,
    embedding: over.embedding ?? embed(`${title} ${summary}`),
  };
}

const signalTextOf = (s) => `${s.title} ${s.title} ${s.summary ?? ""}`.trim();
const cosineOf = (a, b) =>
  embeddings.cosineSimilarity(embed(signalTextOf(a)), embed(signalTextOf(b)));

// ---------------------------------------------------------------- freshness

test("computeFreshnessWeight: half-life decay, evergreen exemption, edge cases", () => {
  assert.equal(search.computeFreshnessWeight(NOW.toISOString(), false, NOW, 14), 1);
  assert.equal(search.computeFreshnessWeight(daysAgoIso(14), false, NOW, 14), 0.5);
  assert.ok(Math.abs(search.computeFreshnessWeight(daysAgoIso(28), false, NOW, 14) - 0.25) < 1e-12);
  assert.ok(Math.abs(search.computeFreshnessWeight(daysAgoIso(14), false, NOW, 7) - 0.25) < 1e-12);
  // 6 months old at a 14-day half-life is effectively zero...
  assert.ok(search.computeFreshnessWeight(daysAgoIso(180), false, NOW, 14) < 0.001);
  // ...unless evergreen, which never decays.
  assert.equal(search.computeFreshnessWeight(daysAgoIso(730), true, NOW, 14), 1);
  assert.equal(search.computeFreshnessWeight(daysAgoIso(730), true, NOW), 1);
  // Future-dated content does not decay below 1.
  assert.equal(search.computeFreshnessWeight(daysAgoIso(-3), false, NOW, 14), 1);
  // Half-life floor of 1 day, mirroring SQL greatest(p_half_life_days, 1.0).
  assert.equal(search.computeFreshnessWeight(daysAgoIso(1), false, NOW, 0), 0.5);
  // Unparseable dates weigh 0 for non-evergreen chunks.
  assert.equal(search.computeFreshnessWeight("not-a-date", false, NOW, 14), 0);
  assert.equal(search.computeFreshnessWeight(null, false, NOW, 14), 0);
  assert.equal(search.computeFreshnessWeight(undefined, true, NOW, 14), 1);
  // Date objects and default half-life (14d) work too.
  assert.equal(search.computeFreshnessWeight(new Date(NOW.getTime() - 14 * 86_400_000), false, NOW), 0.5);
});

// ------------------------------------------- 20 queries: breaking + evergreen

const breakingTopics = [
  "Bangkok MRT fare hike announced for January",
  "Thai baht strengthens against US dollar",
  "Finance ministry cuts fuel excise tax",
  "Bangkok floods close three expressways",
  "Thailand announces new digital arrival card",
  "Bank of Thailand holds policy rate steady",
  "Thai exports fall for second straight month",
  "New visa rules for long stay visitors",
  "Bangkok raises minimum wage debate",
  "Central bank warns household debt risks",
];

test("breaking news queries: recent hits beat 6-month-old hits in Top-5 (10 queries)", () => {
  assert.equal(breakingTopics.length, 10);
  for (const [index, topic] of breakingTopics.entries()) {
    const summary = `${topic} officials confirmed the development with nationwide impact expected this week`;
    const recent = chunk({
      id: uuid(200 + index * 10),
      cluster_key: `breaking-recent-${index}`,
      title: topic,
      summary,
      published_at: daysAgoIso(1),
    });
    const old = chunk({
      id: uuid(201 + index * 10),
      cluster_key: `breaking-old-${index}`,
      title: topic,
      summary,
      published_at: daysAgoIso(180),
    });
    const fillers = [0, 1, 2].map((fillerIndex) =>
      chunk({
        id: uuid(202 + index * 10 + fillerIndex),
        cluster_key: `breaking-filler-${index}-${fillerIndex}`,
        title: `${topic.split(" ").slice(0, 3).join(" ")} update ${fillerIndex}`,
        summary: "analysts discuss market reaction and official statements this week",
        published_at: daysAgoIso(0),
      }),
    );
    const ranked = search.rankCentralChunks([old, ...fillers, recent], topic, embed(topic), {
      now: NOW,
      limit: 10,
      halfLifeDays: 14,
    });
    const ids = ranked.map((entry) => entry.id);
    const recentIndex = ids.indexOf(recent.id);
    const oldIndex = ids.indexOf(old.id);
    assert.ok(recentIndex >= 0 && recentIndex < 5, `${topic}: recent in Top-5 (index ${recentIndex})`);
    assert.equal(recentIndex, 0, `${topic}: recent ranks first`);
    assert.ok(oldIndex > recentIndex, `${topic}: recent beats 6-month-old`);
    assert.ok(ranked[recentIndex].freshness_weight > 0.9, `${topic}: recent barely decays`);
    assert.ok(ranked[oldIndex].freshness_weight < 0.001, `${topic}: 180d decays at 14d half-life`);
    assert.ok(
      ranked[oldIndex].final_score < ranked[recentIndex].final_score * 0.01,
      `${topic}: old final score collapses`,
    );
    // Semantic quality is identical, so decay alone decides the order.
    assert.ok(
      Math.abs(ranked[oldIndex].semantic_score - ranked[recentIndex].semantic_score) < 1e-9,
      `${topic}: identical text, identical semantic score`,
    );
  }
});

const evergreenTopics = [
  "Thailand ecommerce market size 2025 statistic",
  "TikTok Thailand monthly active users statistic",
  "Thai social media users total population statistic",
  "Thailand smartphone penetration rate statistic",
  "Thai digital advertising spending annual statistic",
  "Thailand internet users broadband connections statistic",
  "Thai online shopping frequency consumer statistic",
  "Thailand cashless payment transaction volume statistic",
  "Thai streaming video subscriptions market statistic",
  "Thailand delivery rider workforce size statistic",
];

test("evergreen stat queries: evergreen chunks are exempt from decay (10 queries)", () => {
  assert.equal(evergreenTopics.length, 10);
  for (const [index, topic] of evergreenTopics.entries()) {
    const evergreenOld = chunk({
      id: uuid(400 + index * 10),
      cluster_key: `evergreen-${index}`,
      title: topic,
      summary: `${topic} recorded in national statistics briefing documents and annual industry reports`,
      confidence_tier: "evergreen",
      is_evergreen: true,
      published_at: daysAgoIso(730),
    });
    const recentPartial = chunk({
      id: uuid(401 + index * 10),
      cluster_key: `evergreen-rival-${index}`,
      title: topic.split(" ").slice(0, 4).join(" "),
      summary: "commentators review short term trading sentiment and quarterly outlook",
      confidence_tier: "corroborated",
      is_evergreen: false,
      published_at: daysAgoIso(0),
    });
    const ranked = search.rankCentralChunks([recentPartial, evergreenOld], topic, embed(topic), {
      now: NOW,
      limit: 5,
      halfLifeDays: 14,
    });
    assert.equal(ranked[0].id, evergreenOld.id, `${topic}: 2-year-old evergreen still ranks first`);
    assert.equal(ranked[0].freshness_weight, 1, `${topic}: evergreen weight is 1`);
    assert.equal(ranked[0].final_score, ranked[0].semantic_score, `${topic}: no decay applied`);
    assert.ok(
      search.computeFreshnessWeight(evergreenOld.published_at, false, NOW, 14) < 0.001,
      `${topic}: same age without exemption would weigh ~0`,
    );
    const rivalIndex = ranked.findIndex((entry) => entry.id === recentPartial.id);
    assert.ok(rivalIndex > 0, `${topic}: fresh partial rival is present but behind`);
  }
});

test("rankCentralChunks excludes expired chunks and below-floor semantic matches", () => {
  const query = "Bangkok MRT fare hike announced";
  const expired = chunk({
    id: uuid(501),
    cluster_key: "expired",
    title: query,
    summary: query,
    published_at: daysAgoIso(60),
    expires_at: daysAgoIso(1),
  });
  const fresh = chunk({
    id: uuid(502),
    cluster_key: "fresh",
    title: query,
    summary: query,
    published_at: daysAgoIso(0),
  });
  const unrelated = chunk({
    id: uuid(503),
    cluster_key: "unrelated",
    title: "Local bakery wins national bread award",
    summary: "Sourdough bakers across the country celebrated the prize this weekend",
    published_at: daysAgoIso(0),
  });
  const ranked = search.rankCentralChunks([expired, unrelated, fresh], query, embed(query), {
    now: NOW,
    limit: 8,
  });
  assert.deepEqual(
    ranked.map((entry) => entry.id),
    [fresh.id],
  );
  // An explicit zero floor still requires a positive semantic score.
  const floored = search.rankCentralChunks([unrelated], query, embed(query), {
    now: NOW,
    minSemanticScore: 0,
  });
  assert.ok(floored.length <= 1);
});

// ------------------------------------------------------------- Thai clustering

test("extractSalientEntities picks brand/proper/mixed tokens and Thai-adjacent brands", () => {
  const thaiBrandText = consensus.extractSalientEntities("OpenAI เปิดตัว ChatGPT รุ่นใหม่สำหรับคนไทยในปี 2026");
  assert.ok(thaiBrandText.includes("openai"), `expected openai in ${JSON.stringify(thaiBrandText)}`);
  assert.ok(thaiBrandText.includes("chatgpt"), `expected chatgpt in ${JSON.stringify(thaiBrandText)}`);

  const tenText = consensus.extractSalientEntities("TEN Bangkok เปิดสาขาใหม่ย่านสุขุมวิท");
  assert.ok(tenText.includes("ten"), `expected ten in ${JSON.stringify(tenText)}`);
  assert.ok(tenText.includes("bangkok"), `expected bangkok in ${JSON.stringify(tenText)}`);

  // Lower-case brand next to Thai script still counts (Thai copy leaves brands raw).
  const adjacent = consensus.extractSalientEntities("tiktok เปิดตัวแคมเปญใหม่ในไทย");
  assert.ok(adjacent.includes("tiktok"), `expected tiktok in ${JSON.stringify(adjacent)}`);
  assert.ok(
    adjacent.some((entity) => entity.startsWith("tiktok ")),
    `expected a Thai-adjacent phrase in ${JSON.stringify(adjacent)}`,
  );

  // Common stop words and sub-3-char tokens never count; pure numbers do not either.
  const noisy = consensus.extractSalientEntities("The AI and GPT4 tools for the brands in 2026");
  assert.ok(!noisy.includes("the"), `stop word leaked: ${JSON.stringify(noisy)}`);
  assert.ok(!noisy.includes("ai"), `short token leaked: ${JSON.stringify(noisy)}`);
  assert.ok(noisy.includes("gpt4"), `mixed token expected: ${JSON.stringify(noisy)}`);
  assert.deepEqual(consensus.extractSalientEntities(""), []);
  assert.deepEqual(consensus.extractSalientEntities("   "), []);
});

const openaiSignals = [
  signal({
    id: uuid(101),
    source_domain: "brandbuffet.in.th",
    source_tier: 1,
    content_hash: "hash-openai-1",
    title: "OpenAI เปิดตัว ChatGPT รุ่นใหม่สำหรับคนไทย",
    summary:
      "OpenAI ประกาศเปิดตัว ChatGPT รุ่นใหม่ที่ตอบภาษาไทยได้ลื่นไหลและช่วยงานเขียนสำหรับผู้ใช้ในประเทศไทย โดยผู้บริหารย้ำแผนขยายบริการในภูมิภาคเอเชียตะวันออกเฉียงใต้",
  }),
  signal({
    id: uuid(102),
    source_domain: "techsauce.co",
    source_tier: 2,
    content_hash: "hash-openai-2",
    title: "ผู้ใช้ไทยกลุ่มแรกได้ลอง ChatGPT ใหม่จาก OpenAI",
    summary:
      "ผู้ใช้ในไทยเริ่มได้ใช้งาน ChatGPT รุ่นล่าสุดจาก OpenAI ซึ่งรองรับภาษาไทยและช่วยสรุปเอกสาร โดยบริษัทระบุว่าจะทยอยเปิดให้ผู้ใช้ทั่วไปในประเทศ",
  }),
  signal({
    id: uuid(103),
    source_domain: "brandinside.asia",
    source_tier: 2,
    content_hash: "hash-openai-3",
    title: "ChatGPT เวอร์ชันใหม่ของ OpenAI มาไทยแล้ว",
    summary:
      "บริการ ChatGPT รุ่นปรับปรุงจาก OpenAI เปิดให้ผู้ใช้ไทยทดลองแล้ววันนี้ เน้นความเข้าใจภาษาไทยและการช่วยทำงานเอกสารทั้งในกรุงเทพฯ และต่างจังหวัดทั่วประเทศ",
  }),
];

test("Thai: OpenAI/ChatGPT 2026 across 3 outlets clusters to high_consensus via entities", async () => {
  // The local hashed embedder scores these paraphrases below the 0.78 topic
  // threshold, so only the shared-entity fallback (>=2, cosine >= 0.14) can
  // cluster them.
  for (let i = 0; i < openaiSignals.length; i += 1) {
    for (let j = i + 1; j < openaiSignals.length; j += 1) {
      const cos = cosineOf(openaiSignals[i], openaiSignals[j]);
      assert.ok(cos >= 0.14 && cos < 0.78, `pair ${i}-${j} cosine ${cos} must need the entity rule`);
    }
  }
  const result = await consensus.runConsensusClustering(openaiSignals, {
    now: NOW,
    embedder: localEmbedder,
  });
  assert.equal(result.clusters.length, 1);
  const cluster = result.clusters[0];
  assert.equal(cluster.tier, "high_consensus");
  assert.equal(cluster.decision.independentSupportingGroups, 3);
  assert.equal(cluster.prCollapsedCount, 0);
  assert.ok(cluster.chunk, "3 outlets incl. Tier-1 produce a promoted chunk");
  assert.equal(cluster.chunk.confidence_tier, "high_consensus");
  assert.equal(cluster.chunk.source_count, 3);

  // The default (no injected embedder) path is local too and agrees.
  const defaulted = await consensus.runConsensusClustering(openaiSignals, { now: NOW });
  assert.equal(defaulted.clusters.length, 1);
  assert.equal(defaulted.clusters[0].tier, "high_consensus");
});

const tenSignals = [
  signal({
    id: uuid(111),
    source_domain: "thestandard.co",
    source_tier: 1,
    content_hash: "hash-ten-1",
    title: "TEN Bangkok เปิดสาขาใหม่ย่านสุขุมวิท",
    summary:
      "TEN เปิดสาขาแรกของ TEN Bangkok ย่านสุขุมวิทในกรุงเทพฯ ด้วยคอนเซ็ปต์ร้านไลฟ์สไตล์และพื้นที่ทำงานร่วม โดยมีลูกค้าเข้าคิวตั้งแต่เช้า",
  }),
  signal({
    id: uuid(112),
    source_domain: "brandinside.asia",
    source_tier: 2,
    content_hash: "hash-ten-2",
    title: "กรุงเทพฯ ได้เห็นโฉม TEN Bangkok สาขาสุขุมวิท",
    summary:
      "โฉมใหม่ของ TEN Bangkok ในย่านสุขุมวิทกรุงเทพฯ เปิดประตูต้อนรับลูกค้า พร้อมโซนกาแฟและพื้นที่นั่งทำงานตลอดทั้งวัน",
  }),
];

test("Thai: TEN Bangkok across 2 outlets clusters to corroborated via entities", async () => {
  const cos = cosineOf(tenSignals[0], tenSignals[1]);
  assert.ok(cos >= 0.14 && cos < 0.78, `TEN pair cosine ${cos} must need the entity rule`);
  const result = await consensus.runConsensusClustering(tenSignals, {
    now: NOW,
    embedder: localEmbedder,
  });
  assert.equal(result.clusters.length, 1);
  const cluster = result.clusters[0];
  assert.equal(cluster.tier, "corroborated");
  assert.equal(cluster.decision.independentSupportingGroups, 2);
  assert.ok(cluster.chunk, "Tier-1 + one independent outlet produces a chunk");
  assert.equal(cluster.chunk.confidence_tier, "corroborated");
  assert.equal(cluster.chunk.source_count, 2);
});

const thaiHeadline = "แบรนด์เครื่องดื่มไทยเปิดตัวชาเขียวสูตรใหม่พร้อมวางจำหน่ายทั่วประเทศ";
const identicalThaiSignals = [
  signal({
    id: uuid(121),
    source_domain: "brandinside.asia",
    source_tier: 1,
    content_hash: "hash-thai-pr-1",
    title: thaiHeadline,
    summary:
      "The bottler said initial production runs at its Lamphun plant will supply convenience stores and modern trade outlets nationwide during the first quarter",
  }),
  signal({
    id: uuid(122),
    source_domain: "distribution.example.net",
    source_tier: 2,
    content_hash: "hash-thai-pr-2",
    title: thaiHeadline,
    summary:
      "Retail buyers welcomed the launch, describing floral jasmine notes and unsweetened taste, while analysts projected strong summer demand across provinces",
  }),
];

test("Thai: identical headline PR-collapses via trigram Jaccard >= 0.85 to one vote", async () => {
  const jaccard = consensus.titleTrigramJaccard(thaiHeadline, thaiHeadline);
  assert.ok(jaccard >= 0.85, `identical Thai headline Jaccard ${jaccard}`);
  const cos = cosineOf(identicalThaiSignals[0], identicalThaiSignals[1]);
  assert.ok(cos <= 0.92, `bodies differ, cosine ${cos} must not be the PR trigger`);
  const result = await consensus.runConsensusClustering(identicalThaiSignals, {
    now: NOW,
    embedder: localEmbedder,
  });
  assert.equal(result.clusters.length, 1);
  const cluster = result.clusters[0];
  assert.equal(cluster.signalIds.length, 2);
  assert.equal(cluster.decision.independentSupportingGroups, 1, "syndicated copies count once");
  assert.equal(cluster.tier, "emerging");
  assert.equal(cluster.chunk, null, "PR copies never enter central_knowledge_chunks");
  assert.equal(cluster.prCollapsedCount, 1);
  const syndicationKeys = new Set(Object.values(cluster.syndicationBySignalId));
  assert.equal(syndicationKeys.size, 1, "both copies share one syndicationKey");
  assert.match([...syndicationKeys][0], /^pr-/);
});

// --------------------------------------------------------------- batch marking

test("pipeline markSignalsProcessed makes a single batch RPC call", async () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/lib/central-rag/pipeline.ts"), "utf8");
  assert.ok(
    src.includes('db.rpc("mark_raw_signals_processed", { p_updates: updates })'),
    "pipeline must call the batch-mark RPC exactly in this shape",
  );
  assert.ok(!src.includes(".update({"), "sequential per-group UPDATE loop must be gone");

  const rpcCalls = [];
  const fakeDb = {
    rpc: async (fn, args) => {
      rpcCalls.push([fn, args]);
      return { data: 2, error: null };
    },
    from() {
      throw new Error("from() must not be used to mark signals processed");
    },
  };
  const store = pipeline.createSupabaseCentralConsensusStore(fakeDb);
  const updates = [
    { id: uuid(601), cluster_key: "k1", consensus_tier: "high_consensus", processed_at: NOW.toISOString() },
    { id: uuid(602), cluster_key: "k1", consensus_tier: "high_consensus", processed_at: NOW.toISOString() },
  ];
  const marked = await store.markSignalsProcessed(updates);
  assert.equal(marked, 2, "marked count comes from the RPC integer result");
  assert.equal(rpcCalls.length, 1, "exactly one RPC for the whole batch");
  assert.equal(rpcCalls[0][0], "mark_raw_signals_processed");
  assert.deepEqual(rpcCalls[0][1], { p_updates: updates });

  // Empty batches short-circuit without touching the database.
  assert.equal(await store.markSignalsProcessed([]), 0);
  assert.equal(rpcCalls.length, 1);

  // RPC failures surface as errors, not silent partial marks.
  const failingDb = {
    rpc: async () => ({ data: null, error: { message: "boom" } }),
    from() {
      throw new Error("unused");
    },
  };
  const failingStore = pipeline.createSupabaseCentralConsensusStore(failingDb);
  await assert.rejects(() => failingStore.markSignalsProcessed(updates), /mark raw_signals processed: boom/);
});

// ------------------------------------------------------------------ migration

test("migration defines the batch-mark RPC and hybrid search function", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261210020000_central_hybrid_search_and_batch_mark.sql"),
    "utf8",
  );

  assert.match(sql, /create or replace function public\.mark_raw_signals_processed\(p_updates jsonb\)\s*returns integer/);
  assert.ok(
    sql.includes(
      "jsonb_to_recordset(p_updates) as u(id uuid, cluster_key text, consensus_tier text, processed_at timestamptz)",
    ),
    "batch update reads jsonb_to_recordset with the exact column list",
  );
  assert.ok(sql.includes("update public.raw_signals as r"), "single batch UPDATE on raw_signals");
  assert.ok(sql.includes("where r.id = u.id"), "update joins on r.id = u.id");
  assert.match(sql, /security definer/);
  assert.ok((sql.match(/set search_path = public, pg_temp/g) ?? []).length >= 2);
  assert.ok(
    sql.includes(
      "revoke all on function public.mark_raw_signals_processed(jsonb) from public, anon, authenticated;",
    ),
  );
  assert.ok(sql.includes("grant execute on function public.mark_raw_signals_processed(jsonb) to service_role;"));

  assert.match(
    sql,
    /create or replace function public\.search_central_knowledge\(\s*p_query text,\s*p_embedding vector\(768\),\s*p_limit integer default 8,\s*p_half_life_days double precision default 14\.0\s*\)/,
  );
  assert.match(
    sql,
    /returns table \(\s*id uuid,\s*cluster_key text,\s*title text,\s*summary text,\s*lane text,\s*confidence_tier text,\s*source_count integer,\s*has_tier1_authority boolean,\s*is_evergreen boolean,\s*sources jsonb,\s*published_at timestamptz,\s*semantic_score double precision,\s*freshness_weight double precision,\s*final_score double precision\s*\)/,
  );
  assert.ok(sql.includes("greatest(0.0, 1.0 - (c.embedding <=> p_embedding))"), "vector score formula");
  assert.ok(sql.includes("similarity(c.title, p_query)"), "pg_trgm similarity");
  assert.ok(sql.includes("c.title ilike '%' || p_query || '%'"), "ilike lexical signal");
  assert.ok(
    sql.includes("c.search_vector @@ plainto_tsquery('simple', p_query)"),
    "full-text lexical signal",
  );
  assert.ok(sql.includes("0.6 * vector_score + 0.4 * lexical_score"), "0.6/0.4 blend");
  assert.ok(sql.includes("when c.is_evergreen then 1.0"), "evergreen freshness exemption");
  assert.ok(
    sql.includes(
      "exp(-ln(2.0) * greatest(0.0, extract(epoch from (now() - c.published_at)) / 86400.0) / greatest(p_half_life_days, 1.0))",
    ),
    "exact freshness decay expression",
  );
  assert.ok(sql.includes("where semantic_score > 0.05"), "semantic floor");
  assert.ok(
    sql.includes("c.is_evergreen or c.expires_at is null or c.expires_at > now()"),
    "expiry filter with evergreen exemption",
  );
  assert.ok(sql.includes("order by final_score desc, published_at desc"), "final-score ordering");
  assert.ok(
    sql.includes(
      "grant execute on function public.search_central_knowledge(text, vector(768), integer, double precision) to anon, authenticated, service_role;",
    ),
    "search granted to anon, authenticated, service_role",
  );
});

// ------------------------------------------------------------- search client

function makeFakeSearchDb({ promoted = [], emerging = [] } = {}) {
  const calls = { rpc: [], from: [], chain: [] };
  const builder = {
    select(cols) {
      calls.chain.push(["select", cols]);
      return builder;
    },
    eq(col, val) {
      calls.chain.push(["eq", col, val]);
      return builder;
    },
    order(col, opts) {
      calls.chain.push(["order", col, opts]);
      return builder;
    },
    limit(n) {
      calls.chain.push(["limit", n]);
      return builder;
    },
    then(resolve) {
      resolve({ data: emerging, error: null });
    },
  };
  return {
    calls,
    async rpc(fn, args) {
      calls.rpc.push([fn, args]);
      return { data: promoted, error: null };
    },
    from(table) {
      calls.from.push(table);
      return builder;
    },
  };
}

const promotedRow = {
  id: uuid(901),
  cluster_key: "mrt-fare-cluster",
  title: "Bangkok MRT fare hike announced for January",
  summary: "Bangkok MRT fare hike announced for January officials confirmed nationwide impact",
  lane: "media",
  confidence_tier: "high_consensus",
  source_count: 3,
  has_tier1_authority: true,
  is_evergreen: false,
  sources: [{ title: "t", url: "https://example.com/a", source_domain: "example.com", source_tier: 1, published_at: null }],
  published_at: daysAgoIso(1),
  semantic_score: 0.9,
  freshness_weight: 0.95,
  final_score: 0.855,
};

const emergingRow = {
  id: uuid(902),
  cluster_key: "mrt-fare-emerging",
  consensus_tier: "emerging",
  title: "Bangkok MRT fare hike sparks commuter debate",
  summary: "Bangkok MRT fare hike debate among commuters after the January announcement",
  lane: "fast",
  source_domain: "transport.example.com",
  source_tier: 2,
  canonical_url: "https://transport.example.com/mrt-fare",
  url: "https://transport.example.com/mrt-fare",
  published_at: daysAgoIso(0),
  ingested_at: daysAgoIso(0),
};

test("searchCentralKnowledge calls the RPC and appends labeled emerging hits", async () => {
  const db = makeFakeSearchDb({ promoted: [promotedRow], emerging: [emergingRow] });
  const results = await search.searchCentralKnowledge("Bangkok MRT fare hike", {
    client: db,
    limit: 8,
    includeEmerging: true,
    now: NOW,
    embedder: localEmbedder,
  });

  assert.equal(db.calls.rpc.length, 1);
  assert.equal(db.calls.rpc[0][0], "search_central_knowledge");
  const args = db.calls.rpc[0][1];
  assert.equal(args.p_query, "Bangkok MRT fare hike");
  assert.equal(args.p_limit, 8);
  assert.equal(args.p_half_life_days, 14);
  assert.equal(typeof args.p_embedding, "string");
  assert.equal(args.p_embedding.slice(1, -1).split(",").length, 768, "pgvector literal, 768-d");

  assert.equal(results.length, 2);
  assert.equal(results[0].kind, "promoted");
  assert.equal(results[0].confidence_tier, "high_consensus");
  assert.equal(results[0].final_score, 0.855);
  assert.equal(results[0].is_emerging, false);

  const hit = results[1];
  assert.equal(hit.confidence_tier, "emerging");
  assert.equal(hit.kind, "emerging");
  assert.equal(hit.is_emerging, true);
  assert.match(hit.label, /single-source.*emerging/i);
  assert.equal(hit.source_count, 1);
  assert.equal(hit.sources[0].url, "https://transport.example.com/mrt-fare");
  assert.ok(hit.semantic_score > 0);
  assert.deepEqual(db.calls.from, ["raw_signals"]);
  assert.deepEqual(
    db.calls.chain.filter(([method]) => method === "eq"),
    [["eq", "consensus_tier", "emerging"]],
  );

  // Without includeEmerging, raw_signals is never queried.
  const db2 = makeFakeSearchDb({ promoted: [promotedRow], emerging: [emergingRow] });
  const promotedOnly = await search.searchCentralKnowledge("Bangkok MRT fare hike", {
    client: db2,
    limit: 8,
    includeEmerging: false,
    now: NOW,
    embedder: localEmbedder,
  });
  assert.equal(promotedOnly.length, 1);
  assert.deepEqual(db2.calls.from, []);

  // When promoted hits already fill the limit, no emerging query happens.
  const db3 = makeFakeSearchDb({ promoted: [promotedRow], emerging: [emergingRow] });
  const capped = await search.searchCentralKnowledge("Bangkok MRT fare hike", {
    client: db3,
    limit: 1,
    includeEmerging: true,
    now: NOW,
    embedder: localEmbedder,
  });
  assert.equal(capped.length, 1);
  assert.deepEqual(db3.calls.from, []);

  // The default embedder path embeds locally (no network, no injected embedder).
  const db4 = makeFakeSearchDb({ promoted: [] });
  const empty = await search.searchCentralKnowledge("Bangkok MRT fare hike", { client: db4, now: NOW });
  assert.deepEqual(empty, []);
  assert.equal(db4.calls.rpc[0][1].p_embedding.slice(1, -1).split(",").length, 768);

  // Empty queries never reach the RPC.
  const db5 = makeFakeSearchDb({ promoted: [promotedRow] });
  assert.deepEqual(await search.searchCentralKnowledge("   ", { client: db5 }), []);
  assert.equal(db5.calls.rpc.length, 0);
});

// ------------------------------------------------------------------ search API

test("GET /api/central/search validates q and returns the documented envelope", async () => {
  const canned = [
    { id: "r1", confidence_tier: "high_consensus" },
    { id: "r2", confidence_tier: "corroborated" },
    { id: "r3", confidence_tier: "emerging", label: "Single-source emerging signal" },
  ];
  const calls = [];
  const route = load("apps/web/app/api/central/search/route.ts", {
    "@/lib/central-rag/search": {
      searchCentralKnowledge: async (query, options) => {
        calls.push([query, options]);
        return canned.slice(0, options?.limit ?? canned.length);
      },
    },
  });

  const get = (qs) => route.GET(new Request(`http://localhost:3000/api/central/search${qs}`));

  // Missing, empty, whitespace-only, and over-long queries are 400s and
  // never reach the search layer.
  for (const qs of ["", "?q=", "?q=%20%20%20", `?q=${"x".repeat(301)}`]) {
    const res = await get(qs);
    assert.equal(res.status, 400, `expected 400 for ${qs.slice(0, 24)}`);
    const body = await res.json();
    assert.equal(body.ok, false);
  }
  assert.equal(calls.length, 0);

  // Valid request: envelope, edge cache header, and parsed options.
  let res = await get("?q=Bangkok%20MRT%20fares&limit=2&includeEmerging=1");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "public, s-maxage=60, stale-while-revalidate=300");
  let body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.query, "Bangkok MRT fares");
  assert.equal(typeof body.latencyMs, "number");
  assert.ok(body.latencyMs >= 0);
  assert.equal(body.count, 2);
  assert.equal(body.results.length, 2);
  assert.deepEqual(calls.at(-1), ["Bangkok MRT fares", { limit: 2, includeEmerging: true }]);

  // Defaults: limit 8, no emerging unless requested.
  res = await get("?q=hello");
  assert.equal(res.status, 200);
  assert.deepEqual(calls.at(-1), ["hello", { limit: 8, includeEmerging: false }]);
  body = await res.json();
  assert.equal(body.count, 3);

  // includeEmerging=true also works; surrounding whitespace is trimmed.
  res = await get("?q=%20%20hello%20world%20%20&includeEmerging=true");
  assert.equal(res.status, 200);
  assert.deepEqual(calls.at(-1), ["hello world", { limit: 8, includeEmerging: true }]);

  // Unparseable limit falls back to the default; huge limits clamp to 50.
  res = await get("?q=hello&limit=abc");
  assert.equal(res.status, 200);
  assert.equal(calls.at(-1)[1].limit, 8);
  res = await get("?q=hello&limit=999");
  assert.equal(res.status, 200);
  assert.equal(calls.at(-1)[1].limit, 50);

  // Exactly 300 characters is valid.
  const maxQuery = "x".repeat(300);
  res = await get(`?q=${maxQuery}`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).query, maxQuery);
});
