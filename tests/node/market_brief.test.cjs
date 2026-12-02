const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

test("the Overview action builds a public plan, persists it, and replays one run per key", async () => {
  const queries = [];
  const runs = new Map();
  let latest = null;
  let begins = 0;
  let finishes = 0;
  let finishCalls = 0;
  const finishStatuses = [];
  let finishError = false;
  let gnewsError = false;
  let previousReads = 0;
  let profileStatus = "ok";
  let competitorStatus = "ok";
  let currentProfile = {
    business_name: "Refill Supply",
    products: "refill packaging",
    audience: "hotels",
    goals: "secret margin target",
    market: "Thailand",
  };
  let enabledSources = ["web"];
  const competitor = {
    id: "c1",
    workspaceId: "own",
    name: "Bay Hotel Supplies",
    aliases: [],
    urls: [],
    category: "",
    notes: "",
    confirmed: true,
    createdAt: "",
    updatedAt: "",
  };
  const item = {
    url: "https://hotel.example/notice",
    title: "Hotel notice",
    body: "Refill packaging",
    published: "2026-11-20",
    source: "web",
    author: "Hotel",
  };
  const runStore = {
    beginMarketBriefRun: async ({ workspaceId, idempotencyKey, scopeKey }) => {
      const id = `${workspaceId}:${idempotencyKey}`;
      const existing = runs.get(id);
      if (existing === "running") return { kind: "busy" };
      if (existing) return { kind: "replay", result: existing };
      begins += 1;
      runs.set(id, "running");
      return { kind: "started", runId: "run-1", scopeKey };
    },
    finishMarketBriefRun: async ({ workspaceId, idempotencyKey, status, result }) => {
      finishCalls += 1;
      if (finishError) throw new Error("write failed");
      finishStatuses.push(status);
      runs.set(`${workspaceId}:${idempotencyKey}`, result);
      latest = result;
      finishes += 1;
    },
    readLatestMarketBriefRun: async () => latest,
    readPreviousMarketBriefRun: async () => {
      previousReads += 1;
      return null;
    },
  };
  const action = loadTsModule(path.resolve("apps/web/lib/analysis/check-market.ts"), {
    "next/cache": { revalidatePath() {} },
    "@/lib/ai/store": {
      readBusinessProfileResult: async () =>
        profileStatus === "error"
          ? { status: "error" }
          : currentProfile
            ? { status: "ok", value: currentProfile }
            : { status: "empty" },
    },
    "@/lib/collect/agent-reach": { collectReachWeb: async (query) => {
      queries.push(query);
      return { items: [item], errors: [] };
    } },
    "@/lib/collect/sources": { collectGnews: async (query) => {
      queries.push(`gnews:${query}`);
      return { items: [], errors: gnewsError ? ["HTTP 500"] : [] };
    } },
    "@/lib/data/competitors": {
      readCompetitorsResult: async () =>
        competitorStatus === "ok" ? { status: "ok", value: [competitor] } : { status: "error" },
    },
    "@/lib/data/market-brief-runs": runStore,
    "@/lib/integrations/settings": {
      getIntegrationSettings: async () =>
        enabledSources.map((sourceId) => ({ sourceId, enabled: true, keyHint: null })),
    },
    "@/lib/variant": { assertWritable() {} },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => "own",
      requireWorkspacePermission: async (permission) => assert.equal(permission, "collect.run"),
    },
  });
  const key = "request-key-0000000001";
  await assert.rejects(action.checkMarketSources("other", "hotel", key));

  const result = await action.checkMarketSources("own", "", key);
  assert.equal(result.status, "found");
  assert.equal(result.version, 2);
  assert.equal(result.plan.questions.length, 3);
  assert.deepEqual(queries, [
    "refill packaging hotels thailand",
    "refill packaging thailand",
    "bay hotel supplies",
  ]);
  assert.equal(queries.some((query) => query.includes("secret")), false);
  assert.equal(result.findings.length, 1);
  assert.equal(result.comparison.baseline, true);
  assert.equal(finishes, 1);
  assert.equal(previousReads, 1);

  assert.deepEqual(await action.checkMarketSources("own", "", key), result);
  assert.equal(begins, 1);
  assert.equal(finishes, 1);
  assert.equal(previousReads, 1);
  assert.deepEqual(queries, [
    "refill packaging hotels thailand",
    "refill packaging thailand",
    "bay hotel supplies",
  ]);

  runs.set("own:request-key-0000000002", "running");
  assert.equal(
    (await action.checkMarketSources("own", "", "request-key-0000000002")).status,
    "running",
  );
  await assert.rejects(action.checkMarketSources("own", "", "short"));

  await action.checkMarketSources("own", "", "request-key-0000000003");
  assert.equal(queries.length, 6);
  assert.equal(finishes, 2);
  assert.equal(previousReads, 2);
  assert.deepEqual(queries.slice(3), [
    "refill packaging hotels thailand",
    "refill packaging thailand",
    "bay hotel supplies",
  ]);

  await action.checkMarketSources("own", "hotel refill", "request-key-0000000004");
  assert.deepEqual(queries.slice(6), [
    "hotel refill",
    "refill packaging thailand",
    "bay hotel supplies",
  ]);
  assert.equal(previousReads, 3);

  currentProfile = null;
  const empty = await action.checkMarketSources("own", "", "request-key-0000000005");
  assert.equal(empty.status, "no-profile");
  assert.ok(empty.gaps.includes("profile-incomplete"));
  assert.equal(begins, 3);
  assert.equal(queries.length, 9);

  currentProfile = {
    business_name: "Refill Supply",
    products: "refill packaging",
    audience: "hotels",
    goals: "",
    market: "Thailand",
  };
  enabledSources = [];
  const disabled = await action.checkMarketSources("own", "", "request-key-0000000006");
  assert.equal(disabled.status, "disabled");
  assert.ok(disabled.gaps.includes("no-source"));
  assert.equal(begins, 3);
  assert.equal(queries.length, 9);

  currentProfile = {
    business_name: "Refill Supply",
    products: "refill packaging",
    audience: "hotels",
    goals: "",
    market: "Thailand",
  };
  profileStatus = "error";
  enabledSources = ["web"];
  await assert.rejects(action.checkMarketSources("own", "", "request-key-0000000007"));
  assert.equal(begins, 3);
  assert.equal(queries.length, 9);
  assert.equal(finishes, 3);

  profileStatus = "ok";
  competitorStatus = "error";
  const noCompetitors = await action.checkMarketSources("own", "", "request-key-0000000008");
  assert.equal(noCompetitors.status, "found");
  assert.ok(noCompetitors.gaps.includes("competitors-unavailable"));
  assert.equal(noCompetitors.gaps.includes("no-competitors"), false);
  assert.equal(begins, 4);
  assert.deepEqual(queries.slice(9), [
    "refill packaging hotels thailand",
    "refill packaging thailand",
  ]);

  competitorStatus = "ok";
  enabledSources = ["web", "gnews"];
  gnewsError = true;
  const beforeQueries = queries.length;
  const partial = await action.checkMarketSources("own", "", "request-key-0000000009");
  assert.equal(partial.status, "failed");
  assert.equal(partial.findings.length, 1);
  assert.ok(partial.gaps.includes("source-failed:gnews"));
  assert.equal(finishStatuses.at(-1), "failed");
  assert.equal(queries.length, beforeQueries + 4);

  gnewsError = false;
  enabledSources = ["web"];
  finishError = true;
  const beforeSaveQueries = queries.length;
  const beforeSaveCalls = finishCalls;
  const unsaved = await action.checkMarketSources("own", "", "request-key-0000000010");
  assert.equal(unsaved.status, "failed");
  assert.ok(unsaved.gaps.includes("save-failed"));
  assert.equal(finishCalls, beforeSaveCalls + 2);
  assert.equal(queries.length, beforeSaveQueries + 3);
  finishError = false;

  currentProfile = null;
  item.title = "Google Workspace";
  item.body = "สำหรับ SME ในประเทศไทย";
  for (const [index, topic] of ["Google Ads | SME | ประเทศไทย", "Google Ads"].entries()) {
    const brief = await action.checkMarketSources("own", topic, `discovery-offer-key-${index}`);
    assert.equal(brief.status, "empty");
    assert.deepEqual(brief.findings, []);
    const discovery = brief.plan.questions.find((question) => question.kind === "discovery");
    assert.equal(brief.attempts.filter((attempt) => attempt.questionId === discovery.id).length, 1);
  }
});
const { marketEvidence, checkMarketQuestion } = loadTsModule(path.resolve("apps/web/lib/analysis/market-brief.ts"));

test("market evidence keeps product sizes and merges tracking-only copies", () => {
  const row = (query) => ({
    url: "https://packaging.example/bottle?" + query,
    title: "Refill bottles",
    body: "Available to hotels",
    published: "",
  });
  const small = row("size=s&utm_medium=email");
  const large = row("size=l");
  const items = [small, row("size=s"), large, { ...large, url: "javascript:void(0)" }];
  assert.deepEqual(marketEvidence("refill", "hotels", items).map((item) => item.url), [small.url, large.url]);
  assert.deepEqual(marketEvidence("", "", items), []);
});

test("routing respects cached evidence, provider settings, market and permission", async () => {
  const calls = [];
  const input = {
    publicSubject: "Bay Hotel", thaiMarket: false, enabled: new Set(["web", "gnews"]),
    authorize: async () => {}, recentEvidence: [], sufficient: false,
    search: async (source, query) => { calls.push([source, query]); return []; },
  };
  await checkMarketQuestion({ ...input, sufficient: true });
  await checkMarketQuestion({ ...input, enabled: new Set() });
  await assert.rejects(checkMarketQuestion({ ...input, authorize: async () => { throw Error("denied"); } }));
  assert.deepEqual(calls, []);
  await checkMarketQuestion(input);
  assert.deepEqual(calls, [["web", "Bay Hotel"]]);
});
