const assert = require("node:assert/strict");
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
  assert.deepEqual(await disabled.collectProfile("p", "Thailand"), {added: 0, duplicates: 0, failed: [], skipped: ["youtube","gnews","google_trends","wikipedia"]});
  assert.equal(disabled.calls.length, 2);
});

test("missing scope, insufficient permissions or an unsaved keyword never calls a source", async () => {
  for (const opts of [{ workspaceId: null }, { roleDenied: true }, {}]) {
    const { collectProfile, calls } = setup(opts);
    await assert.rejects(collectProfile("p","unlisted"));
    assert.ok(!calls.includes("youtube") && !calls.includes("gnews"));
  }
});

test("collectProfile runs google_trends and wikipedia, and wildcard * skips non-ranked sources", async () => {
  const full = setup({
    sources: ["google_trends", "wikipedia"],
    enabled: ["google_trends", "wikipedia"],
  });
  assert.deepEqual(await full.collectProfile("p", "Thailand"), {
    added: 2,
    duplicates: 0,
    failed: [],
    skipped: [],
  });
  assert.deepEqual(full.calls.slice(2), [
    "google_trends",
    "wikipedia",
    [["trend", "wiki"], "Thailand", "workspace-a", "owner"],
  ]);

  const wildcard = setup({
    sources: ["youtube", "gnews", "google_trends", "wikipedia"],
    enabled: ["youtube", "gnews", "google_trends", "wikipedia"],
  });
  assert.deepEqual(await wildcard.collectProfile("p", "*"), {
    added: 2,
    duplicates: 0,
    failed: [],
    skipped: ["youtube", "gnews"],
  });
  assert.deepEqual(wildcard.calls.slice(2), [
    "google_trends",
    "wikipedia",
    [["trend", "wiki"], "*", "workspace-a", "owner"],
  ]);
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
