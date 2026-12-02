// Candidate decisions: workspace scope, permission, confirmation registry link and idempotency.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");
const { marketScopeKey } = loadTsModule(path.resolve("apps/web/lib/analysis/market-plan.ts"));

const topic = "Refill packaging | hotels | Thailand";
const scopeKey = marketScopeKey({ profile: null, enabled: new Set(["web"]), publicTopic: topic });

const DATA = path.resolve("apps/web/lib/data/market-decisions.ts");
const ACTION = path.resolve("apps/web/lib/analysis/market-decision.ts");

const latest = {
  version: 2,
  status: "found",
  name: "Refill Supply",
  scopeKey,
  publicTopic: topic,
  checkedAt: "2026-11-29T12:00:00Z",
  plan: {
    questions: [
      {
        id: "discovery-1",
        kind: "discovery",
        query: "refill packaging hotels",
        sources: ["web"],
        decision: "same-customers",
        missingFact: "recent-offer",
      },
    ],
    gaps: [],
  },
  questions: [],
  attempts: [],
  findings: [
    {
      id: "f1",
      questionId: "discovery-1",
      kind: "discovery",
      title: "Supplier page",
      body: "We offer refill packaging for hotels in Thailand.",
      why: "same-customers",
      url: "https://supplier-a.example/products",
      source: "web",
      author: "Supplier A",
      published: "2026-11-20",
      observedAt: "2026-11-29T12:00:00Z",
      matches: ["refill", "packaging"],
      goalMatch: false,
      limitation: "",
    },
  ],
  gaps: [],
};

function fakeDb({ existing = null, decisionRows = [] } = {}) {
  const calls = {
    tables: [],
    selects: [],
    eq: [],
    updates: [],
    inserts: [],
    upserts: [],
    upsertOptions: [],
  };
  let table = "";
  let action = "";
  let inserted = false;
  const chain = {
    select(columns) {
      action = "select";
      calls.selects.push(columns);
      return chain;
    },
    eq(column, value) {
      calls.eq.push([column, value]);
      return chain;
    },
    update(row) {
      action = "update";
      calls.updates.push(row);
      return chain;
    },
    insert(row) {
      action = "insert";
      inserted = true;
      calls.inserts.push(row);
      return chain;
    },
    upsert(row, options) {
      action = "upsert";
      calls.upserts.push(row);
      calls.upsertOptions.push(options);
      return chain;
    },
    maybeSingle: async () => {
      if (inserted) return { data: { id: "new-c" }, error: null };
      if (action === "select" && table === "competitors") return { data: existing, error: null };
      return { data: null, error: null };
    },
    then: (resolve) =>
      Promise.resolve({
        data: action === "select" && table === "market_candidate_decisions" ? decisionRows : null,
        error: null,
      }).then(resolve),
  };
  const db = {
    from(name) {
      table = name;
      action = "";
      inserted = false;
      calls.tables.push(name);
      return chain;
    },
  };
  return { db, calls };
}

function loadData(db) {
  return loadTsModule(DATA, {
    "server-only": {},
    "@/lib/supabase/server": { supabaseAdmin: () => db },
  });
}

test("confirm updates an existing competitor, appends the source URL and links its id", async () => {
  const { db, calls } = fakeDb({ existing: { id: "c-1", urls: ["https://old.example"] } });
  const data = loadData(db);
  const id = await data.confirmMarketCandidate({
    workspaceId: "ws-1",
    name: "Supplier A",
    url: "https://supplier-a.example/products",
    reason: "refill, packaging",
  });
  assert.equal(id, "c-1");
  assert.equal(calls.updates[0].confirmed, true);
  assert.deepEqual(calls.updates[0].urls, [
    "https://old.example",
    "https://supplier-a.example/products",
  ]);
  assert.ok(calls.eq.some(([column, value]) => column === "name_key" && value === "supplier a"));
});

test("confirm inserts a new confirmed competitor when the name is unseen", async () => {
  const { db, calls } = fakeDb();
  const data = loadData(db);
  const id = await data.confirmMarketCandidate({
    workspaceId: "ws-1",
    name: "Supplier A",
    url: "https://supplier-a.example/products",
    reason: "refill, packaging",
  });
  assert.equal(id, "new-c");
  assert.equal(calls.inserts[0].confirmed, true);
  assert.deepEqual(calls.inserts[0].urls, ["https://supplier-a.example/products"]);
  assert.equal(calls.inserts[0].category, "discovered");
});

test("a decision upserts one row per workspace and candidate key", async () => {
  const { db, calls } = fakeDb();
  const data = loadData(db);
  await data.setMarketCandidateDecision({
    workspaceId: "ws-1",
    candidateKey: "supplier-a.example",
    name: "Supplier A",
    url: "https://supplier-a.example/products",
    decision: "dismissed",
  });
  assert.equal(calls.upserts[0].candidate_key, "supplier-a.example");
  assert.equal(calls.upserts[0].decision, "dismissed");
  assert.equal(calls.upserts[0].competitor_id, null);
  assert.deepEqual(calls.upsertOptions[0], { onConflict: "workspace_id,candidate_key" });
});

test("decisions read back as a workspace map and ignore malformed rows", async () => {
  const { db } = fakeDb({
    decisionRows: [
      { candidate_key: "supplier-a.example", decision: "confirmed" },
      { candidate_key: "supplier-b.example", decision: "dismissed" },
      { candidate_key: "broken.example", decision: "maybe" },
    ],
  });
  const data = loadData(db);
  const map = await data.readMarketCandidateDecisions("ws-1");
  assert.equal(map.get("supplier-a.example"), "confirmed");
  assert.equal(map.get("supplier-b.example"), "dismissed");
  assert.equal(map.has("broken.example"), false);
});

function loadAction({ latestRun = latest, deny = false, workspaceId = "own" } = {}) {
  const calls = { confirm: [], decision: [], revalidate: [] };
  const action = loadTsModule(ACTION, {
    "next/cache": { revalidatePath: (...args) => calls.revalidate.push(args) },
    "@/lib/ai/store": { readBusinessProfileResult: async () => ({ status: "empty" }) },
    "@/lib/integrations/settings": { getIntegrationSettings: async () => [{ sourceId: "web", enabled: true }] },
    "@/lib/data/market-brief-runs": { readLatestMarketBriefRun: async () => latestRun },
    "@/lib/data/competitors": { readCompetitorsResult: async () => ({ status: "ok", value: [] }) },
    "@/lib/data/market-decisions": {
      confirmMarketCandidate: async (input) => {
        calls.confirm.push(input);
        return "c-1";
      },
      setMarketCandidateDecision: async (input) => {
        calls.decision.push(input);
      },
    },
    "@/lib/variant": { assertWritable() {} },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => workspaceId,
      requireWorkspacePermission: async (permission) => {
        assert.equal(permission, "items.manage");
        if (deny) throw new Error("denied");
      },
    },
  });
  return { action, calls };
}

test("confirm re-derives the candidate on the server and links the registry id", async () => {
  const { action, calls } = loadAction();
  await action.decideMarketCandidate("own", "f1", "confirmed");
  assert.equal(calls.confirm.length, 1);
  assert.equal(calls.confirm[0].name, "Supplier A");
  assert.equal(calls.decision[0].decision, "confirmed");
  assert.equal(calls.decision[0].competitorId, "c-1");
  assert.equal(calls.decision[0].candidateKey, "supplier-a.example");
  assert.equal(calls.revalidate.length, 1);
});

test("dismiss writes a decision without touching the competitor registry", async () => {
  const { action, calls } = loadAction();
  await action.decideMarketCandidate("own", "f1", "dismissed");
  assert.equal(calls.confirm.length, 0);
  assert.equal(calls.decision[0].decision, "dismissed");
  assert.equal(calls.decision[0].competitorId, null);
});

test("a foreign finding, denied permission or wrong workspace writes nothing", async () => {
  for (const setup of [
    () => loadAction(),
    () => loadAction({ deny: true }),
    () => loadAction({ workspaceId: "other" }),
    () => loadAction({ latestRun: { ...latest, scopeKey: "stale" } }),
  ]) {
    const { action, calls } = setup();
    await assert.rejects(action.decideMarketCandidate("own", "missing", "confirmed"));
    assert.deepEqual(calls.confirm, []);
    assert.deepEqual(calls.decision, []);
  }
});

test("server confirmation refuses a stored finding with contradictory service coverage", async () => {
  const [finding] = latest.findings;
  const latestRun = {
    ...latest,
    findings: [{ ...finding, body: `${finding.body} We do not deliver to Thailand.` }],
  };
  const { action, calls } = loadAction({ latestRun });
  await assert.rejects(
    action.decideMarketCandidate("own", finding.id, "confirmed"),
    /Candidate unavailable/,
  );
  assert.deepEqual(calls.confirm, []);
  assert.deepEqual(calls.decision, []);
});

test("server confirmation revalidates both stored same-host pages before writing", async () => {
  const [finding] = latest.findings;
  const primary = { ...finding, body: "We offer refill packaging for hotels." };
  const corroboration = {
    title: "Delivery",
    body: "We deliver refill packaging for hotels in Thailand.",
    url: "https://supplier-a.example/delivery",
    observedAt: finding.observedAt,
  };
  const withPage = (page) => ({
    ...latest,
    findings: [{ ...primary, corroboration: page }],
  });
  const good = loadAction({ latestRun: withPage(corroboration) });
  await good.action.decideMarketCandidate("own", primary.id, "confirmed");
  assert.equal(good.calls.confirm.length, 1);
  const wrong = loadAction({ latestRun: withPage({ ...corroboration, url: "https://other.example/" }) });
  await assert.rejects(
    wrong.action.decideMarketCandidate("own", primary.id, "confirmed"),
    /Candidate unavailable/,
  );
  assert.deepEqual(wrong.calls.confirm, []);
});
