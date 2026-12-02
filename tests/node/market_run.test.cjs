// Market run executor: budget, reuse, authorization, failures and findings.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const runner = loadTsModule(path.resolve("apps/web/lib/analysis/market-run.ts"));
const NOW = () => new Date("2026-11-29T12:00:00Z");

function question(overrides = {}) {
  return {
    id: "discovery-1",
    kind: "discovery",
    query: "refill packaging hotels",
    sources: ["web"],
    decision: "same-customers",
    missingFact: "recent-offer",
    ...overrides,
  };
}

function evidence(overrides = {}) {
  return {
    url: "https://packaging.example/bottle",
    title: "Refill packaging",
    body: "Available to hotels",
    published: "2026-11-20",
    source: "web",
    observedAt: "2026-11-20T10:00:00Z",
    ...overrides,
  };
}

test("the executor never exceeds six calls and marks unstarted questions skipped", async () => {
  const calls = [];
  const plan = {
    scopeKey: "abc12345",
    gaps: [],
    questions: Array.from({ length: 4 }, (_, index) =>
      question({ id: `q-${index}`, query: `refill packaging ${index}`, sources: ["web", "gnews"] }),
    ),
  };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [],
    authorize: async () => {},
    search: async (source, query) => {
      calls.push([source, query]);
      return [];
    },
    now: NOW,
  });
  assert.equal(calls.length, 6);
  assert.equal(run.attempts.length, 6);
  assert.equal(run.questions.at(-1).status, "skipped");
});

test("an identical query is reused instead of calling the provider twice", async () => {
  const calls = [];
  const plan = {
    scopeKey: "abc12345",
    gaps: [],
    questions: [
      question({ id: "q-1", query: "refill packaging" }),
      question({ id: "q-2", query: "refill packaging" }),
    ],
  };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [],
    authorize: async () => {},
    search: async (source, query) => {
      calls.push([source, query]);
      return [evidence()];
    },
    now: NOW,
  });
  assert.deepEqual(calls, [["web", "refill packaging"]]);
  assert.equal(run.attempts.length, 1);
  assert.deepEqual(run.questions.map((row) => row.status), ["found", "found"]);
  assert.equal(run.findings.length, 1);
});

test("fresh matching evidence produces zero provider calls", async () => {
  let calls = 0;
  const plan = { scopeKey: "abc12345", gaps: [], questions: [question()] };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [
      evidence({ observedAt: "2026-11-28T12:00:00Z", query: "refill packaging hotels" }),
    ],
    authorize: async () => {},
    search: async () => {
      calls += 1;
      return [];
    },
    now: NOW,
  });
  assert.equal(calls, 0);
  assert.equal(run.questions[0].status, "found");
  assert.equal(run.findings.length, 1);
});

test("structured discovery requires the offer in fresh and cached evidence", async () => {
  const query = "ผู้ขายหรือผู้ให้บริการ Google Ads สำหรับ SME ในประเทศไทย";
  const unrelated = [
    evidence({ title: "สำหรับสมาชิก", body: "กิจกรรมในชุมชน" }),
    evidence({ title: "Google Workspace", body: "บริการสำหรับ SME ในประเทศไทย" }),
    evidence({ title: "Google", body: "Ads for a different service" }),
    evidence({ title: "Google AdSense", body: "บริการโฆษณา" }),
  ];
  const relevant = evidence({ url: "https://agency.example/ads", title: "บริการ Google Ads", body: "" });
  const input = {
    plan: { gaps: [], questions: [question({ query })] },
    discoveryOffer: "Google Ads",
    recentEvidence: unrelated.map((row) => ({ ...row, query, observedAt: NOW().toISOString() })),
    authorize: async () => {},
    now: NOW,
  };
  const mixed = await runner.runMarketPlan({ ...input, search: async () => [...unrelated, relevant] });
  assert.deepEqual(mixed.findings.map((row) => row.url), [relevant.url]);
  assert.equal(mixed.questions[0].calls, 1);
  const empty = await runner.runMarketPlan({ ...input, search: async () => unrelated });
  assert.deepEqual(empty.findings, []);
  assert.equal(empty.attempts[0].outcome, "empty");
  assert.equal(empty.questions[0].status, "empty");
});

test("recent evidence for a different query does not suppress the call", async () => {
  let calls = 0;
  const plan = { scopeKey: "abc12345", gaps: [], questions: [question()] };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [
      evidence({ observedAt: "2026-11-28T12:00:00Z", query: "a different sector query" }),
    ],
    authorize: async () => {},
    search: async () => {
      calls += 1;
      return [];
    },
    now: NOW,
  });
  assert.equal(calls, 1);
  assert.equal(run.questions[0].status, "empty");
});

test("authorization is checked before every call and stops the run on denial", async () => {
  let checks = 0;
  let calls = 0;
  const plan = {
    scopeKey: "abc12345",
    gaps: [],
    questions: [question({ sources: ["web", "gnews"] })],
  };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [],
    authorize: async () => {
      checks += 1;
      if (checks === 2) throw new Error("denied");
    },
    search: async () => {
      calls += 1;
      return [];
    },
    now: NOW,
  });
  assert.equal(calls, 1);
  assert.equal(run.attempts.length, 1);
  assert.ok(run.gaps.includes("authorization-changed"));
});

test("a failed source is recorded and the next source still runs", async () => {
  const calls = [];
  const plan = {
    scopeKey: "abc12345",
    gaps: [],
    questions: [question({ sources: ["web", "gnews"] })],
  };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [],
    authorize: async () => {},
    search: async (source) => {
      calls.push(source);
      if (source === "web") throw new Error("HTTP 502");
      return [evidence({ source: "gnews" })];
    },
    now: NOW,
  });
  assert.deepEqual(calls, ["web", "gnews"]);
  assert.deepEqual(
    run.attempts.map((attempt) => attempt.outcome),
    ["failed", "found"],
  );
  assert.equal(run.questions[0].status, "found");
  assert.ok(run.gaps.includes("source-failed:web"));
});

test("tracking-only copies merge while product sizes stay separate", async () => {
  const small = evidence({
    url: "https://packaging.example/bottle?size=s&utm_medium=email",
    title: "Refill bottle small",
  });
  const large = evidence({
    url: "https://packaging.example/bottle?size=l",
    title: "Refill bottle large",
  });
  const plan = { scopeKey: "abc12345", gaps: [], questions: [question()] };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [],
    authorize: async () => {},
    search: async () => [
      small,
      { ...small, url: "https://packaging.example/bottle?size=s" },
      large,
    ],
    now: NOW,
  });
  assert.deepEqual(
    run.findings.map((finding) => finding.url),
    ["https://packaging.example/bottle?size=s", "https://packaging.example/bottle?size=l"],
  );
});

test("goal-matched findings rank first without leaking goals into queries", async () => {
  const calls = [];
  const plan = {
    scopeKey: "abc12345",
    gaps: [],
    questions: [question({ query: "refill packaging" })],
  };
  const run = await runner.runMarketPlan({
    plan,
    goals: ["hotel expansion"],
    recentEvidence: [],
    authorize: async () => {},
    search: async (source, query) => {
      calls.push([source, query]);
      return [
        evidence({ url: "https://plain.example", title: "Refill packaging", body: "" }),
        evidence({ url: "https://hotel.example", title: "Refill hotel", body: "" }),
      ];
    },
    now: NOW,
  });
  assert.equal(run.findings[0].url, "https://hotel.example/");
  assert.equal(run.findings[0].goalMatch, true);
  assert.equal(run.findings[1].goalMatch, false);
  assert.deepEqual(calls, [["web", "refill packaging"]]);
  assert.equal(JSON.stringify(run.attempts).includes("hotel expansion"), false);
});

test("a finding without a date records the limitation and keeps the question decision", async () => {
  const plan = { scopeKey: "abc12345", gaps: ["no-competitors"], questions: [question()] };
  const run = await runner.runMarketPlan({
    plan,
    recentEvidence: [],
    authorize: async () => {},
    search: async () => [evidence({ published: "" })],
    now: NOW,
  });
  assert.equal(run.gaps.includes("no-competitors"), true);
  assert.equal(run.findings[0].why, "same-customers");
  assert.equal(run.findings[0].limitation, "Publication date unknown");
});
