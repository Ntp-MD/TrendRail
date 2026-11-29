// Market run comparison: URL matching, update detection and baseline behavior.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const compare = loadTsModule(path.resolve("apps/web/lib/analysis/market-compare.ts"));

function finding(overrides = {}) {
  return {
    id: "f1",
    questionId: "q1",
    kind: "discovery",
    title: "Hotel notice",
    body: "Refill packaging",
    why: "same-customers",
    url: "https://hotel.example/notice",
    source: "web",
    published: "2026-11-20",
    observedAt: "2026-11-29T12:00:00Z",
    matches: ["refill"],
    goalMatch: false,
    limitation: "",
    ...overrides,
  };
}

test("identical runs report unchanged findings", () => {
  const result = compare.compareMarketRuns([finding()], [finding()]);
  assert.equal(result.baseline, false);
  assert.deepEqual(result.changes, [
    { kind: "unchanged", findingId: "f1", previousFindingId: "f1" },
  ]);
});

test("a changed body is updated and a new URL is new", () => {
  const previous = [finding()];
  const current = [
    finding({ id: "f1", body: "Refill packaging now in 500 ml" }),
    finding({ id: "f2", url: "https://other.example/notice", title: "Other notice" }),
  ];
  const result = compare.compareMarketRuns(previous, current);
  assert.deepEqual(result.changes, [
    { kind: "updated", findingId: "f1", previousFindingId: "f1" },
    { kind: "new", findingId: "f2" },
  ]);
});

test("tracking-only URL variants match while product sizes stay separate", () => {
  const previous = [
    finding({ url: "https://hotel.example/notice?utm_source=email", id: "small" }),
  ];
  const current = [
    finding({ url: "https://hotel.example/notice", id: "small" }),
    finding({ url: "https://hotel.example/notice?size=l", id: "large" }),
  ];
  const result = compare.compareMarketRuns(previous, current);
  assert.deepEqual(result.changes, [
    { kind: "unchanged", findingId: "small", previousFindingId: "small" },
    { kind: "new", findingId: "large" },
  ]);
});

test("a null previous run starts a baseline with every finding new", () => {
  const result = compare.compareMarketRuns(null, [finding(), finding({ id: "f2" })]);
  assert.equal(result.baseline, true);
  assert.deepEqual(result.changes, [
    { kind: "new", findingId: "f1" },
    { kind: "new", findingId: "f2" },
  ]);
});
