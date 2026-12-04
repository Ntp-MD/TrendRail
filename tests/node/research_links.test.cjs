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
  const calls = [];
  const rows = [
    { id: "included", keyword: "AI", published: "2020-01-01", created_at: "2026-11-16T00:00:00Z" },
  ];
  const chainable = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          return (resolve) => resolve({ data: rows, error: null, count: rows.length });
        }
        return (...args) => {
          calls.push([prop, ...args]);
          return chainable;
        };
      },
    },
  );
  const fakeClient = { from: () => ({ select: () => chainable }) };
  const { queryItems } = loadTsModule(path.join(web, "lib/data/items-query.ts"), {
    "server-only": {},
    "@/lib/data/collector-stats": {},
    "@/lib/data/read-tables": { itemsTable: () => "items", sourceStatusTable: () => "s" },
    "@/lib/supabase/server": { supabaseAdmin: () => fakeClient },
    "@/lib/variant": { isWritable: () => true },
    "@/lib/workspaces/scoped": { activeWorkspaceId: async () => null },
  });
  const { items } = await queryItems({ keyword: "AI", savedSince: "2026-11-15T00:00:00Z" });
  assert.deepEqual(items.map((item) => item.id), ["included"]);
  assert.ok(
    calls.some(([method, column, value]) => method === "gte" && column === "created_at" && value === "2026-11-15T00:00:00Z"),
    "research window must filter on created_at (collection time), not published",
  );
});
