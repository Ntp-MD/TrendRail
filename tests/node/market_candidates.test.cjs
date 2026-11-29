// Candidate derivation: only public discovery hosts, no directories or known competitors.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const candidates = loadTsModule(path.resolve("apps/web/lib/analysis/market-candidates.ts"));

const plan = {
  scopeKey: "abc12345",
  gaps: [],
  questions: [
    {
      id: "discovery-1",
      kind: "discovery",
      query: "refill packaging hotels",
      sources: ["web"],
      decision: "same-customers",
      missingFact: "recent-offer",
    },
    {
      id: "sector-1",
      kind: "sector",
      query: "refill packaging",
      sources: ["web"],
      decision: "market-direction",
      missingFact: "dated-change",
    },
  ],
};

function finding(overrides = {}) {
  return {
    id: "f1",
    questionId: "discovery-1",
    kind: "discovery",
    title: "Supplier page",
    body: "Refill packaging",
    why: "same-customers",
    url: "https://supplier-a.example/products",
    source: "web",
    author: "Supplier A",
    published: "2026-11-20",
    observedAt: "2026-11-29T12:00:00Z",
    matches: ["refill", "packaging"],
    goalMatch: false,
    limitation: "",
    ...overrides,
  };
}

function run(findings, attempts = [{ questionId: "discovery-1", source: "web" }]) {
  return { questions: [], attempts, findings, gaps: [] };
}

test("discovery hosts become one candidate each while sector findings are ignored", () => {
  const result = candidates.discoverMarketCandidates({
    plan,
    run: run([
      finding(),
      finding({
        id: "f2",
        url: "https://www.supplier-a.example/other?utm_source=email",
        matches: ["refill", "packaging", "hotels"],
      }),
      finding({
        id: "f3",
        questionId: "sector-1",
        kind: "sector",
        url: "https://supplier-b.example",
        author: "Supplier B",
      }),
    ]),
  });
  assert.equal(result.length, 1);
  assert.equal(result[0].key, "supplier-a.example");
  assert.equal(result[0].name, "Supplier A");
  assert.match(result[0].reason, /refill/);
  assert.equal(result[0].findingId, "f2");
});

test("news, directory, known and oversized hosts are refused", () => {
  const longHost = `${"a.".repeat(101)}example`;
  const result = candidates.discoverMarketCandidates({
    plan,
    run: run([
      finding({ id: "news", url: "https://news.google.com/rss/articles/abc" }),
      finding({ id: "social", url: "https://www.facebook.com/supplier" }),
      finding({ id: "known", url: "https://supplier-c.example/page" }),
      finding({ id: "long", url: `https://${longHost}/page` }),
    ]),
    knownUrls: ["https://supplier-c.example/"],
  });
  assert.deepEqual(result, []);
});

test("a gnews-only discovery run yields no candidates", () => {
  const result = candidates.discoverMarketCandidates({
    plan,
    run: run(
      [finding({ source: "gnews", url: "https://news.example/story" })],
      [{ questionId: "discovery-1", source: "gnews" }],
    ),
  });
  assert.deepEqual(result, []);
});

test("the display name falls back to the hostname and the list caps at six", () => {
  const findings = Array.from({ length: 7 }, (_, index) =>
    finding({
      id: `f-${index}`,
      url: `https://supplier-${index}.example/page`,
      author: `supplier-${index}.example`,
    }),
  );
  const result = candidates.discoverMarketCandidates({ plan, run: run(findings) });
  assert.equal(result.length, 6);
  assert.equal(result[0].name, "supplier-0.example");
});
