const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");
const web = path.resolve(__dirname, "../../apps/web");
const { researchItemsHref } = loadTsModule(path.join(web, "lib/data/research-links.ts"));

test("evidence links keep the profile, collection window and literal search terms", () => {
  const scope = new URLSearchParams({ profile: "client A", days: "7" });
  const url = new URL(researchItemsHref(scope, { q: "C++", keyword: "ไทย" }, Date.UTC(2026,10,22)), "http://localhost");
  assert.equal(url.pathname, "/live/items");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    profile: "client A", days: "7", savedSince: "2026-11-15T00:00:00.000Z", q: "C++", keyword: "ไทย",
  });
  assert.equal(scope.has("q"), false);
});

test("a recently collected older publication stays in a research window", async () => {
  const { queryItems } = loadTsModule(path.join(web, "lib/data/items-query.ts"), {
    "server-only": {}, "@/lib/data/collector-stats": {}, "@/lib/data/read-tables": {},
    "@/lib/mock/fixtures": {MOCK_ITEMS: [
      { id: "included", keyword: "AI", published: "2020-01-01", created_at: "2026-11-16T00:00:00Z" },
      { id: "excluded", keyword: "AI", published: "2026-11-16", created_at: "2026-11-14T23:59:59Z" },
    ]},
    "@/lib/supabase/server": {}, "@/lib/variant": {appVariant: () => "mockup"}, "@/lib/workspaces/scoped": {},
  });
  const { items } = await queryItems({ keyword: "AI", savedSince: "2026-11-15T00:00:00Z" });
  assert.deepEqual(items.map((item) => item.id), ["included"]);
});
