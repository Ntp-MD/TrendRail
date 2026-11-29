// Market brief panel: findings, provenance, limitations, gaps and bilingual copy.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");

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
const { MarketBriefPanel } = loadTsx(path.join(WEB, "components/live/market-brief-panel.tsx"));

const question = {
  id: "discovery-1",
  kind: "discovery",
  query: "refill packaging hotels",
  sources: ["web"],
  decision: "same-customers",
  missingFact: "recent-offer",
};

const result = {
  version: 2,
  status: "found",
  name: "Refill Supply",
  scopeKey: "abc12345",
  checkedAt: "2026-11-29T12:00:00Z",
  plan: { questions: [question], gaps: [] },
  questions: [],
  attempts: [],
  findings: [
    {
      id: "f1",
      questionId: "discovery-1",
      kind: "discovery",
      title: "Hotel notice",
      body: "Refill packaging available",
      why: "same-customers",
      url: "https://hotel.example/notice",
      source: "web",
      published: "",
      observedAt: "2026-11-29T12:00:00Z",
      matches: ["refill", "hotels"],
      goalMatch: true,
      limitation: "Publication date unknown",
    },
  ],
  gaps: ["no-source", "source-failed:web"],
  comparison: { baseline: false, changes: [{ kind: "new", findingId: "f1" }] },
};

test("the panel renders evidence, why it matters, provenance, limitation and gaps", () => {
  const html = renderToStaticMarkup(
    React.createElement(MarketBriefPanel, {
      result,
      plannedQuestions: [question],
      th: false,
    }),
  );
  assert.match(html, /Market brief/);
  assert.match(html, /Hotel notice/);
  assert.match(html, /Why it matters/);
  assert.match(html, /serves the same customers/i);
  assert.match(html, /Publication date unknown/);
  assert.match(html, /Matches a goal/);
  assert.match(html, /New/);
  assert.match(html, /Could not check Web search/);
  assert.match(html, /href="\/live\/sources"/);
  assert.match(html, /href="https:\/\/hotel\.example\/notice"/);
  assert.match(html, /Questions checked \(1\)/);
});

test("the panel speaks Thai for the same finding", () => {
  const html = renderToStaticMarkup(
    React.createElement(MarketBriefPanel, {
      result,
      plannedQuestions: [question],
      th: true,
    }),
  );
  assert.match(html, /รายงานตลาด/);
  assert.match(html, /ทำไมต้องสนใจ/);
  assert.match(html, /ตรงกับเป้าหมาย/);
  assert.match(html, /ไม่ระบุวันที่/);
});

test("a missing profile points to the business profile and runs nothing", () => {
  const empty = {
    ...result,
    status: "no-profile",
    findings: [],
    plan: { questions: [], gaps: ["profile-incomplete"] },
    gaps: ["profile-incomplete"],
  };
  const html = renderToStaticMarkup(
    React.createElement(MarketBriefPanel, {
      result: empty,
      plannedQuestions: [],
      th: false,
    }),
  );
  assert.match(html, /href="\/live\/settings\?section=business"/);
  assert.match(html, /business profile/i);
});

test("a comparable run with no changes says so", () => {
  const unchanged = {
    ...result,
    comparison: { baseline: false, changes: [{ kind: "unchanged", findingId: "f1" }] },
  };
  const html = renderToStaticMarkup(
    React.createElement(MarketBriefPanel, {
      result: unchanged,
      plannedQuestions: [question],
      th: false,
    }),
  );
  assert.match(html, /No new change found in the sources checked/);
});

test("an existing brief shows the questions that were actually checked", () => {
  const planned = [{ ...question, id: "planned-new", query: "a brand new query" }];
  const html = renderToStaticMarkup(
    React.createElement(MarketBriefPanel, {
      result,
      plannedQuestions: planned,
      th: false,
    }),
  );
  assert.match(html, /Questions checked \(1\)/);
  assert.match(html, /refill packaging hotels/);
  assert.doesNotMatch(html, /a brand new query/);
});

test("a changed profile scope labels the old brief and asks for a new one", () => {
  const html = renderToStaticMarkup(
    React.createElement(MarketBriefPanel, {
      result,
      plannedQuestions: [question],
      scopeChanged: true,
      th: false,
    }),
  );
  assert.match(html, /business profile changed since this brief/i);
  assert.match(html, /Create a new brief/i);
});

test("a failed save is surfaced instead of looking like a complete brief", () => {
  const unsaved = { ...result, status: "failed", gaps: ["save-failed"] };
  const html = renderToStaticMarkup(
    React.createElement(MarketBriefPanel, {
      result: unsaved,
      plannedQuestions: [question],
      th: false,
    }),
  );
  assert.match(html, /could not be saved/i);
  assert.match(html, /reloading may lose these findings/i);
});
