// Deterministic market plan: public queries, source choice, gaps and scope key.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const planner = loadTsModule(path.resolve("apps/web/lib/analysis/market-plan.ts"));

const supplier = {
  business_name: "Refill Supply",
  products: "refill packaging",
  audience: "hotels",
  goals: "grow repeat orders in the south",
  market: "Thailand",
};

const competitors = [
  { name: "Bay Hotel Supplies", confirmed: true },
  { name: "Siam Packaging", confirmed: true },
];

test("the packaging supplier gets public discovery, sector and competitor questions", () => {
  const plan = planner.buildMarketPlan({
    profile: supplier,
    competitors,
    enabled: new Set(["web", "gnews"]),
  });
  const queries = plan.questions.map((question) => question.query);
  assert.equal(plan.questions.length, 4);
  assert.equal(queries[0], "refill packaging hotels thailand");
  assert.equal(plan.questions[0].kind, "discovery");
  assert.deepEqual(plan.questions[0].sources, ["web"]);
  assert.deepEqual(plan.questions[1].sources, ["gnews", "web"]);
  assert.equal(queries.includes("bay hotel supplies"), true);
  assert.equal(queries.includes("siam packaging"), true);
  assert.match(plan.scopeKey, /^[0-9a-f]{8}$/);
});

test("goals never enter an outbound query but change the scope key", () => {
  const plan = planner.buildMarketPlan({
    profile: supplier,
    competitors: [],
    enabled: new Set(["web"]),
  });
  assert.equal(plan.questions.some((question) => question.query.includes("repeat orders")), false);
  const changed = planner.buildMarketPlan({
    profile: { ...supplier, goals: "open a second warehouse" },
    competitors: [],
    enabled: new Set(["web"]),
  });
  assert.notEqual(plan.scopeKey, changed.scopeKey);
});

test("first-run discovery sends offer, buyer and market but keeps the owner's site out of the query", () => {
  const plan = planner.buildMarketPlan({
    profile: null,
    competitors: [],
    enabled: new Set(["web", "gnews"]),
    publicTopic: "Google Ads | SME | ประเทศไทย | itopplus.com",
  });
  assert.equal(plan.questions[0].query, "ผู้ขายหรือผู้ให้บริการ google ads สำหรับ sme ในประเทศไทย");
  assert.ok(plan.questions.every(({ query }) => !query.includes("itopplus.com")));
  assert.ok(!plan.gaps.includes("market-not-thai"));
});

test("a local service produces a different public discovery query", () => {
  const service = planner.buildMarketPlan({
    profile: {
      business_name: "Asok Appointments",
      products: "same-day dental appointments",
      audience: "office workers",
      goals: "fill weekday slots",
      market: "Bangkok",
    },
    competitors: [],
    enabled: new Set(["web"]),
  });
  assert.equal(service.questions[0].query, "same-day dental appointments office workers bangkok");
});

test("Google News stays off when the market is unknown or outside Thailand", () => {
  const noMarket = planner.buildMarketPlan({
    profile: { ...supplier, market: "" },
    competitors: [],
    enabled: new Set(["gnews"]),
  });
  assert.equal(noMarket.questions.length, 0);
  assert.ok(noMarket.gaps.includes("market-unknown"));
  assert.ok(noMarket.gaps.includes("no-question"));

  const outside = planner.buildMarketPlan({
    profile: { ...supplier, market: "Singapore" },
    competitors: [],
    enabled: new Set(["gnews"]),
  });
  assert.equal(outside.questions.length, 0);
  assert.ok(outside.gaps.includes("market-not-thai"));
});

test("a missing profile and disabled sources report gaps instead of guessing", () => {
  const empty = planner.buildMarketPlan({
    profile: null,
    competitors: [],
    enabled: new Set(["web"]),
  });
  assert.equal(empty.questions.length, 0);
  assert.ok(empty.gaps.includes("profile-incomplete"));
  assert.ok(empty.gaps.includes("no-competitors"));

  const disabled = planner.buildMarketPlan({
    profile: supplier,
    competitors: [],
    enabled: new Set(),
  });
  assert.equal(disabled.questions.length, 0);
  assert.ok(disabled.gaps.includes("no-source"));
});

test("five confirmed competitors still fit the four-question cap", () => {
  const plan = planner.buildMarketPlan({
    profile: supplier,
    competitors: Array.from({ length: 5 }, (_, index) => ({
      name: `Competitor ${index + 1}`,
      confirmed: true,
    })),
    enabled: new Set(["web"]),
  });
  assert.equal(plan.questions.length, planner.MARKET_MAX_QUESTIONS);
  assert.equal(plan.questions.filter((question) => question.kind === "competitor").length, 2);
});
