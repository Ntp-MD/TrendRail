const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const root = path.resolve(__dirname, "../../apps/web");
function setup({ keywords = ["Thailand", "*"], sources = ["youtube", "gnews", "tiktok"], enabled = ["youtube", "gnews"], fail = false, roleDenied = false, workspaceId = "workspace-a" } = {}) {
  const calls = [];
  const query = {
    select: () => query,
    eq(key, value) { calls.push([key, value]); return query; },
    async maybeSingle() { return { data: { keywords, sources } }; },
  };
  const { collectProfile } = loadTsModule(path.join(root, "app/live/(shell)/settings/collect-profile.ts"), {
    "next/cache": { revalidatePath() {} },
    "@/lib/variant": { assertWritable() {} },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission(p) { assert.equal(p, "collect.run"); if (roleDenied) throw Error("Denied"); },
      writeScope: () => ({ workspaceId, ownerId: "owner" }),
    },
    "@/lib/supabase/server": { supabaseAdmin: () => ({ from(table) { assert.equal(table, "profiles"); return query; } }) },
    "@/lib/integrations/settings": { getIntegrationSettings: async () => enabled.map((sourceId) => ({ sourceId, enabled: true })) },
    "@/lib/collect/agent-reach": {
      collectReachWeb: async () => { calls.push("web"); return { items: ["webpage"], errors: [] }; },
    },
    "@/lib/collect/sources": {
      collectYoutube: async (_kw, days) => {
        assert.equal(days, 30);
        calls.push("youtube");
        if (fail) throw Error("HTTP 502");
        return { items: ["video"], errors: [] };
      },
      collectGnews: async () => { calls.push("gnews"); return { items: ["news"], errors: [] }; },
      collectGoogleTrends: async () => { calls.push("google_trends"); return { items: ["trend"], errors: [] }; },
      collectWikipedia: async () => { calls.push("wikipedia"); return { items: ["wiki"], errors: [] }; },
    },
    "@/lib/collect/merge": { mergeItems: async (items, ...scope) => { calls.push([items, ...scope]); return { added: items.length, duplicates: 0, errors: [] }; } },
    "@/lib/log-event": { logEvent() {} },
  });
  return { collectProfile, calls };
}

test("a profile collects public sources directly and saves under its verified scope", async () => {
  const { collectProfile, calls } = setup();
  assert.deepEqual(await collectProfile("profile-a", "Thailand"), {added: 2, duplicates: 0, failed: [], skipped: ["tiktok"]});
  assert.deepEqual(calls, [["id","profile-a"],["workspace_id","workspace-a"],"youtube","gnews",[["video","news"],"Thailand","workspace-a","owner"]]);
});

test("a failed source does not discard successful results, and disabled sources are skipped", async () => {
  const partial = setup({ fail: true });
  assert.deepEqual(await partial.collectProfile("p", "Thailand"), { added: 1, duplicates: 0, failed: ["youtube"], skipped: ["tiktok"] });
  const disabled = setup({ enabled: [], sources: [] });
  assert.deepEqual(await disabled.collectProfile("p", "Thailand"), {added: 0, duplicates: 0, failed: [], skipped: ["youtube","gnews","web","google_trends","wikipedia"]});
  assert.equal(disabled.calls.length, 2);
});

test("missing scope, insufficient permissions or an unsaved keyword never calls a source", async () => {
  for (const opts of [{ workspaceId: null }, { roleDenied: true }, {}]) {
    const { collectProfile, calls } = setup(opts);
    await assert.rejects(collectProfile("p","unlisted"));
    assert.ok(!calls.includes("youtube") && !calls.includes("gnews"));
  }
});

test("the web adapter signs the exact request bytes and maps the private response", async (t) => {
  const secret = "fixture-signing-key";
  const keyName = "SUPABASE_SERVICE_ROLE_KEY";
  const previous = process.env[keyName];
  process.env[keyName] = secret;
  t.after(() => { if (previous === undefined) delete process.env[keyName]; else process.env[keyName] = previous; });
  const { collectReachYoutube } = loadTsModule(path.join(root,"lib/collect/agent-reach.ts"), {"server-only": {}});
  t.mock.method(global, "fetch", async (url, init) => {
    assert.equal(new URL(url).pathname, "/api/reach_youtube");
    assert.equal(JSON.parse(init.body).keyword, "เที่ยวไทย");
    const expected = createHmac("sha256", secret).update(`youtube-search:${init.headers["X-Reach-Time"]}:${init.body}`).digest("hex");
    assert.equal(init.headers["X-Reach-Signature"], expected);
    assert.equal(JSON.stringify(init).includes(secret), false);
    return Response.json({ videos: [{id:"1234567890A", title:"Thai travel", views:null}] });
  });
  const { items } = await collectReachYoutube("เที่ยวไทย");
  assert.equal(items[0].url, "https://www.youtube.com/watch?v=1234567890A");
  assert.equal(items[0].views, null);
  assert.equal(items[0].source, "youtube");
});

test("local dev routes collectReachYoutube to validated loopback URLs and Vercel ignores REACH_YOUTUBE_LOCAL_URL", async (t) => {
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevLocal = process.env.REACH_YOUTUBE_LOCAL_URL;
  const prevVercel = process.env.VERCEL;
  const prevProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-signing-key";
  t.after(() => {
    for (const [k, v] of [
      ["SUPABASE_SERVICE_ROLE_KEY", prevKey],
      ["REACH_YOUTUBE_LOCAL_URL", prevLocal],
      ["VERCEL", prevVercel],
      ["VERCEL_PROJECT_PRODUCTION_URL", prevProdUrl],
    ]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  const { collectReachYoutube } = loadTsModule(path.join(root, "lib/collect/agent-reach.ts"), {
    "server-only": {},
  });

  delete process.env.VERCEL;
  process.env.REACH_YOUTUBE_LOCAL_URL = "http://127.0.0.1:3002/api/reach_youtube";
  const fetched = [];
  t.mock.method(global, "fetch", async (url) => {
    fetched.push(url);
    return Response.json({ videos: [] });
  });
  await collectReachYoutube("python");
  assert.equal(fetched[0], "http://127.0.0.1:3002/api/reach_youtube");

  for (const bad of [
    "http://evil.example/api/reach_youtube",
    "https://127.0.0.1:3002/api/reach_youtube",
    "http://127.0.0.1:3002/other",
    "http://user:pass@127.0.0.1:3002/api/reach_youtube",
    "not-a-url",
  ]) {
    process.env.REACH_YOUTUBE_LOCAL_URL = bad;
    await assert.rejects(collectReachYoutube("python"), /Invalid local function URL/);
  }

  process.env.VERCEL = "1";
  process.env.VERCEL_PROJECT_PRODUCTION_URL = "trendrail.vercel.app";
  process.env.REACH_YOUTUBE_LOCAL_URL = "http://127.0.0.1:3002/api/reach_youtube";
  await collectReachYoutube("python");
  assert.equal(fetched[1], "https://trendrail.vercel.app/api/reach_youtube");
});

test("collectProfile runs web, google_trends, and wikipedia, and wildcard * skips non-ranked sources", async () => {
  const full = setup({
    sources: ["web", "google_trends", "wikipedia"],
    enabled: ["web", "google_trends", "wikipedia"],
  });
  assert.deepEqual(await full.collectProfile("p", "Thailand"), {
    added: 3,
    duplicates: 0,
    failed: [],
    skipped: [],
  });
  assert.deepEqual(full.calls.slice(2), [
    "web",
    "google_trends",
    "wikipedia",
    [["webpage", "trend", "wiki"], "Thailand", "workspace-a", "owner"],
  ]);

  const wildcard = setup({
    sources: ["youtube", "gnews", "web", "google_trends", "wikipedia"],
    enabled: ["youtube", "gnews", "web", "google_trends", "wikipedia"],
  });
  assert.deepEqual(await wildcard.collectProfile("p", "*"), {
    added: 2,
    duplicates: 0,
    failed: [],
    skipped: ["youtube", "gnews", "web"],
  });
  assert.deepEqual(wildcard.calls.slice(2), [
    "google_trends",
    "wikipedia",
    [["trend", "wiki"], "*", "workspace-a", "owner"],
  ]);
});

test("collectReachWeb signs web-search payload with X-Reach-Channel and maps items", async (t) => {
  const secret = "fixture-signing-key";
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = secret;
  t.after(() => {
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  });
  const { collectReachWeb } = loadTsModule(path.join(root, "lib/collect/agent-reach.ts"), {
    "server-only": {},
  });
  t.mock.method(global, "fetch", async (_url, init) => {
    assert.equal(init.headers["X-Reach-Channel"], "web");
    const expected = createHmac("sha256", secret)
      .update(`web-search:${init.headers["X-Reach-Time"]}:${init.body}`)
      .digest("hex");
    assert.equal(init.headers["X-Reach-Signature"], expected);
    return Response.json({
      items: [
        {
          url: "https://example.com/travel",
          title: "Thai Travel Guide",
          body: "Highlights from Bangkok",
          author: "Travel Blog",
          published: "2026-11-20T00:00:00Z",
        },
      ],
    });
  });
  const { items } = await collectReachWeb("เที่ยวไทย");
  assert.equal(items.length, 1);
  assert.equal(items[0].source, "web");
  assert.equal(items[0].url, "https://example.com/travel");
  assert.equal(items[0].channel_url, "https://example.com");
  assert.equal(items[0].published, "2026-11-20T00:00:00.000Z");
});

test("collectGoogleTrends and collectWikipedia parse feeds, decode entities, and filter by keyword or *", async (t) => {
  const { collectGoogleTrends, collectWikipedia } = loadTsModule(
    path.join(root, "lib/collect/sources.ts"),
    {},
  );
  const rss = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
    <item><title>AI &amp; Tech</title><ht:approx_traffic>5000+</ht:approx_traffic><pubDate>Thu, 26 Nov 2026 08:00:00 +0000</pubDate></item>
    <item><title>Bangkok Traffic</title><ht:approx_traffic>200+</ht:approx_traffic><pubDate>Thu, 26 Nov 2026 07:00:00 +0000</pubDate></item>
  </channel></rss>`;
  const wiki = JSON.stringify({
    items: [
      {
        articles: [
          { article: "หน้าหลัก", views: 9999, rank: 1 },
          { article: "AI_Agent", views: 4321, rank: 2 },
          { article: "กรุงเทพมหานคร", views: 1200, rank: 3 },
        ],
      },
    ],
  });

  t.mock.method(global, "fetch", async (url) => {
    if (String(url).includes("trends.google.com")) return new Response(rss, { status: 200 });
    return new Response(wiki, { status: 200 });
  });

  const filteredTrends = await collectGoogleTrends("tech");
  assert.equal(filteredTrends.items.length, 1);
  assert.equal(filteredTrends.items[0].title, "AI & Tech");
  assert.equal(filteredTrends.items[0].source, "google_trends");
  assert.equal(filteredTrends.items[0].body, "Approx. traffic: 5000+");

  const allTrends = await collectGoogleTrends("*");
  assert.equal(allTrends.items.length, 2);

  const filteredWiki = await collectWikipedia("ai");
  assert.equal(filteredWiki.items.length, 1);
  assert.equal(filteredWiki.items[0].title, "AI Agent");
  assert.equal(filteredWiki.items[0].views, 4321);
  assert.equal(filteredWiki.items[0].metric, "views");

  const allWiki = await collectWikipedia("*");
  assert.equal(allWiki.items.length, 2);
});

test("collectGnews strips HTML from <description>, decodes entities, and falls back to title", async (t) => {
  const { collectGnews } = loadTsModule(path.join(root, "lib/collect/sources.ts"), {});
  const gnewsRss = `<?xml version="1.0" encoding="UTF-8"?><rss><channel>
    <item>
      <title>Lunch promo &amp; café news</title>
      <link>https://news.google.com/articles/1</link>
      <pubDate>Thu, 26 Nov 2026 08:00:00 +0000</pubDate>
      <description>&lt;ol&gt;&lt;li&gt;&lt;a href="https://example.com"&gt;179 baht set &amp;amp; free drink&lt;/a&gt;&lt;/li&gt;&lt;/ol&gt;</description>
      <source url="https://news.example">News &amp; Co</source>
    </item>
    <item>
      <title>Plain headline only</title>
      <link>https://news.google.com/articles/2</link>
      <pubDate>Thu, 26 Nov 2026 07:00:00 +0000</pubDate>
    </item>
  </channel></rss>`;

  t.mock.method(global, "fetch", async () => new Response(gnewsRss, { status: 200 }));
  const { items } = await collectGnews("lunch", 30);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "Lunch promo & café news");
  assert.equal(items[0].author, "News & Co");
  assert.equal(items[0].body, "179 baht set & free drink");
  assert.equal(items[1].body, "Plain headline only");
});
