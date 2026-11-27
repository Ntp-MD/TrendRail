// Multi-mode Brain pure contracts, competitors validator, copy/paste bridge, and provenance.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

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
      return loadTs(path.join(WEB, `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const contracts = loadTs(path.join(WEB, "lib/ai/contracts.ts"));
const prompts = loadTs(path.join(WEB, "lib/ai/prompts.ts"));
const analysisDoc = loadTs(path.join(WEB, "lib/analysis/document.ts"));

test("assertNoSecretsInPayload blocks API keys, auth headers, and token strings", () => {
  assert.equal(contracts.assertNoSecretsInPayload({ ok: true, nested: ["safe"] }).ok, true);
  assert.equal(contracts.assertNoSecretsInPayload({ apiKey: "123" }).ok, false);
  assert.equal(contracts.assertNoSecretsInPayload({ nested: { authorization: "Bearer x" } }).ok, false);
  assert.equal(contracts.assertNoSecretsInPayload({ text: "key AIzaSyTest12345678901234567890" }).ok, false);
  assert.equal(contracts.assertNoSecretsInPayload({ text: "sk-or-v1-abcdef1234567890" }).ok, false);
});

test("validateCompetitorInput enforces name, URL protocols, caps, and notes", () => {
  assert.equal(contracts.validateCompetitorInput({ name: "  " }).ok, false);
  assert.equal(contracts.validateCompetitorInput({ name: "a".repeat(121) }).ok, false);
  assert.equal(
    contracts.validateCompetitorInput({ name: "Shop", urls: ["javascript:alert(1)"] }).ok,
    false,
  );
  assert.equal(
    contracts.validateCompetitorInput({
      name: "Shop",
      urls: Array.from({ length: 11 }, (_, i) => `https://x${i}.example`),
    }).ok,
    false,
  );
  const ok = contracts.validateCompetitorInput({
    name: "Siam Kitchen",
    aliases: "ครัวสยาม, Siam Kitchen BKK",
    urls: "https://siamkitchen.example/lunch",
    category: "Office lunch",
    notes: "179 baht set",
    confirmed: true,
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value.aliases, ["ครัวสยาม", "Siam Kitchen BKK"]);
  assert.deepEqual(ok.value.urls, ["https://siamkitchen.example/lunch"]);
  assert.equal(ok.value.confirmed, true);
});

test("parseCompetitorListText splits mixed separators and deduplicates case-insensitively", () => {
  assert.deepEqual(
    contracts.parseCompetitorListText("Aroma Coffee, aroma coffee;\nRoast Lab | Third Wave"),
    ["Aroma Coffee", "Roast Lab", "Third Wave"],
  );
});

test("validateProvenance and document validation preserve v1 backwards compatibility", () => {
  assert.equal(
    contracts.validateProvenance({ mode: "client_api", provider: "openrouter", model: "google/gemini-2.5-flash" }).mode,
    "client_api",
  );
  assert.equal(
    contracts.validateProvenance({ mode: "owner", provider: "gemini", apiKey: "secret" }),
    null,
  );

  const legacyDoc = {
    question: "Which offer wins?",
    context: {},
    snapshots: [{ id: "s1", channel: "facebook", url: "https://a.example", excerpt: "199", metrics: [] }],
    rows: [{ id: "r1", snapshotId: "s1", message: "199", offer: "199", terms: [], note: "", includeInCsv: true }],
    findings: [{ id: "f1", text: "finding", snapshotIds: ["s1"] }],
    keywords: [],
    gaps: [],
  };
  assert.deepEqual(analysisDoc.validateDocument(legacyDoc), []);
  assert.deepEqual(
    analysisDoc.validateDocument({
      ...legacyDoc,
      provenance: { mode: "client_mcp", provider: "external_mcp", model: "copy-paste-json-v1" },
    }),
    [],
  );
  assert.ok(
    analysisDoc.validateDocument({
      ...legacyDoc,
      provenance: { mode: "invalid", provider: "gemini" },
    }).length > 0,
  );
});

test("buildCopyPasteBrief attaches only confirmed competitors and parseCopyPasteResult filters ungrounded IDs", () => {
  const brief = prompts.buildCopyPasteBrief({
    question: "Which lunch offers cost less than ours?",
    context: { businessName: "Sakura House" },
    competitors: [
      {
        id: "1",
        workspaceId: "ws",
        name: "Confirmed Rival",
        aliases: [],
        urls: ["https://confirmed.example"],
        category: "Lunch",
        notes: "",
        confirmed: true,
        createdAt: "",
        updatedAt: "",
      },
      {
        id: "2",
        workspaceId: "ws",
        name: "Unconfirmed Draft",
        aliases: [],
        urls: [],
        category: "",
        notes: "",
        confirmed: false,
        createdAt: "",
        updatedAt: "",
      },
    ],
    snapshots: [
      {
        id: "s1",
        channel: "facebook",
        url: "https://confirmed.example/promo",
        title: "Weekday set",
        message: "179 baht Mon-Fri",
        offer: "179 baht",
      },
    ],
  });
  assert.ok(brief.includes("Confirmed Rival"));
  assert.equal(brief.includes("Unconfirmed Draft"), false);

  const fenced = [
    "```json",
    JSON.stringify({
      rows: [{ snapshotId: "s1", offer: "179 baht", terms: ["Mon-Fri"] }],
      findings: [
        { text: "Rival priced at 179 baht", snapshotIds: ["s1", "bogus-id"] },
        { text: "Hallucinated only", snapshotIds: ["bogus-id"] },
      ],
      coverageGaps: ["Portion sizes missing"],
    }),
    "```",
  ].join("\n");
  const res = prompts.parseCopyPasteResult(fenced, ["s1"]);
  assert.equal(res.ok, true);
  assert.equal(res.findings.length, 1);
  assert.deepEqual(res.findings[0].snapshotIds, ["s1"]);
  assert.deepEqual(res.coverageGaps, ["Portion sizes missing"]);
  assert.equal(res.warnings.length, 2);

  assert.equal(prompts.parseCopyPasteResult("not json", ["s1"]).ok, false);
  assert.equal(
    prompts.parseCopyPasteResult(
      JSON.stringify({ findings: [{ text: "Leak", snapshotIds: ["s1"], apiKey: "AIzaSySecretKey1234567890123" }] }),
      ["s1"],
    ).ok,
    false,
  );
});
