const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const web = path.resolve(__dirname, "../../apps/web");
const navigation = loadTsModule(path.join(web, "lib/data/item-return.ts"));

test("item return preserves the list scope and targets the edited row", () => {
  const query = new URLSearchParams({ q: "C++ & AI", source: "gnews", page: "3", size: "50" });
  assert.equal(navigation.itemReturnHref("item 1", String(query)), `/live/items?${query}#item-item%201`);
  assert.equal(navigation.itemReturnHref("a", ""), "/live/items#item-a");
  const url = new URL(navigation.itemReturnHref("a", "https://elsewhere.example/"), "http://localhost");
  assert.equal(url.origin + url.pathname, "http://localhost/live/items");
});

test("saving an edit returns to the same view after a scoped update", async () => {
  const filters = [];
  const query = { update() { return this; }, eq(key, value) { filters.push([key, value]); return this; } };
  const { updateItem } = loadTsModule(path.join(web, "app/live/(shell)/items/actions.ts"), {
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect(url) { throw new Error(url); } },
    "@/lib/data/item-return": navigation,
    "@/lib/supabase/server": { supabaseAdmin: () => ({ from: () => query }) },
    "@/lib/toast": { flashToast() {} },
    "@/lib/variant": { assertWritable() {} },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission(permission) { assert.equal(permission, "items.manage"); },
      writeScope: () => ({ workspaceId: "workspace", ownerId: "owner" }),
    },
  });
  await assert.rejects(updateItem("abc", "page=3&sort=score", new FormData()), {
    message: "/live/items?page=3&sort=score#item-abc",
  });
  assert.deepEqual(filters, [["id", "abc"], ["workspace_id", "workspace"]]);
});
