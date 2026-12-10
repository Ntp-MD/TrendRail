// Phase 1.1 central zero-auth ingestion: parsers, true health check, runner
// sibling isolation (403/timeout), conditional requests + 304, stale flip,
// plus the migration / cron route / vercel.json contracts. Fully offline:
// fetch and the store are injected fakes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const { loadTsModule } = require("./load-ts.cjs");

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
      return loadTsModule(base.endsWith(".ts") ? base : `${base}.ts`);
    }
    if (id.startsWith("@/")) {
      return loadTsModule(path.resolve(ROOT, "apps/web/lib", id.slice(2)) + ".ts", mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const parsers = loadTsModule(path.join(ROOT, "apps/web/lib/central-ingest/parsers.ts"));
const health = loadTsModule(path.join(ROOT, "apps/web/lib/central-ingest/health.ts"));
const runner = load("apps/web/lib/central-ingest/runner.ts", {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a store is injected");
    },
  },
});

// ---------------------------------------------------------------- fixtures

function sourceRow(over = {}) {
  return {
    source_key: "brandbuffet",
    name: "Brand Buffet",
    lane: "media",
    parser_kind: "rss",
    source_domain: "brandbuffet.in.th",
    source_tier: 1,
    feed_url: "https://www.brandbuffet.in.th/feed/",
    enabled: true,
    sla_hours: 12,
    stale_after_hours: 24,
    etag: null,
    last_modified: null,
    health_status: "unknown",
    last_checked_at: null,
    last_http_status: null,
    last_new_item_at: null,
    consecutive_failures: 0,
    last_error: null,
    created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z",
    ...over,
  };
}

function makeStore(sources, { pruned = 3 } = {}) {
  const signals = new Map();
  const updates = [];
  const upsertCalls = [];
  return {
    signals,
    updates,
    upsertCalls,
    async listSources(lane) {
      return sources
        .filter((s) => lane === "all" || s.lane === lane)
        .map((s) => ({ ...s }));
    },
    async upsertSignals(rows) {
      upsertCalls.push(rows);
      let inserted = 0;
      for (const row of rows) {
        const key = `${row.source_key}|${row.canonical_url}`;
        if (!signals.has(key)) {
          signals.set(key, row);
          inserted++;
        }
      }
      return inserted;
    },
    async updateSource(sourceKey, update) {
      updates.push([sourceKey, update]);
      const target = sources.find((s) => s.source_key === sourceKey);
      if (target) Object.assign(target, update);
    },
    async pruneExpired() {
      return pruned;
    },
  };
}

function fakeResponse({ status = 200, body = "", headers = {} } = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      get(name) {
        const key = Object.keys(headers).find((k) => k.toLowerCase() === name.toLowerCase());
        return key ? headers[key] : null;
      },
    },
    async text() {
      return body;
    },
  };
}

function rssItem(title, link, description = "", pubDate = "Thu, 10 Dec 2026 09:00:00 GMT") {
  return `<item><title><![CDATA[${title}]]></title><link>${link}</link><description><![CDATA[${description}]]></description><pubDate>${pubDate}</pubDate></item>`;
}

function rssXml(items) {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Feed</title>${items.join("")}</channel></rss>`;
}

// ------------------------------------------------------------------ parsers

test("RSS parser handles CDATA, strips tracking params via canonicalUrl, hashes content", () => {
  const xml = rssXml([
    rssItem("Story One &amp; More", "https://www.example.com/a?utm_source=x&id=1", "<p>Hello <b>world</b></p>"),
    rssItem("Story Two", "https://example.com/b", "Second"),
  ]);
  const signals = parsers.parseRss(xml);
  assert.equal(signals.length, 2);
  assert.equal(signals[0].title, "Story One & More");
  assert.equal(signals[0].canonical_url, "https://example.com/a?id=1");
  assert.equal(signals[0].summary, "Hello world");
  assert.equal(signals[0].published_at, "2026-12-10T09:00:00.000Z");
  assert.match(signals[0].content_hash, /^[0-9a-f]{64}$/);
  // Deterministic, and content-sensitive.
  assert.equal(parsers.parseRss(xml)[0].content_hash, signals[0].content_hash);
  const changed = parsers.parseRss(rssXml([rssItem("Story One Changed", "https://www.example.com/a?utm_source=x&id=1", "<p>Hello <b>world</b></p>")]));
  assert.notEqual(changed[0].content_hash, signals[0].content_hash);
});

test("RSS parser caps at 30 items and rejects non-RSS bodies", () => {
  const items = Array.from({ length: 35 }, (_, i) =>
    rssItem(`Item ${i}`, `https://example.com/${i}`),
  );
  assert.equal(parsers.parseRss(rssXml(items)).length, 30);
  assert.throws(() => parsers.parseRss("<html>nope</html>"), /invalid RSS/);
});

test("Atom parser reads entry link href (preferring alternate) and summary", () => {
  const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">
    <entry><title>Product One</title>
      <link rel="self" href="https://www.producthunt.com/feed/1"/>
      <link rel="alternate" href="https://www.producthunt.com/products/one"/>
      <summary>Launch one</summary><published>2026-12-10T08:00:00Z</published></entry>
    <entry><title>Product Two</title>
      <link href="https://www.producthunt.com/products/two?utm_medium=x"/>
      <content>Launch two</content><updated>2026-12-09T08:00:00Z</updated></entry>
  </feed>`;
  const signals = parsers.parseAtom(xml);
  assert.equal(signals.length, 2);
  assert.equal(signals[0].url, "https://www.producthunt.com/products/one");
  assert.equal(signals[0].summary, "Launch one");
  assert.equal(signals[0].published_at, "2026-12-10T08:00:00.000Z");
  assert.equal(signals[1].summary, "Launch two");
  assert.equal(signals[1].canonical_url, "https://producthunt.com/products/two");
  const capped = parsers.parseAtom(
    `<feed>${Array.from({ length: 35 }, (_, i) => `<entry><title>P${i}</title><link href="https://www.producthunt.com/p/${i}"/></entry>`).join("")}</feed>`,
  );
  assert.equal(capped.length, 30);
});

test("Google Trends TH parser reads ht:approx_traffic and builds the explore URL", () => {
  const xml = `<?xml version="1.0"?><rss version="2.0" xmlns:ht="https://trends.google.com/news"><channel>
    <item><title>การตลาดดิจิทัล</title><link>https://trends.google.com/trending/rss?geo=TH</link>
      <pubDate>Thu, 10 Dec 2026 07:00:00 GMT</pubDate><ht:approx_traffic>500K+</ht:approx_traffic></item>
    <item><title>AI marketing</title><pubDate>Thu, 10 Dec 2026 06:00:00 GMT</pubDate><ht:approx_traffic>100K+</ht:approx_traffic></item>
  </channel></rss>`;
  const signals = parsers.parseGoogleTrendsRss(xml);
  assert.equal(signals.length, 2);
  assert.ok(signals[0].url.startsWith("https://trends.google.com/trends/explore?geo=TH&q="));
  assert.ok(decodeURIComponent(signals[0].url).includes("q=การตลาดดิจิทัล"));
  assert.equal(signals[0].metadata.approx_traffic, "500K+");
  assert.ok(signals[0].summary.includes("500K+"));
  assert.equal(signals[0].published_at, "2026-12-10T07:00:00.000Z");
});

test("Wikipedia TH parser uses UTC 2-days-ago, skips junk slugs, caps and carries views/rank", () => {
  const payload = JSON.stringify({
    items: [
      {
        articles: [
          { article: "หน้าหลัก", views: 9999, rank: 1 },
          { article: "Main_Page", views: 9998, rank: 2 },
          { article: "-", views: 1, rank: 3 },
          { article: "พิเศษ:ค้นหา", views: 2, rank: 4 },
          { article: "Special:Search", views: 3, rank: 5 },
          { article: "การตลาดดิจิทัล", views: 12345, rank: 6 },
          { article: "ChatGPT", views: 6789, rank: 7 },
        ],
      },
    ],
  });
  const signals = parsers.parseWikipediaPageviews(payload, {
    source: sourceRow({ source_key: "wikipedia_th", parser_kind: "wikipedia_pageviews" }),
    now: NOW,
  });
  assert.deepEqual(
    signals.map((s) => s.title),
    ["การตลาดดิจิทัล", "ChatGPT"],
  );
  assert.equal(signals[0].published_at, "2026-12-08T00:00:00.000Z");
  assert.equal(signals[0].metadata.views, 12345);
  assert.equal(signals[0].metadata.rank, 6);
  assert.ok(signals[0].url.startsWith("https://th.wikipedia.org/wiki/"));
  assert.equal(signals[0].source_key, "wikipedia_th");
  const many = parsers.parseWikipediaPageviews(
    JSON.stringify({
      items: [
        {
          articles: Array.from({ length: 30 }, (_, i) => ({
            article: `Page_${i}`,
            views: i,
            rank: i + 1,
          })),
        },
      ],
    }),
    undefined,
    NOW,
  );
  assert.equal(many.length, 20);
  assert.throws(() => parsers.parseWikipediaPageviews("{nope"), /invalid JSON/);
});

// ------------------------------------------------------------------- health

test("computeSourceHealthUpdate separates HTTP status from last-new-item time", () => {
  const recent = "2026-12-10T06:00:00.000Z";
  // 403 -> error, failures increment, last_new_item_at kept.
  const failed = health.computeSourceHealthUpdate({
    httpStatus: 403,
    insertedCount: 0,
    lastNewItemAt: recent,
    consecutiveFailures: 2,
    now: NOW,
  });
  assert.equal(failed.health_status, "error");
  assert.equal(failed.last_http_status, 403);
  assert.equal(failed.last_new_item_at, recent);
  assert.equal(failed.consecutive_failures, 3);

  // Network/timeout (no HTTP status) -> error, failures increment.
  const timeout = health.computeSourceHealthUpdate({
    httpStatus: null,
    error: "The operation deadline exceeded",
    lastNewItemAt: recent,
    consecutiveFailures: 0,
    now: NOW,
  });
  assert.equal(timeout.health_status, "error");
  assert.equal(timeout.last_http_status, null);
  assert.equal(timeout.consecutive_failures, 1);

  // Parse failure with HTTP 200 -> error health, but 200 stays recorded.
  const parseFailed = health.computeSourceHealthUpdate({
    httpStatus: 200,
    error: "rss: invalid RSS response",
    lastNewItemAt: recent,
    consecutiveFailures: 0,
    now: NOW,
  });
  assert.equal(parseFailed.health_status, "error");
  assert.equal(parseFailed.last_http_status, 200);

  // 200 with new items -> ok, failures reset, last_new_item_at = now.
  const fresh = health.computeSourceHealthUpdate({
    httpStatus: 200,
    insertedCount: 2,
    lastNewItemAt: "2026-12-01T00:00:00.000Z",
    consecutiveFailures: 4,
    now: NOW,
  });
  assert.equal(fresh.health_status, "ok");
  assert.equal(fresh.last_new_item_at, NOW.toISOString());
  assert.equal(fresh.consecutive_failures, 0);
  assert.equal(fresh.last_error, null);

  // 200 with 0 new items and last new item >24h ago -> stale (not ok).
  const stale = health.computeSourceHealthUpdate({
    httpStatus: 200,
    insertedCount: 0,
    lastNewItemAt: "2026-12-08T11:00:00.000Z",
    consecutiveFailures: 0,
    now: NOW,
  });
  assert.equal(stale.health_status, "stale");
  assert.equal(stale.last_new_item_at, "2026-12-08T11:00:00.000Z");

  // 304 with a recent new item -> ok, last_new_item_at kept.
  const notModified = health.computeSourceHealthUpdate({
    httpStatus: 304,
    insertedCount: 0,
    lastNewItemAt: recent,
    consecutiveFailures: 1,
    now: NOW,
  });
  assert.equal(notModified.health_status, "ok");
  assert.equal(notModified.last_new_item_at, recent);
  assert.equal(notModified.last_http_status, 304);
});

// ------------------------------------------------------------------ runner

test("runner: a 403 source does not block its sibling", async () => {
  const sources = [
    sourceRow({
      source_key: "brandbuffet",
      feed_url: "https://www.brandbuffet.in.th/feed/",
      last_new_item_at: "2026-12-09T12:00:00.000Z",
      consecutive_failures: 2,
    }),
    sourceRow({
      source_key: "techsauce",
      name: "TechSauce",
      source_domain: "techsauce.co",
      feed_url: "https://techsauce.co/feed/",
    }),
  ];
  const store = makeStore(sources);
  const fetchImpl = async (url) => {
    if (url.includes("brandbuffet")) return fakeResponse({ status: 403, body: "Forbidden" });
    return fakeResponse({
      body: rssXml([rssItem("Tech Story", "https://techsauce.co/news/1", "Body")]),
    });
  };
  const result = await runner.runCentralIngest({ fetchImpl, store, now: NOW });

  const bad = result.sources.find((s) => s.source_key === "brandbuffet");
  const good = result.sources.find((s) => s.source_key === "techsauce");
  assert.equal(bad.healthStatus, "error");
  assert.equal(bad.httpStatus, 403);
  assert.equal(bad.insertedCount, 0);
  assert.equal(bad.consecutiveFailures, 3);
  assert.equal(bad.lastNewItemAt, "2026-12-09T12:00:00.000Z", "403 must keep last_new_item_at");
  assert.equal(good.healthStatus, "ok");
  assert.equal(good.insertedCount, 1);
  assert.equal(good.lastNewItemAt, NOW.toISOString());
  assert.equal(result.totals.error, 1);
  assert.equal(result.totals.inserted, 1);
  assert.equal(result.pruned, 3);
  assert.equal(store.updates.length, 2, "health is written back for both sources");
  assert.equal(
    store.updates.find(([key]) => key === "brandbuffet")[1].last_new_item_at,
    "2026-12-09T12:00:00.000Z",
  );
});

test("runner: a timeout source does not block its sibling", async () => {
  const sources = [
    sourceRow({ source_key: "brandbuffet", feed_url: "https://www.brandbuffet.in.th/feed/" }),
    sourceRow({
      source_key: "brandinside",
      name: "Brand Inside",
      source_domain: "brandinside.asia",
      feed_url: "https://brandinside.asia/feed/",
    }),
  ];
  const store = makeStore(sources);
  const fetchImpl = async (url) => {
    if (url.includes("brandbuffet")) {
      const error = new Error("The operation was aborted due to timeout");
      error.name = "TimeoutError";
      throw error;
    }
    return fakeResponse({
      body: rssXml([rssItem("Inside Story", "https://brandinside.asia/story", "Body")]),
    });
  };
  const result = await runner.runCentralIngest({ fetchImpl, store, now: NOW });

  const timedOut = result.sources.find((s) => s.source_key === "brandbuffet");
  const good = result.sources.find((s) => s.source_key === "brandinside");
  assert.equal(timedOut.healthStatus, "error");
  assert.equal(timedOut.httpStatus, null);
  assert.match(timedOut.error, /timeout/);
  assert.equal(timedOut.consecutiveFailures, 1);
  assert.equal(good.healthStatus, "ok");
  assert.equal(good.insertedCount, 1);
  assert.equal(result.totals.sources, 2);
});

test("runner: sends If-None-Match / If-Modified-Since and handles 304 without parsing", async () => {
  const sources = [
    sourceRow({
      etag: '"abc123"',
      last_modified: "Wed, 09 Dec 2026 00:00:00 GMT",
      health_status: "ok",
      last_new_item_at: "2026-12-10T06:00:00.000Z",
      consecutive_failures: 2,
    }),
  ];
  const store = makeStore(sources);
  let seenInit = null;
  let seenUrl = null;
  const fetchImpl = async (url, init) => {
    seenUrl = url;
    seenInit = init;
    return fakeResponse({ status: 304, headers: { etag: '"def456"' } });
  };
  const result = await runner.runCentralIngest({ fetchImpl, store, now: NOW });

  assert.equal(seenUrl, "https://www.brandbuffet.in.th/feed/");
  assert.equal(seenInit.headers["User-Agent"], "TrendRail/1.0 (+https://trendrail.vercel.app)");
  assert.equal(seenInit.headers["If-None-Match"], '"abc123"');
  assert.equal(seenInit.headers["If-Modified-Since"], "Wed, 09 Dec 2026 00:00:00 GMT");
  assert.ok(seenInit.signal, "a timeout signal is passed to fetch");
  assert.equal(store.upsertCalls.length, 0, "304 must not upsert");

  const only = result.sources[0];
  assert.equal(only.httpStatus, 304);
  assert.equal(only.parsedCount, 0);
  assert.equal(only.insertedCount, 0);
  assert.equal(only.healthStatus, "ok");
  assert.equal(only.consecutiveFailures, 0);
  assert.equal(only.lastNewItemAt, "2026-12-10T06:00:00.000Z");
  assert.equal(store.updates[0][1].etag, '"def456"', "fresh etag is persisted");
});

test("runner: HTTP 200 with zero new items for >24h flips ok -> stale", async () => {
  const sources = [
    sourceRow({
      health_status: "ok",
      last_new_item_at: "2026-12-08T10:00:00.000Z",
    }),
  ];
  const store = makeStore(sources);
  // The feed item is already stored, so this pass inserts exactly 0 new rows.
  store.signals.set("brandbuffet|https://brandbuffet.in.th/news/story", { source_key: "brandbuffet" });
  const fetchImpl = async () =>
    fakeResponse({
      body: rssXml([
        rssItem("Old Story", "https://www.brandbuffet.in.th/news/story?utm_source=rss", "Body"),
      ]),
    });
  const result = await runner.runCentralIngest({ fetchImpl, store, now: NOW });

  const only = result.sources[0];
  assert.equal(only.httpStatus, 200);
  assert.equal(only.parsedCount, 1);
  assert.equal(only.insertedCount, 0);
  assert.equal(only.healthStatus, "stale");
  assert.equal(only.lastNewItemAt, "2026-12-08T10:00:00.000Z", "stale must not move last_new_item_at to now");
  assert.equal(sources[0].health_status, "stale");
  assert.equal(result.totals.stale, 1);
  assert.equal(result.totals.inserted, 0);
});

test("runner: a parse failure records HTTP 200 but error health, keeping last_new_item_at", async () => {
  const sources = [
    sourceRow({ last_new_item_at: "2026-12-10T01:00:00.000Z", consecutive_failures: 1 }),
  ];
  const store = makeStore(sources);
  const fetchImpl = async () => fakeResponse({ body: "<html>not a feed</html>" });
  const result = await runner.runCentralIngest({ fetchImpl, store, now: NOW });
  const only = result.sources[0];
  assert.equal(only.httpStatus, 200);
  assert.equal(only.healthStatus, "error");
  assert.equal(only.consecutiveFailures, 2);
  assert.equal(only.lastNewItemAt, "2026-12-10T01:00:00.000Z");
  assert.equal(store.upsertCalls.length, 0);
});

test("runner: Wikipedia feed URL template resolves to UTC 2-days-ago", async () => {
  const sources = [
    sourceRow({
      source_key: "wikipedia_th",
      name: "Wikipedia TH",
      lane: "fast",
      parser_kind: "wikipedia_pageviews",
      source_domain: "wikimedia.org",
      source_tier: 1,
      feed_url:
        "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access/{YYYY}/{MM}/{DD}",
    }),
  ];
  const store = makeStore(sources);
  let seenUrl = null;
  const fetchImpl = async (url) => {
    seenUrl = url;
    return fakeResponse({
      body: JSON.stringify({
        items: [{ articles: [{ article: "ChatGPT", views: 42, rank: 1 }] }],
      }),
    });
  };
  const result = await runner.runCentralIngest({ fetchImpl, store, now: NOW });
  assert.equal(
    seenUrl,
    "https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access/2026/12/08",
  );
  assert.equal(result.sources[0].insertedCount, 1);
  assert.equal(result.sources[0].healthStatus, "ok");
  assert.equal(store.signals.get("wikipedia_th|https://th.wikipedia.org/wiki/ChatGPT").title, "ChatGPT");
});

// ------------------------------------------------------- migration contract

test("migration creates source_registry and raw_signals with the seeded zero-auth sources", () => {
  const sql = fs.readFileSync(
    path.join(ROOT, "supabase/migrations/20261210000000_central_zero_auth_ingestion.sql"),
    "utf8",
  );
  assert.match(sql, /create table if not exists public\.source_registry/);
  assert.match(sql, /source_key text primary key/);
  assert.match(sql, /lane text not null check \(lane in \('fast', 'media', 'global', 'authority'\)\)/);
  assert.match(sql, /parser_kind text not null check \([\s\S]*'google_trends_rss', 'wikipedia_pageviews', 'rss', 'atom'/);
  assert.match(sql, /source_tier integer not null check \(source_tier in \(1, 2, 3\)\)/);
  assert.match(sql, /health_status text not null default 'unknown'/);
  assert.match(sql, /consecutive_failures integer not null default 0/);
  assert.match(sql, /on conflict \(source_key\) do nothing/);

  for (const key of [
    "google_trends_th", "wikipedia_th", "gnews_th_marketing", "gnews_th_pantip",
    "brandbuffet", "brandinside", "techsauce", "marketingoops", "thestandard",
    "thumbsup", "producthunt", "hackernews",
  ]) {
    assert.ok(sql.includes(`'${key}'`), `seed includes ${key}`);
  }
  assert.ok(sql.includes("https://trends.google.com/trending/rss?geo=TH"));
  assert.ok(sql.includes("https://wikimedia.org/api/rest_v1/metrics/pageviews/top/th.wikipedia/all-access/{YYYY}/{MM}/{DD}"));
  assert.ok(sql.includes("https://www.brandbuffet.in.th/feed/"));
  assert.ok(sql.includes("https://brandinside.asia/feed/"));
  assert.ok(sql.includes("https://techsauce.co/feed/"));
  assert.ok(sql.includes("https://www.marketingoops.com/feed/"));
  assert.ok(sql.includes("https://thestandard.co/feed/"));
  assert.ok(sql.includes("https://www.thumbsup.in.th/feed/"));
  assert.ok(sql.includes("https://www.producthunt.com/feed"));
  assert.ok(sql.includes("https://news.ycombinator.com/rss"));
  assert.ok(sql.includes("%E0%B8%81%E0%B8%B2%E0%B8%A3%E0%B8%95%E0%B8%A5%E0%B8%B2%E0%B8%94"));
  assert.ok(sql.includes("site:pantip.com"));

  assert.match(sql, /create table if not exists public\.raw_signals/);
  assert.match(sql, /source_key text not null references public\.source_registry\(source_key\) on delete cascade/);
  assert.match(sql, /unique \(source_key, canonical_url\)/);
  assert.match(sql, /expires_at timestamptz not null default now\(\) \+ interval '14 days'/);
  assert.match(sql, /raw_signals_lane_ingested_idx[\s\S]*\(lane, ingested_at desc\)/);
  assert.match(sql, /raw_signals_source_ingested_idx[\s\S]*\(source_key, ingested_at desc\)/);
  assert.match(sql, /raw_signals_expires_at_idx[\s\S]*\(expires_at\)/);
  assert.match(sql, /alter table public\.source_registry enable row level security/);
  assert.match(sql, /alter table public\.raw_signals enable row level security/);
  assert.match(sql, /create or replace function public\.prune_expired_raw_signals\(\)[\s\S]*returns integer[\s\S]*security definer/);
  assert.match(sql, /revoke all on function public\.prune_expired_raw_signals\(\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.prune_expired_raw_signals\(\) to service_role/);
});

test("cron route and vercel.json wire the 4-hourly central-ingest schedule", () => {
  const route = fs.readFileSync(
    path.join(ROOT, "apps/web/app/api/cron/central-ingest/route.ts"),
    "utf8",
  );
  assert.match(route, /export const runtime = "nodejs"/);
  assert.match(route, /export const maxDuration = 60/);
  assert.match(route, /timingSafeEqual/);
  assert.match(route, /CRON_SECRET/);
  assert.ok(route.includes('process.env.NODE_ENV === "development"'));
  assert.ok(route.includes('process.env.VERCEL_ENV !== "production"'));
  assert.ok(route.includes('"localhost"') && route.includes('"127.0.0.1"'));
  assert.match(route, /\{ status: 400/);
  assert.ok(route.includes('"Cache-Control": "no-store"'));
  assert.ok(route.includes("runCentralIngest"));

  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, "apps/web/vercel.json"), "utf8"));
  assert.ok(
    vercel.crons.some((c) => c.path === "/api/cron/central-ingest" && c.schedule === "0 */4 * * *"),
  );
});

test("cron route auth: secret required when set; localhost-dev only otherwise; lane validated", async () => {
  const calls = [];
  const route = load("apps/web/app/api/cron/central-ingest/route.ts", {
    "@/lib/central-ingest/runner": {
      runCentralIngest: async (opts) => {
        calls.push(opts);
        return {
          ok: true,
          lane: opts.lane,
          checkedAt: NOW.toISOString(),
          pruned: 2,
          totals: { sources: 0, parsed: 0, inserted: 0, ok: 0, stale: 0, error: 0 },
          sources: [],
        };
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
    // Secret set: missing/wrong bearer -> 401, correct bearer -> 200, bad lane -> 400.
    setEnv({ CRON_SECRET: "s3cret", NODE_ENV: "production", VERCEL_ENV: "production" });
    let res = await route.GET(new Request("http://localhost:3000/api/cron/central-ingest"));
    assert.equal(res.status, 401);
    res = await route.GET(
      new Request("http://localhost:3000/api/cron/central-ingest", {
        headers: { authorization: "Bearer wrong" },
      }),
    );
    assert.equal(res.status, 401);
    res = await route.GET(
      new Request("http://localhost:3000/api/cron/central-ingest?lane=bogus", {
        headers: { authorization: "Bearer s3cret" },
      }),
    );
    assert.equal(res.status, 400);
    res = await route.GET(
      new Request("http://localhost:3000/api/cron/central-ingest?lane=fast", {
        headers: { authorization: "Bearer s3cret" },
      }),
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const body = await res.json();
    assert.deepEqual(Object.keys(body).sort(), ["checkedAt", "lane", "ok", "pruned", "sources", "totals"]);
    assert.equal(body.lane, "fast");
    assert.equal(calls.at(-1).lane, "fast");

    // No secret: production env -> 404 even on localhost.
    setEnv({ CRON_SECRET: undefined, NODE_ENV: "production", VERCEL_ENV: "production" });
    res = await route.GET(new Request("http://localhost:3000/api/cron/central-ingest"));
    assert.equal(res.status, 404);

    // No secret: development + localhost -> allowed (default lane=all).
    setEnv({ CRON_SECRET: undefined, NODE_ENV: "development", VERCEL_ENV: undefined });
    res = await route.GET(new Request("http://127.0.0.1:3000/api/cron/central-ingest"));
    assert.equal(res.status, 200);
    assert.equal(calls.at(-1).lane, "all");

    // No secret: development but non-local host -> 404.
    res = await route.GET(new Request("https://example.com/api/cron/central-ingest"));
    assert.equal(res.status, 404);

    // No secret: development localhost but VERCEL_ENV=production -> 404.
    setEnv({ CRON_SECRET: undefined, NODE_ENV: "development", VERCEL_ENV: "production" });
    res = await route.GET(new Request("http://localhost:3000/api/cron/central-ingest"));
    assert.equal(res.status, 404);
  } finally {
    setEnv(saved);
  }
});
