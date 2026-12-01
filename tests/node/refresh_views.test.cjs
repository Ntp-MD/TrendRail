const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const web = path.join(__dirname, "../../apps/web");

function load(relative, mocks, fetch) {
  const source = readFileSync(path.join(web, relative), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", "fetch", compiled)(
    exports,
    (name) => mocks[name] ?? require(name),
    fetch,
  );
  return exports;
}

const workspaceId = "workspace-a";
const video = "a123456789b";
const unavailable = "c123456789d";
const watch = (id) => `https://www.youtube.com/watch?v=${id}`;
const itemId = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const modulePath = "lib/collect/refresh-views.ts";
const html = (videoId, viewCount, status = "OK") => new Response(
  `<script nonce="fixture">var ytInitialPlayerResponse = ${JSON.stringify({
    playabilityStatus: { status },
    videoDetails: { videoId, viewCount },
  })};</script>`,
  { headers: { "Content-Type": "text/html; charset=utf-8" } },
);

function row(n, fields = {}) {
  return {
    id: itemId(n), workspace_id: workspaceId, source: "youtube", url: watch(video),
    views: 21, score: 21, metric: "views", author: "Saved author", channel_url: "Saved channel",
    archived_at: null, deleted_at: null, updated_at: "previous-version", ...fields,
  };
}

function fakeStore(rows) {
  const writes = [];
  return {
    writes,
    from(table) {
      assert.equal(table, "items");
      const predicates = [];
      let patch;
      let one = false;
      const builder = {
        select: () => builder,
        update(value) { patch = value; return builder; },
        eq(key, value) { predicates.push((item) => item[key] === value); return builder; },
        is(key, value) { return builder.eq(key, value); },
        in(key, values) { predicates.push((item) => values.includes(item[key])); return builder; },
        abortSignal: () => builder,
        maybeSingle() { one = true; return builder; },
        then(resolve) {
          const matches = rows.filter((item) => predicates.every((matches) => matches(item)));
          if (patch) {
            for (const item of matches) {
              writes.push({ id: item.id, patch });
              Object.assign(item, patch);
            }
          }
          resolve({ data: one ? matches[0] ?? null : matches.map((item) => ({ ...item })), error: null });
        },
      };
      return builder;
    },
  };
}

test("accepts exact public YouTube video URLs", () => {
  const { youtubeVideoId } = load(modulePath, { "server-only": {}, "@/lib/supabase/server": {} });
  for (const url of [watch(video), `https://youtu.be/${video}?t=12`,
    `https://youtube.com/shorts/${video}`, `https://m.youtube.com/live/${video}`]) {
    assert.equal(youtubeVideoId(url), video);
  }
  for (const url of [`https://youtube.example/watch?v=${video}`,
    `https://youtube.com/watch?v=${video}&v=${unavailable}`,
    "https://youtube.com/playlist", "/watch", watch("invalid")]) {
    assert.equal(youtubeVideoId(url), null);
  }
});

test("updates only active scoped rows, coalesces duplicate videos and keeps prior counts when unavailable", async () => {
  const rows = [
    row(1),
    row(2, { views: 42, score: 42 }),
    row(3, { url: watch(unavailable) }),
    row(4, { source: "tiktok" }),
    row(5, { workspace_id: "another" }),
    row(6, { archived_at: "archived" }),
    row(7, { deleted_at: "deleted" }),
    row(8),
  ];
  const db = fakeStore(rows);
  const calls = [];
  const { refreshYoutubeViews } = load(modulePath, {
    "server-only": {}, "@/lib/supabase/server": { supabaseAdmin: () => db },
  }, async (url, options) => {
    calls.push(url.href);
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    // Another operation changes the last row during its network read.
    rows[7].updated_at = "new-version";
    return url.href === watch(video) ? html(video, "42") : html(unavailable, "99", "LOGIN_REQUIRED");
  });
  const result = await refreshYoutubeViews(workspaceId, rows.map((item) => item.id));
  assert.deepEqual(calls, [watch(video), watch(unavailable)]);
  assert.deepEqual(result, { updated: 1, unchanged: 1, unavailable: 6 });
  assert.deepEqual(db.writes, [{ id: itemId(1), patch: { views: 42, score: 42, metric: "views" } }]);
  assert.equal(rows[0].author, "Saved author");
  assert.equal(rows[0].channel_url, "Saved channel");
  assert.equal(rows[2].views, 21);
});

test("ignores unverifiable responses and malformed counts, while preserving a legitimate zero", async () => {
  const oversized = html(video, "99");
  oversized.headers.set("Content-Length", "5000000");
  for (const [response, expected] of [
    [new Response("Unavailable", { status: 429 }), 21],
    [oversized, 21],
    [html(unavailable, "99"), 21],
    [html(video, "9007199254740992"), 21],
    [html(video, "0 views"), 21],
    [html(video, "0"), 0],
  ]) {
    const item = row(1);
    const { refreshYoutubeViews } = load(modulePath, {
      "server-only": {}, "@/lib/supabase/server": { supabaseAdmin: () => fakeStore([item]) },
    }, async () => response);
    await refreshYoutubeViews(workspaceId, [item.id]);
    assert.equal(item.views, expected);
  }
});

test("blocks oversized or invalid batches before storage and keeps the action scoped to a verified member", async () => {
  const denied = () => assert.fail("must not reach storage");
  const { refreshYoutubeViews, REFRESH_VIEW_LIMIT } = load(modulePath, {
    "server-only": {}, "@/lib/supabase/server": { supabaseAdmin: denied },
  }, denied);
  for (const ids of [["bad"], Array.from({ length: REFRESH_VIEW_LIMIT + 1 }, (_, n) => itemId(n))]) {
    await assert.rejects(refreshYoutubeViews(workspaceId, ids), /Invalid view refresh scope/);
  }
  let mode;
  const { refreshViews } = load("app/live/(shell)/items/refresh-action.ts", {
    "next/cache": {}, "next/navigation": {}, "@/lib/i18n-server": {}, "@/lib/toast": {},
    "@/lib/collect/refresh-views": { refreshYoutubeViews: denied },
    "@/lib/variant": { assertWritable() { if (mode === "mockup") throw Error("mockup"); } },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => workspaceId,
      requireActorId: async () => { if (mode === "guest") throw Error("guest"); },
      requireWorkspacePermission: async (permission) => {
        assert.equal(permission, "collect.run");
        if (mode === "viewer") throw Error("viewer");
      },
    },
  });
  const form = new FormData();
  form.set("workspaceId", "another");
  form.set("itemIds", itemId(1));
  for (mode of ["mockup", "guest", "viewer"]) {
    await assert.rejects(refreshViews(form), new RegExp(mode));
  }
  mode = "workspace";
  await assert.rejects(refreshViews(form), /Workspace changed/);
});

test("reports partial completion and returns to the original list filters", async () => {
  const calls = [];
  const redirected = new Error("redirect");
  const { refreshViews } = load("app/live/(shell)/items/refresh-action.ts", {
    "next/cache": { revalidatePath: (value) => calls.push(value) },
    "next/navigation": { redirect: (value) => { calls.push(value); throw redirected; } },
    "@/lib/i18n-server": { getLang: async () => "en" },
    "@/lib/toast": { flashToast: async (...args) => calls.push(args) },
    "@/lib/collect/refresh-views": {
      REFRESH_VIEW_LIMIT: 12,
      async refreshYoutubeViews(scope, ids) {
        assert.equal(scope, workspaceId);
        assert.deepEqual(ids, [itemId(1), itemId(2)]);
        return { updated: 1, unchanged: 0, unavailable: 1 };
      },
    },
    "@/lib/variant": { assertWritable() {} },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => workspaceId,
      requireActorId: async () => "member",
      requireWorkspacePermission: async () => {},
    },
  });
  const form = new FormData();
  form.set("workspaceId", workspaceId);
  form.set("itemIds", [itemId(1), itemId(2)].join(","));
  form.set("view", "source=youtube&page=2&keyword=Lunch+set");
  await assert.rejects(refreshViews(form), redirected);
  assert.deepEqual(calls, [
    ["Updated: 1 · Kept saved counts for 1 unavailable item", "info"],
    "/live", "/live/items", "/live/items?source=youtube&page=2&keyword=Lunch+set",
  ]);
});
