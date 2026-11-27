// Live health-probe server action & /live/sources toolbar UI tests (offline fixtures).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTsx(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      const base = path.join(WEB, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      return loadTsx(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      return loadTsx(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const i18n = loadTsx(path.join(WEB, "lib/i18n.ts"));

function setupProbe({
  enabled = ["youtube", "gnews", "web", "google_trends", "wikipedia", "tiktok"],
  writableError = false,
  roleDenied = false,
  workspaceId = "workspace-a",
  upsertError = null,
  throwSources = [],
  errorSources = {},
} = {}) {
  const tables = [];
  const upserts = [];
  const revalidated = [];
  const collectorCalls = [];

  const { testEnabledSources } = loadTsx(path.join(WEB, "app/live/(shell)/sources/probe-action.ts"), {
    "server-only": {},
    "next/cache": { revalidatePath: (p) => revalidated.push(p) },
    "@/lib/variant": {
      assertWritable() {
        if (writableError) throw new Error("read-only variant");
      },
    },
    "@/lib/workspaces/scoped": {
      async requireWorkspacePermission(perm) {
        assert.equal(perm, "sources.manage");
        if (roleDenied) throw new Error("Denied");
      },
      async writeScope() {
        return { workspaceId, ownerId: "owner-1" };
      },
    },
    "@/lib/integrations/settings": {
      async getIntegrationSettings(wsId) {
        assert.equal(wsId, workspaceId);
        return enabled.map((sourceId) => ({ sourceId, enabled: true, keyHint: null }));
      },
    },
    "@/lib/collect/agent-reach": {
      async collectReachWeb(kw) {
        collectorCalls.push(["web", kw]);
        if (throwSources.includes("web")) throw new Error(`HTTP 502 ${"x".repeat(400)}`);
        if (errorSources.web) return { items: [], errors: [errorSources.web] };
        return { items: Array(10).fill({}), errors: [] };
      },
    },
    "@/lib/collect/sources": {
      async collectYoutube(kw, days) {
        collectorCalls.push(["youtube", kw, days]);
        if (throwSources.includes("youtube")) throw new Error("YT timeout");
        if (errorSources.youtube) return { items: [], errors: [errorSources.youtube] };
        return { items: Array(12).fill({}), errors: [] };
      },
      async collectGnews(kw, days) {
        collectorCalls.push(["gnews", kw, days]);
        if (throwSources.includes("gnews")) throw new Error("gnews down");
        if (errorSources.gnews) return { items: [], errors: [errorSources.gnews] };
        return { items: Array(8).fill({}), errors: [] };
      },
      async collectGoogleTrends(kw) {
        collectorCalls.push(["google_trends", kw]);
        if (throwSources.includes("google_trends")) throw new Error("trends down");
        if (errorSources.google_trends) return { items: [], errors: [errorSources.google_trends] };
        return { items: Array(20).fill({}), errors: [] };
      },
      async collectWikipedia(kw) {
        collectorCalls.push(["wikipedia", kw]);
        if (throwSources.includes("wikipedia")) throw new Error("wiki down");
        if (errorSources.wikipedia) return { items: [], errors: [errorSources.wikipedia] };
        return { items: Array(15).fill({}), errors: [] };
      },
    },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from(table) {
          tables.push(table);
          assert.equal(table, "source_status", "probe must never touch items or jobs");
          return {
            async upsert(rows, options) {
              upserts.push({ rows, options });
              return { error: upsertError ? { message: upsertError } : null };
            },
          };
        },
      }),
    },
  });

  return { testEnabledSources, tables, upserts, revalidated, collectorCalls };
}

test("testEnabledSources probes enabled web sources read-only, writes source_status, and skips worker sources", async () => {
  const { testEnabledSources, tables, upserts, revalidated, collectorCalls } = setupProbe();
  const result = await testEnabledSources();

  assert.deepEqual(
    result.checked.map((entry) => [entry.source, entry.ok, entry.count, entry.error]),
    [
      ["youtube", true, 12, null],
      ["gnews", true, 8, null],
      ["web", true, 10, null],
      ["google_trends", true, 20, null],
      ["wikipedia", true, 15, null],
    ],
  );
  assert.deepEqual(result.skipped, ["tiktok"]);
  assert.deepEqual(collectorCalls, [
    ["youtube", "news", 7],
    ["gnews", "news", 7],
    ["web", "news"],
    ["google_trends", "*"],
    ["wikipedia", "*"],
  ]);
  assert.deepEqual(tables, ["source_status"]);
  assert.equal(upserts.length, 1);
  assert.deepEqual(upserts[0].options, { onConflict: "workspace_id,source" });
  assert.equal(upserts[0].rows.length, 5);
  for (const row of upserts[0].rows) {
    assert.equal(row.user_id, "owner-1");
    assert.equal(row.workspace_id, "workspace-a");
    assert.equal(typeof row.checked_at, "string");
    assert.ok(!Number.isNaN(Date.parse(row.checked_at)));
  }
  assert.deepEqual(revalidated, ["/live/sources"]);
});

test("testEnabledSources records partial failures with truncated errors without blocking healthy sources", async () => {
  const { testEnabledSources, upserts, revalidated } = setupProbe({
    enabled: ["youtube", "web", "gnews"],
    throwSources: ["web"],
    errorSources: { gnews: "gnews: HTTP 503" },
  });
  const result = await testEnabledSources();

  assert.equal(result.checked.length, 3);
  assert.deepEqual(result.checked[0], { source: "youtube", ok: true, count: 12, error: null });
  assert.equal(result.checked[1].source, "gnews");
  assert.equal(result.checked[1].ok, false);
  assert.equal(result.checked[1].count, 0);
  assert.equal(result.checked[1].error, "gnews: HTTP 503");

  assert.equal(result.checked[2].source, "web");
  assert.equal(result.checked[2].ok, false);
  assert.equal(result.checked[2].count, 0);
  assert.equal(result.checked[2].error.length, 300);

  assert.equal(upserts[0].rows.length, 3);
  assert.deepEqual(revalidated, ["/live/sources"]);
});

test("testEnabledSources makes zero upstream or DB calls when no web sources are enabled", async () => {
  const { testEnabledSources, tables, upserts, revalidated, collectorCalls } = setupProbe({
    enabled: ["tiktok"],
  });
  const result = await testEnabledSources();

  assert.deepEqual(result, { checked: [], skipped: ["tiktok"] });
  assert.equal(collectorCalls.length, 0);
  assert.equal(tables.length, 0);
  assert.equal(upserts.length, 0);
  assert.equal(revalidated.length, 0);
});

test("testEnabledSources fails closed on read-only variants, denied permission, missing workspace, or DB error", async () => {
  for (const opts of [{ writableError: true }, { roleDenied: true }, { workspaceId: null }]) {
    const { testEnabledSources, tables, collectorCalls } = setupProbe(opts);
    await assert.rejects(testEnabledSources());
    assert.equal(collectorCalls.length, 0);
    assert.equal(tables.length, 0);
  }

  const failingWrite = setupProbe({
    enabled: ["gnews"],
    upsertError: "constraint violation",
  });
  await assert.rejects(failingWrite.testEnabledSources(), /constraint violation/);
  assert.equal(failingWrite.revalidated.length, 0);
});

test("SourcesHealthTest renders next to Search Now link, enforces disabled states, and translates EN/TH", () => {
  function renderControl({ lang = "en", enabledSources = ["youtube"], canTest = true, simulate = false } = {}) {
    const provider = {
      useLang: () => lang,
      useT: () => (thai) => i18n.tr(lang, thai),
    };
    const { SourcesHealthTest } = loadTsx(
      path.join(WEB, "components/live/sources-health-test.tsx"),
      {
        "@/app/live/(shell)/sources/probe-action": {
          testEnabledSources: async () => {
            throw new Error("should not run during SSR or simulate");
          },
        },
        "@/components/i18n/language-provider": provider,
      },
    );
    return renderToStaticMarkup(
      React.createElement(
        SourcesHealthTest,
        { enabledSources, canTest, simulate },
        React.createElement("a", { className: "btn btn-ghost btn-sm", href: "/live#search-now" }, i18n.tr(lang, "ไปที่ช่องค้นหา")),
      ),
    );
  }

  const enHtml = renderControl({ lang: "en" });
  assert.match(enHtml, /class="src-summary-actions"/);
  assert.match(enHtml, /<button[^>]*>Test enabled<\/button>/);
  assert.doesNotMatch(enHtml, /<button[^>]*disabled/);
  assert.match(enHtml, /<a class="btn btn-ghost btn-sm" href="\/live#search-now">Go to Search Now<\/a>/);

  const thHtml = renderControl({ lang: "th", simulate: true });
  assert.match(thHtml, />ทดสอบแหล่งที่เปิดใช้</);
  assert.match(thHtml, /ไปที่ช่องค้นหา/);

  assert.match(renderControl({ canTest: false }), /disabled=""/);
  assert.match(renderControl({ enabledSources: [] }), /disabled=""/);
});

test("sources page, layout CSS, and EN i18n keys are wired together", () => {
  const pageSrc = fs.readFileSync(path.join(WEB, "app/live/(shell)/sources/page.tsx"), "utf8");
  const componentSrc = fs.readFileSync(path.join(WEB, "components/live/sources-health-test.tsx"), "utf8");
  const cssSrc = fs.readFileSync(path.join(WEB, "public/assets/css/layout-workspace.css"), "utf8");

  assert.match(pageSrc, /<SourcesHealthTest\b[\s\S]*?href="\/live#search-now"/);
  assert.match(componentSrc, /<ProcessForm\b[\s\S]*?<SubmitButton\b/);
  assert.match(componentSrc, /if \(simulate\)/);
  assert.match(cssSrc, /\.src-summary-actions\s*\{/);
  assert.match(cssSrc, /\.src-summary-actions \.btn\s*\{\s*margin-left:\s*0;\s*\}/);
  assert.match(cssSrc, /\.src-summary-status\s*\{/);

  for (const thai of [
    "ทดสอบแหล่งที่เปิดใช้",
    "กำลังทดสอบแหล่งที่เปิดใช้…",
    "กำลังทดสอบแหล่งข้อมูลที่เปิดใช้งาน",
    "ตรวจสอบการเชื่อมต่อปลายทางโดยไม่บันทึกรายการ",
  ]) {
    assert.ok(Object.hasOwn(i18n.EN, thai), `missing EN mapping for ${thai}`);
    assert.notEqual(i18n.tr("en", thai), thai, `EN translation must differ for ${thai}`);
    assert.equal(i18n.tr("th", thai), thai, `TH stays source copy for ${thai}`);
  }
});
