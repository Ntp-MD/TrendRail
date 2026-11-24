// Keep intentionally distinct source lists and AI kinds from drifting silently.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

test("TypeScript and Python source lists keep their intended distinct values", () => {
  const types = read("apps/web/lib/types.ts");
  assert.ok(types.includes('import type storedSources from "../../../backend/source_keys.json"'));
  assert.ok(types.includes('export type Source = Exclude<keyof typeof storedSources, "manual">'));

  const query = read("apps/web/lib/data/items-query.ts");
  assert.match(
    query,
    /KNOWN_SOURCES = \["youtube", "gnews", "tiktok", "facebook", "fbads", "ttads"\]/,
  );

  const db = read("backend/db.py");
  assert.ok(db.includes('SOURCES = tuple(json.loads((ROOT / "source_keys.json").read_text'));

  const stored = Object.keys(JSON.parse(read("backend/source_keys.json")));
  const sql = read("supabase/migrations/20261124090000_thai_signal_sources.sql");
  for (const [table, expected] of [
    ["items", stored],
    ["source_status", stored.filter((source) => source !== "manual")],
  ]) {
    const constraint = sql.match(
      new RegExp(
        `add constraint ${table}_source_check\\s+check \\(source in \\(([^)]+)\\)\\)`,
        "i",
      ),
    );
    assert.ok(constraint, table);
    const allowed = [...constraint[1].matchAll(/'(\w+)'/g)].map((match) => match[1]);
    assert.deepEqual(allowed.sort(), [...expected].sort(), table);
  }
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
