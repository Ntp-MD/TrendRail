// Overview known-URL walkthrough mockup contract: bilingual SSR, offline fixtures, and non-regression.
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
    if (id === "server-only") return {};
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
const { MarketBriefPreview } = loadTsx(path.join(WEB, "components/live/market-brief-preview.tsx"));
const { MOCK_OVERVIEW_WALKTHROUGH, MOCK_PRICE_MONITOR } = loadTsx(
  path.join(WEB, "lib/mock/previews.ts"),
);

test("MOCK_OVERVIEW_WALKTHROUGH uses fictional .example URLs, distinct observations, and keeps THB 99->89 intact", () => {
  assert.match(MOCK_OVERVIEW_WALKTHROUGH.sampleLink, /^https:\/\/[a-z0-9-]+\.example\//);
  assert.match(MOCK_OVERVIEW_WALKTHROUGH.competitor.menuUrl, /^https:\/\/[a-z0-9-]+\.example\//);
  assert.equal(MOCK_OVERVIEW_WALKTHROUGH.observations.baseline.amount, 99);
  assert.equal(MOCK_OVERVIEW_WALKTHROUGH.observations.changed.amount, 119);
  assert.equal(MOCK_OVERVIEW_WALKTHROUGH.observations.unchanged.amount, 119);
  assert.equal(MOCK_OVERVIEW_WALKTHROUGH.observations.failed.outcome, "read_failed");
  assert.equal(MOCK_OVERVIEW_WALKTHROUGH.observations.failed.amount, null);

  for (const src of MOCK_OVERVIEW_WALKTHROUGH.inScopeSources) {
    assert.ok(["web", "gnews", "youtube"].includes(src), `unexpected source ${src}`);
  }

  const siam = MOCK_PRICE_MONITOR.menus.find((m) => m.id === "siam-bento");
  assert.ok(siam);
  assert.equal(siam.observations[0].amount, 99);
  assert.equal(siam.observations[1].amount, 89);
});

test("MarketBriefPreview renders the Overview walkthrough in English and Thai with stable selectors", () => {
  const enHtml = renderToStaticMarkup(React.createElement(MarketBriefPreview, { th: false }));
  assert.match(enHtml, /id="overview-walkthrough"/);
  assert.match(enHtml, /data-walkthrough="start-continue"/);
  assert.match(enHtml, /sakurahouse\.example\/lunch/);
  assert.match(enHtml, /I&#x27;m unsure|I'm unsure/);
  assert.match(enHtml, /Return: new finding/);
  assert.match(enHtml, /Return: no change/);
  assert.match(enHtml, /Return: incomplete check/);

  const thHtml = renderToStaticMarkup(React.createElement(MarketBriefPreview, { th: true }));
  assert.match(thHtml, /id="overview-walkthrough"/);
  assert.match(thHtml, /ยังไม่แน่ใจ/);
  assert.match(thHtml, /กลับมาดู: พบราคาเปลี่ยน/);
  assert.match(thHtml, /กลับมาดู: ราคาคงเดิม/);
  assert.match(thHtml, /กลับมาดู: เช็กไม่สมบูรณ์/);
});

test("MarketBriefPreview stays completely offline with zero Supabase or fetch calls", () => {
  const src = fs.readFileSync(path.join(WEB, "components/live/market-brief-preview.tsx"), "utf8");
  assert.doesNotMatch(src, /supabase|fetch\(/i);
});

const { CompetitorUrlPanel } = loadTsx(path.join(WEB, "components/live/competitor-url-panel.tsx"));

test("manual URL check exposes every approved preview state and keeps the workspace viewer read-only", () => {
  const html = renderToStaticMarkup(React.createElement(MarketBriefPreview, { th: false }));
  for (const state of ["start", "baseline", "changed", "unchanged", "read_failed", "unsupported", "running", "viewer"]) {
    assert.match(html, new RegExp(`<option value="${state}"`));
  }

  const previous = {
    value: 119,
    checkedAt: "2026-11-28T04:45:00Z",
    url: "https://silombento.example/lunch-menu",
    excerpt: "<script>fixture evidence</script>",
  };
  const props = {
    competitors: [{ id: "silom-bento", name: "Silom Bento Kitchen" }],
    initialTargets: [{
      id: "offer", competitorId: "silom-bento", url: previous.url,
      offerLabel: "Lunch set", latest: { status: "unsupported", previous },
    }],
    sourceLinks: false,
    th: false,
  };
  const viewer = renderToStaticMarkup(React.createElement(CompetitorUrlPanel, props));
  assert.match(viewer, /Your role cannot save URLs or start checks/);
  assert.match(viewer, /This page requires JavaScript or restricts access/);
  assert.match(viewer, /Last successfully read price/);
  assert.match(viewer, /THB 119/);
  assert.match(viewer, /&lt;script&gt;fixture evidence/);
  assert.doesNotMatch(viewer, /<button|<form|href=/);

  const member = renderToStaticMarkup(React.createElement(CompetitorUrlPanel, {
    ...props, save: async () => ({ targetId: "offer" }),
    check: async () => ({ status: "running" }),
  }));
  assert.match(member, /Check now/);
  assert.match(member, /Add an offer/);
  const running = renderToStaticMarkup(React.createElement(CompetitorUrlPanel, {
    ...props,
    initialTargets: props.initialTargets.map((target) => ({
      ...target, latest: { status: "running", runId: "existing-check", previous },
    })),
    save: async () => ({ targetId: "offer" }),
    check: async () => { throw Error("must not start a new check"); },
    readResult: async () => ({ status: "unchanged", observation: previous }),
  }));
  assert.match(running, /<button[^>]+>Get check result<\/button>/);
  assert.doesNotMatch(running, /disabled=""|>Check now<\/button>/);
});
