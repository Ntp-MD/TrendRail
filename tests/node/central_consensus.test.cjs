// Phase 1.2 central consensus engine: PR collapse to a single vote,
// Tier-1-gated promotion (corroborated / high_consensus only), 45-day TTL,
// local + Gemini embeddings, the migration contract, and the cron route auth.
// Fully offline: a fake store and the deterministic local embedder are injected.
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
      throw new Error("supabaseAdmin must not be called when a store is injected");
    },
  },
});

const localEmbedder = (texts) => texts.map((text) => embeddings.embedTextLocal(text));

// ---------------------------------------------------------------- fixtures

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

// Same-topic independent reporting (pairwise cosine ~0.80-0.91 with the local embedder).
const highSignals = [
  signal({
    id: uuid(1),
    source_domain: "brandbuffet.in.th",
    source_tier: 1,
    content_hash: "hash-high-1",
    title: "Thai brands shift marketing budgets to short video ads",
    summary:
      "Thai ecommerce brands are moving marketing budgets toward short video advertising on TikTok and Reels because shoppable clips drive measurable sales growth in 2026, executives told reporters at a Bangkok media briefing on Tuesday",
  }),
  signal({
    id: uuid(2),
    source_domain: "techsauce.co",
    source_tier: 2,
    content_hash: "hash-high-2",
    title: "Thai brands shift budgets to short video advertising",
    summary:
      "Ecommerce brands in Thailand are moving marketing budgets toward short video advertising on TikTok and Reels, since shoppable clips drive measurable sales growth in 2026, executives told reporters at a Bangkok media briefing",
  }),
  signal({
    id: uuid(3),
    source_domain: "brandinside.asia",
    source_tier: 2,
    content_hash: "hash-high-3",
    title: "Short video ads win larger marketing budgets at Thai brands",
    summary:
      "Retailers and ecommerce operators across Thailand are moving marketing budgets toward shoppable short video advertising on TikTok and Reels, pointing to measurable sales growth from shoppable clips throughout 2026, executives told reporters in Bangkok",
  }),
];

const corroboratedSignals = [
  signal({
    id: uuid(11),
    source_domain: "thestandard.co",
    source_tier: 1,
    content_hash: "hash-corr-1",
    title: "Food delivery platforms cut free delivery promotions in Thailand",
    summary:
      "Major food delivery platforms in Thailand are cutting free delivery promotions and raising minimum order values in December, citing fuel costs and rider pay guarantees, the companies said in separate statements",
  }),
  signal({
    id: uuid(12),
    source_domain: "thumbsup.in.th",
    source_tier: 2,
    content_hash: "hash-corr-2",
    title: "Thai food delivery apps reduce free delivery promotions",
    summary:
      "Food delivery platforms operating in Thailand are reducing free delivery promotions, raising minimum order values in December and citing fuel costs plus rider pay guarantees, according to company statements",
  }),
];

// Three non-Tier-1 rumor sources on one unverified claim.
const rumorSignals = [
  signal({
    id: uuid(21),
    source_domain: "pantip.com",
    source_tier: 3,
    lane: "fast",
    content_hash: "hash-rumor-1",
    title: "Viral claim says drinking lemon water burns belly fat overnight",
    summary:
      "Social posts claim drinking warm lemon water every night burns belly fat overnight without diet or exercise, and thousands of shoppers are asking pharmacies about the viral remedy this week",
  }),
  signal({
    id: uuid(22),
    source_domain: "blog.example.net",
    source_tier: 2,
    lane: "fast",
    content_hash: "hash-rumor-2",
    title: "Lemon water overnight fat-burn claim goes viral in Thailand",
    summary:
      "Circulating posts claim drinking warm lemon water every night burns belly fat overnight without diet or exercise, and thousands of Thai shoppers are asking pharmacies about the viral remedy this week",
  }),
  signal({
    id: uuid(23),
    source_domain: "social.example.org",
    source_tier: 3,
    lane: "fast",
    content_hash: "hash-rumor-3",
    title: "Shoppers chase viral lemon water remedy promising overnight belly fat loss",
    summary:
      "Social media posts claim drinking warm lemon water every night burns belly fat overnight without diet or exercise, prompting thousands of shoppers to ask pharmacies about the viral remedy this week",
  }),
];

// Four identical PR copies across four domains (one of them Tier 1).
const prTitle = "Winter jacket collection launch press release";
const prSummary =
  "NorthPeak Apparel announces its winter jacket collection for Thai retailers with waterproof shells thermal lining and nationwide distributor pricing available from December 2026";
const prSignals = [
  ["brandinside.asia", 1],
  ["prwire.example.com", 2],
  ["distribution.example.net", 2],
  ["retailnews.example.org", 3],
].map(([domain, tier], index) =>
  signal({
    id: uuid(31 + index),
    source_domain: domain,
    source_tier: tier,
    content_hash: "hash-pr-winter",
    title: prTitle,
    summary: prSummary,
  }),
);

const singleSignal = signal({
  id: uuid(41),
  source_domain: "technologyrepublic.example.com",
  source_tier: 2,
  lane: "fast",
  content_hash: "hash-single-1",
  title: "Bangkok MRT fares rise next month",
  summary:
    "The Bangkok metropolitan transit authority will raise MRT fares next month citing electricity costs and increased ridership across all lines in the capital",
});

function clusterWith(result, signalId) {
  return result.clusters.find((cluster) => cluster.signalIds.includes(signalId));
}

function makeStore(allSignals, { pruned = 2 } = {}) {
  const state = { chunks: new Map(), processed: [], pruneCalls: 0, listArgs: null };
  return {
    state,
    async listRecentSignals(options) {
      state.listArgs = options;
      return allSignals.slice(0, options.limit);
    },
    async upsertChunks(chunks) {
      for (const chunk of chunks) state.chunks.set(chunk.cluster_key, chunk);
      return chunks.length;
    },
    async markSignalsProcessed(updates) {
      state.processed.push(...updates);
      return updates.length;
    },
    async pruneExpiredChunks() {
      state.pruneCalls += 1;
      return pruned;
    },
  };
}

// ---------------------------------------------------------------- embeddings

test("embedTextLocal is deterministic, L2-normalized, 768-d, and topic-sensitive", () => {
  const text = "Thai brands shift marketing budgets to short video ads";
  const vector = embeddings.embedTextLocal(text);
  assert.equal(embeddings.EMBEDDING_DIM, 768);
  assert.equal(vector.length, 768);
  assert.deepEqual(embeddings.embedTextLocal(text), vector);
  assert.ok(Math.abs(Math.hypot(...vector) - 1) < 1e-9);
  assert.equal(embeddings.cosineSimilarity(vector, vector), 1);
  assert.equal(embeddings.cosineSimilarity(vector, new Array(768).fill(0)), 0);
  assert.equal(embeddings.cosineSimilarity([], vector), 0);
  assert.equal(Math.hypot(...embeddings.embedTextLocal("   ")), 0);

  const sameTopic = embeddings.embedTextLocal(
    "Thai brands shift budgets to short video advertising on TikTok and Reels",
  );
  const unrelated = embeddings.embedTextLocal(
    "Central bank holds interest rate steady citing inflation outlook",
  );
  assert.ok(embeddings.cosineSimilarity(vector, sameTopic) > 0.5);
  assert.ok(embeddings.cosineSimilarity(vector, unrelated) < 0.5);

  // Thai text embeds deterministically too (char 3-grams, no word spaces needed).
  const thai = embeddings.embedTextLocal("แบรนด์ไทยทุ่มงบโฆษณาวิดีโอสั้น");
  assert.equal(thai.length, 768);
  assert.ok(Math.abs(Math.hypot(...thai) - 1) < 1e-9);
});

test("toPgVectorLiteral formats a bracketed comma list", () => {
  assert.equal(embeddings.toPgVectorLiteral([0.1, -0.25, 1]), "[0.1,-0.25,1]");
  const literal = embeddings.toPgVectorLiteral(embeddings.embedTextLocal("hello"));
  assert.match(literal, /^\[.*\]$/);
  assert.equal(literal.slice(1, -1).split(",").length, 768);
  assert.equal(embeddings.toPgVectorLiteral([Number.NaN]), "[0]");
});

test("embedTexts stays local without opt-in, uses Gemini when opted in, and falls back cleanly", async () => {
  const savedKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key";
  try {
    let remoteCalls = 0;
    const fakeFetch = async (url, init) => {
      remoteCalls += 1;
      assert.ok(url.startsWith("https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:batchEmbedContents"));
      assert.equal(init.headers["x-goog-api-key"], "test-key");
      const body = JSON.parse(init.body);
      assert.equal(body.requests.length, 2);
      assert.equal(body.requests[0].model, "models/text-embedding-004");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          embeddings: [
            { values: new Array(768).fill(0.05) },
            { values: new Array(768).fill(0.02) },
          ],
        }),
      };
    };

    // preferRemote false (default path): local, no network.
    const localOnly = await embeddings.embedTexts(["hello world", "marketing"], { fetchImpl: fakeFetch });
    assert.equal(remoteCalls, 0);
    assert.deepEqual(localOnly[0], embeddings.embedTextLocal("hello world"));

    // preferRemote true with a key: Gemini batch, L2-normalized.
    const remote = await embeddings.embedTexts(["hello world", "marketing"], {
      preferRemote: true,
      fetchImpl: fakeFetch,
    });
    assert.equal(remoteCalls, 1);
    assert.equal(remote.length, 2);
    assert.equal(remote[0].length, 768);
    assert.ok(Math.abs(Math.hypot(...remote[0]) - 1) < 1e-9);

    // Network failure: clean fallback to local for the whole batch.
    const fallback = await embeddings.embedTexts(["hello world"], {
      preferRemote: true,
      fetchImpl: async () => {
        throw new Error("network down");
      },
    });
    assert.deepEqual(fallback[0], embeddings.embedTextLocal("hello world"));

    // Wrong dimension from remote: fallback, never a mixed-dimension batch.
    const badShape = await embeddings.embedTexts(["hello world"], {
      preferRemote: true,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ embeddings: [{ values: [0.1, 0.2] }] }),
      }),
    });
    assert.deepEqual(badShape[0], embeddings.embedTextLocal("hello world"));
  } finally {
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = savedKey;
  }

  // No key: remote preference is ignored.
  delete process.env.GEMINI_API_KEY;
  const noKey = await embeddings.embedTexts(["hello world"], {
    preferRemote: true,
    fetchImpl: async () => {
      throw new Error("must not be called without a key");
    },
  });
  assert.deepEqual(noKey[0], embeddings.embedTextLocal("hello world"));
});

// ------------------------------------------------------------ consensus (a)

test("(a) four identical PR copies across four domains collapse into one vote and are not promoted", async () => {
  const result = await consensus.runConsensusClustering(prSignals, { now: NOW, embedder: localEmbedder });
  assert.equal(result.clusters.length, 1);
  const cluster = result.clusters[0];
  assert.equal(cluster.signalIds.length, 4);
  assert.equal(cluster.decision.independentSupportingGroups, 1, "4 PR copies count as 1 vote");
  assert.equal(cluster.tier, "emerging");
  assert.equal(cluster.chunk, null, "PR copies never enter central_knowledge_chunks");
  assert.equal(result.chunks.length, 0);
  assert.equal(cluster.prCollapsedCount, 3);
  const syndicationKeys = new Set(Object.values(cluster.syndicationBySignalId));
  assert.equal(syndicationKeys.size, 1, "all copies share one syndicationKey");
  assert.match([...syndicationKeys][0], /^pr-/);
  // Even with a Tier-1 domain among the copies, a multi-publisher PR group
  // has no independent authority.
  assert.equal(cluster.decision.hasIndependentAuthority, false);
});

test("(a) identical content_hash collapses even when wording differs slightly", async () => {
  const a = signal({
    id: uuid(51),
    source_domain: "wire-a.example.com",
    source_tier: 2,
    content_hash: "hash-same-body",
    title: "New scooter model launches nationwide",
    summary: "The scooter maker announced nationwide availability with showroom test rides this month",
  });
  const b = signal({
    id: uuid(52),
    source_domain: "wire-b.example.com",
    source_tier: 2,
    content_hash: "hash-same-body",
    title: "Scooter debuts in showrooms across the country",
    summary: "Nationwide availability was announced by the scooter maker with test rides at showrooms",
  });
  const result = await consensus.runConsensusClustering([a, b], { now: NOW, embedder: localEmbedder });
  const cluster = clusterWith(result, a.id);
  assert.ok(cluster.signalIds.includes(b.id), "identical content_hash joins one PR cluster");
  assert.equal(cluster.decision.independentSupportingGroups, 1);
  assert.equal(cluster.chunk, null);
});

// ------------------------------------------------------------ consensus (b)

test("(b) three non-Tier-1 rumor sources are unconfirmed and never enter central_knowledge_chunks", async () => {
  const result = await consensus.runConsensusClustering(rumorSignals, { now: NOW, embedder: localEmbedder });
  const cluster = clusterWith(result, rumorSignals[0].id);
  assert.deepEqual([...cluster.signalIds].sort(), rumorSignals.map((s) => s.id).sort());
  assert.equal(cluster.tier, "unconfirmed");
  assert.equal(cluster.decision.independentSupportingGroups, 3);
  assert.equal(cluster.decision.hasIndependentAuthority, false);
  assert.equal(cluster.chunk, null);
  assert.equal(result.chunks.length, 0);
});

// ------------------------------------------------------------ consensus (c)

test("(c) three independent outlets with at least one Tier-1 earn high_consensus", async () => {
  const result = await consensus.runConsensusClustering(highSignals, { now: NOW, embedder: localEmbedder });
  assert.equal(result.clusters.length, 1);
  const cluster = result.clusters[0];
  assert.equal(cluster.tier, "high_consensus");
  assert.equal(cluster.decision.independentSupportingGroups, 3);
  assert.equal(cluster.decision.hasIndependentAuthority, true);
  assert.equal(cluster.prCollapsedCount, 0);

  const chunk = cluster.chunk;
  assert.ok(chunk, "promoted cluster produces a chunk");
  assert.equal(result.chunks.length, 1);
  assert.equal(chunk.confidence_tier, "high_consensus");
  assert.equal(chunk.source_count, 3);
  assert.equal(chunk.raw_signal_count, 3);
  assert.equal(chunk.pr_collapsed_count, 0);
  assert.equal(chunk.has_tier1_authority, true);
  assert.equal(chunk.is_evergreen, false);
  assert.ok(chunk.title.length > 0);
  assert.ok(chunk.summary.length > 0);
  assert.deepEqual([...chunk.evidence_ids].sort(), highSignals.map((s) => s.id).sort());
  assert.equal(chunk.sources.length, 3);
  for (const source of chunk.sources) {
    assert.match(source.url, /^https?:\/\//, "sources are clickable");
    assert.ok(source.source_domain);
  }
  assert.equal(chunk.embedding.length, 768);
  assert.ok(Math.abs(Math.hypot(...chunk.embedding) - 1) < 1e-9, "cluster embedding is L2-normalized");
});

// ------------------------------------------------------------ consensus (d)

test("(d) two independent outlets with at least one Tier-1 earn corroborated with a 45-day TTL", async () => {
  const result = await consensus.runConsensusClustering(corroboratedSignals, {
    now: NOW,
    embedder: localEmbedder,
  });
  const cluster = clusterWith(result, corroboratedSignals[0].id);
  assert.equal(cluster.tier, "corroborated");
  assert.equal(cluster.decision.independentSupportingGroups, 2);
  const chunk = cluster.chunk;
  assert.ok(chunk);
  assert.equal(chunk.confidence_tier, "corroborated");
  assert.equal(chunk.source_count, 2);
  assert.equal(chunk.raw_signal_count, 2);
  assert.equal(chunk.expires_at, "2027-01-24T12:00:00.000Z", "now + 45 days");
  assert.equal(
    new Date(chunk.expires_at).getTime() - NOW.getTime(),
    45 * 24 * 60 * 60 * 1000,
  );
});

// ------------------------------------------------------------ consensus (e)

test("(e) a single source stays emerging and produces no chunk", async () => {
  const result = await consensus.runConsensusClustering([singleSignal], {
    now: NOW,
    embedder: localEmbedder,
  });
  assert.equal(result.clusters.length, 1);
  assert.equal(result.clusters[0].tier, "emerging");
  assert.equal(result.clusters[0].decision.independentSupportingGroups, 1);
  assert.equal(result.clusters[0].chunk, null);
  assert.equal(result.chunks.length, 0);
});

// ------------------------------------------------------------------ pipeline

test("pipeline upserts only promoted chunks, stamps every signal, and prunes expired chunks", async () => {
  const allSignals = [...highSignals, ...corroboratedSignals, ...rumorSignals, ...prSignals, singleSignal];
  const store = makeStore(allSignals, { pruned: 7 });
  const result = await pipeline.runCentralConsensusPipeline({
    now: NOW,
    store,
    embedder: localEmbedder,
  });

  assert.equal(result.ok, true);
  assert.equal(result.checkedAt, NOW.toISOString());
  assert.equal(store.state.listArgs.since, "2026-11-26T12:00:00.000Z", "reads the last 14 days");
  assert.equal(store.state.listArgs.limit, 500);
  assert.equal(result.signals, 13);
  assert.equal(result.clusters, 5);
  assert.deepEqual(result.tiers, {
    corroborated: 1,
    emerging: 2,
    high_consensus: 1,
    unconfirmed: 1,
  });
  assert.equal(result.promoted, 2);
  assert.equal(result.chunksUpserted, 2);
  assert.equal(store.state.chunks.size, 2);
  assert.deepEqual(
    [...store.state.chunks.values()].map((chunk) => chunk.confidence_tier).sort(),
    ["corroborated", "high_consensus"],
  );
  // Rumor and PR signals produce no chunks.
  const chunkEvidence = [...store.state.chunks.values()].flatMap((chunk) => chunk.evidence_ids);
  for (const rumor of rumorSignals) assert.ok(!chunkEvidence.includes(rumor.id));
  for (const pr of prSignals) assert.ok(!chunkEvidence.includes(pr.id));
  assert.ok(!chunkEvidence.includes(singleSignal.id));

  // Every signal is stamped with its cluster key, tier, and processed_at.
  assert.equal(result.markedProcessed, 13);
  assert.equal(store.state.processed.length, 13);
  const byId = new Map(store.state.processed.map((update) => [update.id, update]));
  for (const rumor of rumorSignals) {
    assert.equal(byId.get(rumor.id).consensus_tier, "unconfirmed");
    assert.equal(byId.get(rumor.id).processed_at, NOW.toISOString());
    assert.ok(byId.get(rumor.id).cluster_key);
  }
  assert.equal(byId.get(singleSignal.id).consensus_tier, "emerging");
  for (const pr of prSignals) assert.equal(byId.get(pr.id).consensus_tier, "emerging");
  for (const promoted of corroboratedSignals) {
    assert.equal(byId.get(promoted.id).consensus_tier, "corroborated");
  }

  assert.equal(store.state.pruneCalls, 1);
  assert.equal(result.pruned, 7);
});

test("pipeline handles an empty staging table and still prunes", async () => {
  const store = makeStore([], { pruned: 0 });
  const result = await pipeline.runCentralConsensusPipeline({
    now: NOW,
    store,
    embedder: localEmbedder,
  });
  assert.equal(result.signals, 0);
  assert.equal(result.clusters, 0);
  assert.equal(result.promoted, 0);
  assert.equal(result.chunksUpserted, 0);
  assert.equal(result.markedProcessed, 0);
  assert.equal(store.state.pruneCalls, 1);
});

// ------------------------------------------------------- migration contract

test("(f) migration creates central_knowledge_chunks with pgvector, hybrid indexes, RLS, and the prune RPC", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261210010000_central_consensus_rag.sql"),
    "utf8",
  );
  assert.match(sql, /create extension if not exists vector;/);
  assert.match(sql, /create table if not exists public\.central_knowledge_chunks/);
  assert.match(sql, /id uuid primary key/);
  assert.match(sql, /cluster_key text not null unique/);
  assert.match(sql, /title text not null,/);
  assert.match(sql, /summary text not null,/);
  assert.match(sql, /lane text not null check \(lane in \('fast', 'media', 'global', 'authority', 'digest', 'crowd'\)\)/);
  assert.match(sql, /confidence_tier text not null check \(confidence_tier in \('corroborated', 'high_consensus', 'evergreen'\)\)/);
  assert.match(sql, /source_count integer not null check \(source_count >= 1\)/);
  assert.match(sql, /raw_signal_count integer not null check \(raw_signal_count >= 1\)/);
  assert.match(sql, /pr_collapsed_count integer not null default 0/);
  assert.match(sql, /has_tier1_authority boolean not null default false/);
  assert.match(sql, /is_evergreen boolean not null default false/);
  assert.match(sql, /sources jsonb not null default '\[\]'/);
  assert.match(sql, /evidence_ids uuid\[\] not null default '\{\}'/);
  assert.match(sql, /embedding vector\(768\)/);
  assert.match(
    sql,
    /search_vector tsvector generated always as \(\s*to_tsvector\('simple', coalesce\(title, ''\) \|\| ' ' \|\| coalesce\(summary, ''\)\)\s*\) stored/,
  );
  assert.match(sql, /published_at timestamptz not null default now\(\)/);
  assert.match(sql, /created_at timestamptz not null default now\(\)/);
  assert.match(sql, /updated_at timestamptz not null default now\(\)/);
  assert.match(sql, /expires_at timestamptz/);

  assert.match(sql, /using hnsw \(embedding vector_cosine_ops\)/);
  assert.match(sql, /using gin \(search_vector\)/);
  assert.match(sql, /using gin \(title gin_trgm_ops\)/);
  assert.match(sql, /\(confidence_tier, published_at desc\)/);
  assert.match(sql, /central_chunks_expires_at_idx[\s\S]*\(expires_at\)/);

  assert.match(sql, /alter table public\.raw_signals/);
  assert.match(sql, /add column if not exists cluster_key text/);
  assert.match(sql, /add column if not exists consensus_tier text/);
  assert.match(sql, /add column if not exists processed_at timestamptz/);

  assert.match(sql, /alter table public\.central_knowledge_chunks enable row level security/);
  assert.match(sql, /for select to anon, authenticated/);
  assert.match(sql, /using \(true\)/);
  assert.match(
    sql,
    /create or replace function public\.prune_expired_central_chunks\(\)[\s\S]*returns integer[\s\S]*security definer/,
  );
  assert.match(sql, /not is_evergreen and expires_at <= now\(\)/);
  assert.match(sql, /revoke all on function public\.prune_expired_central_chunks\(\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.prune_expired_central_chunks\(\) to service_role/);
});

// ------------------------------------------------------------- cron route

test("(f) cron route and vercel.json wire the 4-hourly central-consensus schedule", () => {
  const route = fs.readFileSync(
    path.join(ROOT, "apps/web/app/api/cron/central-consensus/route.ts"),
    "utf8",
  );
  assert.match(route, /export const runtime = "nodejs"/);
  assert.match(route, /export const maxDuration = 60/);
  assert.match(route, /timingSafeEqual/);
  assert.match(route, /CRON_SECRET/);
  assert.ok(route.includes('process.env.NODE_ENV === "development"'));
  assert.ok(route.includes('process.env.VERCEL_ENV !== "production"'));
  assert.ok(route.includes('"localhost"') && route.includes('"127.0.0.1"'));
  assert.ok(route.includes('"Cache-Control": "no-store"'));
  assert.ok(route.includes("runCentralConsensusPipeline"));

  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/web/vercel.json"), "utf8"));
  assert.ok(
    vercel.crons.some(
      (c) => c.path === "/api/cron/central-consensus" && c.schedule === "30 */4 * * *",
    ),
  );
});

test("(f) cron route auth: secret required when set; localhost-dev only otherwise", async () => {
  const pipelineResult = {
    ok: true,
    checkedAt: NOW.toISOString(),
    since: "2026-11-26T12:00:00.000Z",
    signals: 0,
    clusters: 0,
    promoted: 0,
    chunksUpserted: 0,
    markedProcessed: 0,
    pruned: 0,
    tiers: {},
  };
  let calls = 0;
  const route = load("apps/web/app/api/cron/central-consensus/route.ts", {
    "@/lib/central-rag/pipeline": {
      runCentralConsensusPipeline: async () => {
        calls += 1;
        return pipelineResult;
      },
    },
  });
  const saved = {
    CRON_SECRET: process.env.CRON_SECRET,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
  };
  const setEnv = (env) => {
    for (const key of ["CRON_SECRET", "NODE_ENV", "VERCEL_ENV"]) {
      if (env[key] === undefined) delete process.env[key];
      else process.env[key] = env[key];
    }
  };
  try {
    // Secret set: missing/wrong bearer -> 401, correct bearer -> 200 no-store.
    setEnv({ CRON_SECRET: "s3cret", NODE_ENV: "production", VERCEL_ENV: "production" });
    let res = await route.GET(new Request("http://localhost:3000/api/cron/central-consensus"));
    assert.equal(res.status, 401);
    res = await route.GET(
      new Request("http://localhost:3000/api/cron/central-consensus", {
        headers: { authorization: "Bearer wrong" },
      }),
    );
    assert.equal(res.status, 401);
    res = await route.GET(
      new Request("http://localhost:3000/api/cron/central-consensus", {
        headers: { authorization: "Bearer s3cret" },
      }),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.deepEqual(await res.json(), pipelineResult);

    // No secret: production env -> 404 even on localhost.
    setEnv({ CRON_SECRET: undefined, NODE_ENV: "production", VERCEL_ENV: "production" });
    res = await route.GET(new Request("http://localhost:3000/api/cron/central-consensus"));
    assert.equal(res.status, 404);

    // No secret: development + localhost -> allowed.
    setEnv({ CRON_SECRET: undefined, NODE_ENV: "development", VERCEL_ENV: undefined });
    res = await route.GET(new Request("http://127.0.0.1:3000/api/cron/central-consensus"));
    assert.equal(res.status, 200);

    // No secret: development but non-local host -> 404.
    res = await route.GET(new Request("https://example.com/api/cron/central-consensus"));
    assert.equal(res.status, 404);

    // No secret: development localhost but VERCEL_ENV=production -> 404.
    setEnv({ CRON_SECRET: undefined, NODE_ENV: "development", VERCEL_ENV: "production" });
    res = await route.GET(new Request("http://localhost:3000/api/cron/central-consensus"));
    assert.equal(res.status, 404);

    assert.equal(calls, 2, "pipeline runs only for authorized requests");
  } finally {
    setEnv(saved);
  }
});
