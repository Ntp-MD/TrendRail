// Analysis workbench document contract: validation, portable export/import and CSV.
// Pure local adapters only — no Next, no Supabase, no network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

/** Transpile a local TS module (and its local imports) so fixtures need no ts-node hook. */
function loadTs(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      return loadTs(path.resolve(__dirname, "..", "..", "apps/web", `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const MODULE = path.resolve(__dirname, "..", "..", "apps/web/lib/analysis/document.ts");
function load() {
  return loadTs(MODULE);
}

function document() {
  return {
    question: "Which lunch offers should we match?",
    context: { businessName: "Sakura House", topic: "lunch_offers", market: "Bangkok" },
    snapshots: [
      {
        id: "s1",
        itemId: "item-1",
        channel: "facebook",
        url: "https://ads.example/1",
        excerpt: "Weekday lunch set 199 baht",
        publishedAt: null,
        observedAt: "2026-11-20T00:00:00Z",
        metrics: [{ name: "likes", value: 12, unit: "likes" }],
      },
      {
        id: "s2",
        channel: "tiktok",
        url: "https://ads.example/2",
        excerpt: "เซตกลางวัน 249 บาท",
        publishedAt: "2026-11-18T00:00:00Z",
        observedAt: null,
        metrics: [],
      },
    ],
    rows: [
      { id: "r1", snapshotId: "s1", message: "Weekday lunch set", offer: "199 baht", terms: ["weekday"], note: "internal only", includeInCsv: true },
      { id: "r2", snapshotId: "s2", message: "เซตกลางวัน", offer: "249 บาท", terms: ["กลางวัน"], note: "private", includeInCsv: false },
    ],
    findings: [{ id: "f1", text: "Two lunch sets in the sample", snapshotIds: ["s1", "s2"] }],
    keywords: [{ id: "k1", text: "office lunch set", observed: false, rationale: "both ads target office hours", findingId: "f1" }],
    gaps: ["No price for a third competitor"],
  };
}

test("validateDocument accepts a consistent document", () => {
  const { validateDocument } = load();
  assert.deepEqual(validateDocument(document()), []);
});

test("validateDocument keeps confirmed business context in the document", () => {
  const { validateDocument } = load();
  const doc = document();
  doc.context = {
    businessName: "Sakura House",
    products: "Japanese lunch sets",
    audience: "Office workers in Sukhumvit",
    goals: "Grow weekday lunch orders",
    competitors: "Sushi House; Ramen Taro",
    tone: "casual",
  };
  assert.deepEqual(validateDocument(doc), []);
});

test("validateDocument rejects a non-text context field", () => {
  const { validateDocument } = load();
  const doc = document();
  doc.context = { businessName: 42 };
  assert.ok(validateDocument(doc).some((error) => error.includes("context")));
});

test("validateDocument rejects a finding that cites an unknown snapshot", () => {
  const { validateDocument } = load();
  const doc = document();
  doc.findings[0].snapshotIds = ["s1", "missing"];
  assert.ok(validateDocument(doc).some((error) => error.includes("missing")));
});

test("validateDocument rejects a keyword that cites a foreign finding", () => {
  const { validateDocument } = load();
  const doc = document();
  doc.keywords[0].findingId = "f-other";
  assert.ok(validateDocument(doc).some((error) => error.includes("f-other")));
});

test("validateDocument rejects a row with an unknown snapshot", () => {
  const { validateDocument } = load();
  const doc = document();
  doc.rows[0].snapshotId = "s-unknown";
  assert.ok(validateDocument(doc).some((error) => error.includes("s-unknown")));
});

test("buildExport stamps the portable format and version", () => {
  const { ANALYSIS_FORMAT, ANALYSIS_VERSION, buildExport } = load();
  const file = buildExport(document(), { exportedAt: "2026-11-21T00:00:00Z" });
  assert.equal(file.format, ANALYSIS_FORMAT);
  assert.equal(file.version, ANALYSIS_VERSION);
  assert.equal(file.exportedAt, "2026-11-21T00:00:00Z");
  assert.deepEqual(file.document, document());
});

test("parseImport accepts a valid file and reports preview counts", () => {
  const { buildExport, parseImport } = load();
  const file = buildExport(document(), { exportedAt: "2026-11-21T00:00:00Z" });
  const result = parseImport(JSON.stringify(file));
  assert.equal(result.ok, true);
  assert.equal(result.counts.rows, 2);
  assert.equal(result.counts.findings, 1);
});

test("parseImport rejects an unsupported version without a document", () => {
  const { buildExport, parseImport } = load();
  const file = buildExport(document(), { exportedAt: "2026-11-21T00:00:00Z" });
  file.version = 99;
  const result = parseImport(JSON.stringify(file));
  assert.equal(result.ok, false);
  assert.equal(result.document, undefined);
  assert.ok(result.errors.some((error) => error.includes("version")));
});

test("parseImport rejects a file over the size limit", () => {
  const { parseImport } = load();
  const result = parseImport("x".repeat(2 * 1024 * 1024));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("size")));
});

test("parseImport rejects a document with too many rows", () => {
  const { ANALYSIS_MAX_ROWS, buildExport, parseImport } = load();
  const file = buildExport(document(), { exportedAt: "2026-11-21T00:00:00Z" });
  file.document.rows = Array.from({ length: ANALYSIS_MAX_ROWS + 1 }, (_, index) => ({
    id: `r${index}`,
    snapshotId: "s1",
    message: "m",
    offer: "o",
    terms: [],
    note: "",
    includeInCsv: true,
  }));
  const result = parseImport(JSON.stringify(file));
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("rows")));
});

test("suggestFromSelection only returns terms found in cited passages", () => {
  const { suggestFromSelection } = load();
  const doc = document();
  doc.rows[1].terms = ["weekday"];
  const result = suggestFromSelection(doc);
  assert.equal(result.sampleSize, 2);
  assert.ok(result.keywords.some((keyword) => keyword.text === "weekday" && keyword.observed));
  assert.ok(!result.keywords.some((keyword) => keyword.text === "not present"));
  for (const keyword of result.keywords) {
    assert.ok(doc.findings.some((finding) => finding.id === keyword.findingId));
  }
});

test("suggestFromSelection reports unknown metrics without guessing a value", () => {
  const { suggestFromSelection } = load();
  const doc = document();
  const result = suggestFromSelection(doc);
  assert.equal(result.unknownMetrics, 1);
  assert.ok(result.keywords.every((keyword) => keyword.observed));
});

test("suggestFromSelection returns nothing when no passage is cited by a finding", () => {
  const { suggestFromSelection } = load();
  const doc = document();
  doc.findings = [];
  const result = suggestFromSelection(doc);
  assert.deepEqual(result.keywords, []);
  assert.equal(result.sampleSize, 2);
});

test("buildActionCard uses cited passages and never invents a lift", () => {
  const { buildActionCard } = load();
  const result = buildActionCard(document());
  assert.equal(result.ok, true);
  assert.ok(result.action.objective.includes("lunch offers"));
  assert.ok(result.action.evidence.some((item) => item.includes("199 baht")));
  assert.ok(result.action.uncertainty.includes("third competitor"));
  assert.ok(result.action.downside.length > 0);
  assert.ok(result.action.steps.length > 0);
  assert.ok(result.action.successMeasure.includes("unknown"));
});

test("buildActionCard with no cited findings reports the open question", () => {
  const { buildActionCard } = load();
  const doc = document();
  doc.findings = [];
  const result = buildActionCard(doc);
  assert.equal(result.ok, false);
  assert.ok(result.question.includes("lunch offers"));
  assert.deepEqual(result.action, undefined);
});

test("validateDocument rejects an action that cites an unknown finding", () => {
  const { validateDocument } = load();
  const doc = document();
  doc.actions = [
    {
      id: "a1",
      objective: "Match the lunch offer",
      findingIds: ["missing"],
      evidence: [],
      uncertainty: "",
      downside: "",
      steps: [],
      successMeasure: "",
    },
  ];
  assert.ok(validateDocument(doc).some((error) => error.includes("missing")));
});

test("csvProjection keeps Thai text and prefixes formula-like cells", () => {
  const { csvProjection } = load();
  const doc = document();
  doc.rows[0].message = "เซตกลางวัน";
  doc.rows[0].offer = "=SUM(A1)";
  const csv = csvProjection(doc);
  assert.ok(csv.includes("'&#61;SUM") || csv.includes("'=SUM(A1)"));
  assert.ok(csv.includes("เซตกลางวัน"));
  assert.ok(csv.startsWith("\uFEFF"));
});

test("csvProjection omits rows not marked for sharing", () => {
  const { csvProjection } = load();
  const csv = csvProjection(document());
  assert.ok(csv.includes("Weekday lunch set"));
  assert.ok(!csv.includes("เซตกลางวัน"));
  assert.ok(!csv.includes("internal only"));
});

test("buildActionCard adapts to confirmed business context instead of hardcoding restaurants", () => {
  const { buildActionCard } = load();
  const doc = {
    question: "How should we price our B2B IT audit?",
    context: {
      businessName: "CloudSafe Co.",
      audience: "SME IT managers",
      goals: "Book 15 audit calls per month",
    },
    snapshots: [
      {
        id: "s1",
        channel: "google_news",
        url: "https://news.example/it-audit",
        excerpt: "Rival MSP advertises a 9,900 baht initial security assessment.",
        publishedAt: "2026-11-19T00:00:00Z",
        observedAt: null,
        metrics: [],
      },
    ],
    rows: [
      {
        id: "r1",
        snapshotId: "s1",
        message: "Initial audit promo",
        offer: "9,900 baht",
        terms: ["initial assessment"],
        note: "",
        includeInCsv: true,
      },
    ],
    findings: [{ id: "f1", text: "Entry audit priced under 10k baht", snapshotIds: ["s1"] }],
    keywords: [],
    gaps: ["No data on conversion from entry audit to annual contract"],
  };
  const result = buildActionCard(doc);
  assert.equal(result.ok, true);
  const combined = [...result.action.steps, result.action.successMeasure].join("\n");
  assert.ok(combined.includes("CloudSafe Co."));
  assert.ok(combined.includes("SME IT managers"));
  assert.ok(combined.includes("Book 15 audit calls per month"));
  assert.equal(combined.toLowerCase().includes("restaurant"), false);
  assert.equal(combined.toLowerCase().includes("weekday lunch"), false);
  assert.ok(result.action.evidence[0].includes("Google News"));
  assert.ok(result.action.evidence[0].includes("published 2026-11-19"));
});
