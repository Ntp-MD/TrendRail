// Keep intentionally distinct source lists and AI kinds from drifting silently.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

test("TypeScript and Python source lists keep their intended distinct values", () => {
  const types = read("apps/web/lib/types.ts");
  assert.match(types, /"youtube" \| "gnews" \| "tiktok" \| "facebook" \| "fbads" \| "ttads" \| "gdelt"/);

  const query = read("apps/web/lib/data/items-query.ts");
  assert.match(
    query,
    /KNOWN_SOURCES = \["youtube", "gnews", "tiktok", "facebook", "fbads", "ttads"\]/,
  );

  const db = read("backend/db.py");
  assert.match(
    db,
    /SOURCES = \("youtube", "gnews", "tiktok", "facebook", "fbads", "ttads", "gdelt", "manual"\)/,
  );
});

test("runtime AI kinds match the SQL check constraint", () => {
  const store = read("apps/web/lib/ai/store.ts");
  const runtime = new Set(
    [...store.matchAll(/export const (\w+)_KIND = "(\w+)" as const/g)].map((m) => m[2]),
  );
  const sql = read("supabase/migrations/20261117020000_ai_kinds.sql");
  const check = sql.match(/check \(kind in \(([^)]+)\)\)/);
  assert.ok(check, "AI kind check constraint not found");
  const allowed = new Set([...check[1].matchAll(/'(\w+)'/g)].map((m) => m[1]));
  assert.deepEqual([...runtime].sort(), [...allowed].sort());
});
