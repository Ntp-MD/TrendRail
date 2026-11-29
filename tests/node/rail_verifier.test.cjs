const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative, mocks = {}) {
  const filename = path.join(WEB, relative);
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
    if (id.startsWith(".")) return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)), mocks);
    if (id.startsWith("@/")) return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const scope = { mode: "member", workspaceId: "ws-1", accountId: "acct-1", role: "editor" };
const evidence = [
  {
    id: "W:item-1",
    kind: "workspace",
    sourceId: "item-1",
    title: "Lunch promotion",
    content: "Siam Kitchen lunch set is 199 baht.",
    checkedAt: "2026-11-29T00:00:00Z",
    workspaceId: "ws-1",
  },
];

function verifierWith(call) {
  return loadTs("lib/rail/verifier.ts", {
    "@/lib/ai/adapters/sensenova-server": { callServerSenseNova: call },
  });
}

test("verifier returns structured citations for a supported answer", async () => {
  const calls = [];
  const { createRailVerifier } = verifierWith(async (prompt) => {
    calls.push(prompt);
    return {
      ok: true,
      text: JSON.stringify({
        ok: true,
        citations: [{ claim: "Lunch set is 199 baht", evidenceIds: ["W:item-1"] }],
      }),
      model: "test",
    };
  });
  const result = await createRailVerifier().verify({
    answer: "The lunch set is 199 baht.",
    evidence,
    scope,
    lang: "en",
  });
  assert.deepEqual(result, {
    ok: true,
    citations: [{ claim: "Lunch set is 199 baht", evidenceIds: ["W:item-1"] }],
  });
  assert.match(calls[0], /W:item-1/);
});

test("verifier rejects cross-workspace evidence before calling the model", async () => {
  let called = false;
  const { createRailVerifier } = verifierWith(async () => {
    called = true;
    return { ok: true, text: "{}" };
  });
  const result = await createRailVerifier().verify({
    answer: "Private fact",
    evidence: [{ ...evidence[0], workspaceId: "ws-2" }],
    scope,
    lang: "en",
  });
  assert.equal(result.ok, false);
  assert.equal(result.issues[0].code, "scope_violation");
  assert.equal(called, false);
});

test("verifier rejects missing citations and unknown evidence IDs", async () => {
  const missing = verifierWith(async () => ({
    ok: true,
    text: JSON.stringify({ ok: true, citations: [] }),
    model: "test",
  }));
  const missingResult = await missing.createRailVerifier().verify({
    answer: "The lunch set is 199 baht.",
    evidence,
    scope,
    lang: "en",
  });
  assert.equal(missingResult.ok, false);
  assert.equal(missingResult.issues[0].code, "missing_citation");

  const unknown = verifierWith(async () => ({
    ok: true,
    text: JSON.stringify({
      ok: true,
      citations: [{ claim: "Fact", evidenceIds: ["W:other"] }],
    }),
    model: "test",
  }));
  const unknownResult = await unknown.createRailVerifier().verify({
    answer: "Fact",
    evidence,
    scope,
    lang: "en",
  });
  assert.equal(unknownResult.ok, false);
  assert.equal(unknownResult.issues[0].code, "missing_citation");
});

test("verifier retries once with a stricter prompt and then abstains", async () => {
  let calls = 0;
  const { createRailVerifier } = verifierWith(async () => {
    calls += 1;
    return {
      ok: true,
      text: JSON.stringify({
        ok: false,
        issues: [{ code: "unsupported_claim", detail: "Unsupported price" }],
      }),
      model: "test",
    };
  });
  const result = await createRailVerifier().verifyWithRetry({
    answer: "The lunch set is 199 baht.",
    evidence,
    scope,
    lang: "en",
  });
  assert.equal(calls, 2);
  assert.equal(result.ok, false);
  assert.equal(result.issues[0].code, "unsupported_claim");
});

test("verifier rejects stale evidence and reported arithmetic or injection failures", async () => {
  const stale = verifierWith(async () => ({ ok: true, text: "{}" }));
  const staleResult = await stale.createRailVerifier().verify({
    answer: "Old fact",
    evidence: [{ ...evidence[0], publishedAt: "2020-01-01T00:00:00Z" }],
    scope,
    lang: "en",
  });
  assert.equal(staleResult.ok, false);
  assert.equal(staleResult.issues[0].code, "stale_evidence");

  for (const code of ["arithmetic", "injection"]) {
    const verifier = verifierWith(async () => ({
      ok: true,
      text: JSON.stringify({ ok: false, issues: [{ code, detail: "Rejected" }] }),
      model: "test",
    }));
    const result = await verifier.createRailVerifier().verify({
      answer: "Unsafe answer",
      evidence,
      scope,
      lang: "en",
    });
    assert.equal(result.ok, false);
    assert.equal(result.issues[0].code, code);
  }
});

test("high-risk classifier catches comparisons, aggregates, and predictions", () => {
  const { isHighRiskRailQuestion } = loadTs("lib/rail/verifier.ts");
  assert.equal(isHighRiskRailQuestion("Compare our competitors"), true);
  assert.equal(isHighRiskRailQuestion("How many items did we save?"), true);
  assert.equal(isHighRiskRailQuestion("Will sales grow next month?"), true);
  assert.equal(isHighRiskRailQuestion("What is Price monitor?"), false);
});
