// Owner admin dashboard: strict owner gating (Open Access never bypasses
// /admin), gated API routes (401 unauthenticated / 403 non-owner / 200
// owner), tier defaults, and pure overview helpers. Fully offline: the
// Supabase auth client, the admin gate, cron runners, and the service-role
// client are fakes; the modules under test are the real TypeScript sources
// loaded through the transpiler like the other suites.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ID = "22222222-2222-4222-8222-222222222222";
const WORKSPACE_ID = "33333333-3333-4333-8333-333333333333";
const CHUNK_ID = "44444444-4444-4444-8444-444444444444";

process.env.SUPABASE_USER_ID = OWNER_ID;
process.env.OPEN_ACCESS = "1";
delete process.env.VERCEL_ENV;
delete process.env.NEXT_PUBLIC_APP_URL;

function load(relativePath, mocks = {}) {
  const filename = path.resolve(ROOT, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      return load(
        base.endsWith(".ts") ? path.relative(ROOT, base) : `${path.relative(ROOT, base)}.ts`,
        mocks,
      );
    }
    if (id.startsWith("@/")) {
      return load(path.join("apps/web", id.slice(2)) + ".ts", mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function readWeb(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

// ------------------------------------------------------------ strict session

const authState = { user: null, throws: false };
const ssrMock = {
  "@/lib/supabase/ssr": {
    createSupabaseServerClient: async () => ({
      auth: {
        getUser: async () => {
          if (authState.throws) throw new Error("auth read failed");
          return { data: { user: authState.user } };
        },
      },
    }),
  },
};

const adminSession = load("apps/web/lib/auth/admin-session.ts", ssrMock);
const variantCore = load("apps/web/lib/variant-core.ts", {});

test("open access is active in this fixture", () => {
  assert.equal(variantCore.isOpenAccess(), true);
});

test("strict owner session: no Supabase user stays unauthenticated even in Open Access", async () => {
  authState.user = null;
  authState.throws = false;
  const session = await adminSession.getStrictOwnerSession();
  assert.deepEqual(session, { status: "unauthenticated" });
});

test("strict owner session: a non-owner Supabase user is forbidden, not owner", async () => {
  authState.user = { id: OTHER_ID, email: "other@example.com" };
  const session = await adminSession.getStrictOwnerSession();
  assert.equal(session.status, "forbidden");
  assert.deepEqual(session.user, { id: OTHER_ID, email: "other@example.com" });
});

test("strict owner session: the configured owner resolves as owner", async () => {
  authState.user = { id: OWNER_ID, email: "owner@example.com" };
  const session = await adminSession.getStrictOwnerSession();
  assert.equal(session.status, "owner");
  assert.equal(session.user.id, OWNER_ID);
});

test("strict owner session: a failed auth read fails closed as unauthenticated", async () => {
  authState.throws = true;
  const session = await adminSession.getStrictOwnerSession();
  assert.deepEqual(session, { status: "unauthenticated" });
  authState.throws = false;
  authState.user = null;
});

test("strict owner session source calls auth.getUser() and never consults Open Access", () => {
  const source = readWeb("apps/web/lib/auth/admin-session.ts");
  assert.match(source, /auth\.getUser\(\)/);
  assert.doesNotMatch(source, /isOpenAccess/);
  assert.match(source, /isOwner\(/);
});

test("pure classifier mirrors the gate outcomes", () => {
  assert.deepEqual(adminSession.strictOwnerSessionFromUser(null), {
    status: "unauthenticated",
  });
  assert.equal(
    adminSession.strictOwnerSessionFromUser({ id: OTHER_ID, email: null }).status,
    "forbidden",
  );
  assert.equal(
    adminSession.strictOwnerSessionFromUser({ id: OWNER_ID, email: null }).status,
    "owner",
  );
});

// --------------------------------------------------- login + layout wiring

test("login page always renders the real form for /admin targets under Open Access", () => {
  const source = readWeb("apps/web/app/login/page.tsx");
  assert.match(source, /target\.startsWith\("\/admin"\)/);
  assert.match(source, /!isAdminTarget && \(appVariant\(\) !== "prod" \|\| openAccess\)/);
  // Redirect to /admin only happens for a real owner session.
  assert.match(source, /if \(isAdminTarget\) \{[^}]*isOwner\(user\.id\)\) redirect\(target\)/s);
});

test("live layout passes strict-owner showAdmin to Sidebar and MobileNav", () => {
  const source = readWeb("apps/web/app/live/(shell)/layout.tsx");
  assert.match(source, /getStrictOwnerSession\(\)/);
  assert.match(source, /strictOwnerSession\.status === "owner"/);
  assert.equal((source.match(/showAdmin=\{strictOwner\}/g) ?? []).length, 2);
});

test("admin page redirects unauthenticated to login and renders a 403 screen for non-owners", () => {
  const source = readWeb("apps/web/app/admin/page.tsx");
  assert.match(source, /redirect\("\/login\?next=\/admin"\)/);
  assert.match(source, /403 — Owner only/);
  assert.match(source, /getStrictOwnerSession\(\)/);
});

// ------------------------------------------------------------- route gate

const gateState = { status: "owner" };
const gateMock = {
  "@/lib/auth/admin-session": {
    getStrictOwnerSession: async () => {
      if (gateState.status === "unauthenticated") return { status: "unauthenticated" };
      if (gateState.status === "forbidden") {
        return { status: "forbidden", user: { id: OTHER_ID, email: "other@example.com" } };
      }
      return { status: "owner", user: { id: OWNER_ID, email: "owner@example.com" } };
    },
    strictOwnerGateResponse: (session) => {
      if (session.status === "unauthenticated") {
        return Response.json(
          { ok: false, error: "unauthenticated" },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (session.status !== "owner") {
        return Response.json(
          { ok: false, error: "forbidden" },
          { status: 403, headers: { "Cache-Control": "no-store" } },
        );
      }
      return null;
    },
  },
};

const fakeOverview = {
  generated_at: "2026-12-14T00:00:00.000Z",
  unavailable_sections: [],
  quota_daily_cap: 20,
  counts: { sources: 1 },
  sources: [{ source_key: "brandbuffet", name: "Brand Buffet" }],
  chunks: [],
  guest_quota: [],
  workspaces: [],
};

const overviewRoute = load("apps/web/app/api/admin/overview/route.ts", {
  ...gateMock,
  "@/lib/admin/overview": { loadAdminOverview: async () => fakeOverview },
});

test("overview route: unauthenticated gets 401, non-owner 403, owner 200", async () => {
  gateState.status = "unauthenticated";
  assert.equal((await overviewRoute.GET()).status, 401);

  gateState.status = "forbidden";
  assert.equal((await overviewRoute.GET()).status, 403);

  gateState.status = "owner";
  const response = await overviewRoute.GET();
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.overview.sources[0].source_key, "brandbuffet");
});

// ---------------------------------------------------------------- cron POST

const cronCalls = [];
const cronRoute = load("apps/web/app/api/admin/cron/route.ts", {
  ...gateMock,
  "@/lib/central-ingest/runner": {
    runCentralIngest: async (options) => {
      cronCalls.push(["central-ingest", options]);
      return { inserted: 3 };
    },
  },
  "@/lib/central-rag/pipeline": {
    runCentralConsensusPipeline: async () => {
      cronCalls.push(["central-consensus"]);
      return { promoted: 2 };
    },
  },
  "@/lib/central-rag/authority-ingest": {
    runAuthorityIngest: async () => {
      cronCalls.push(["authority-ingest"]);
      return { cards: 1 };
    },
  },
  "@/lib/central-rag/pain-points": {
    runPainPointIngest: async () => {
      cronCalls.push(["pain-points"]);
      return { cards: 2 };
    },
  },
  "@/lib/central-rag/weekly-digest": {
    runWeeklyDigest: async () => {
      cronCalls.push(["weekly-digest"]);
      return { chunks: 4 };
    },
  },
  "@/lib/phase4/morning-brief": {
    morningBriefUnsubscribeSecret: () => "test-unsubscribe-secret",
    runMorningBriefCron: async (options) => {
      cronCalls.push(["morning-brief", options]);
      return { briefs: 1 };
    },
  },
  "@/lib/phase4/crowd-index": {
    runCrowdTrendIndex: async () => {
      cronCalls.push(["crowd-index"]);
      return { cards: 5 };
    },
  },
});

function cronRequest(job) {
  return new Request("http://localhost/api/admin/cron", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ job }),
  });
}

test("cron route: owner triggers a runner and gets { ok, job, durationMs, result }", async () => {
  gateState.status = "owner";
  cronCalls.length = 0;
  const response = await cronRoute.POST(cronRequest("central-ingest"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.job, "central-ingest");
  assert.equal(typeof body.durationMs, "number");
  assert.deepEqual(body.result, { inserted: 3 });
  assert.deepEqual(cronCalls, [["central-ingest", { lane: "all" }]]);
});

test("cron route: morning-brief passes the server secret to the runner, never to the client", async () => {
  gateState.status = "owner";
  cronCalls.length = 0;
  const response = await cronRoute.POST(cronRequest("morning-brief"));
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.doesNotMatch(text, /test-unsubscribe-secret/);
  assert.deepEqual(cronCalls, [["morning-brief", { secret: "test-unsubscribe-secret" }]]);
});

test("cron route: invalid job is 400 and gated callers never reach a runner", async () => {
  gateState.status = "owner";
  cronCalls.length = 0;
  assert.equal((await cronRoute.POST(cronRequest("not-a-job"))).status, 400);
  assert.deepEqual(cronCalls, []);

  gateState.status = "unauthenticated";
  assert.equal((await cronRoute.POST(cronRequest("central-ingest"))).status, 401);
  gateState.status = "forbidden";
  assert.equal((await cronRoute.POST(cronRequest("central-ingest"))).status, 403);
  assert.deepEqual(cronCalls, []);
});

// ------------------------------------------------------------ chunk DELETE

const deleteState = { rows: [{ id: CHUNK_ID }], calls: [] };
function fakeDeleteDb() {
  return {
    from(table) {
      deleteState.calls.push(["from", table]);
      const builder = {
        delete() {
          deleteState.calls.push(["delete"]);
          return builder;
        },
        eq(column, value) {
          deleteState.calls.push(["eq", column, value]);
          return builder;
        },
        select() {
          return Promise.resolve({ data: deleteState.rows, error: null });
        },
      };
      return builder;
    },
  };
}

const chunkRoute = load("apps/web/app/api/admin/chunks/[id]/route.ts", {
  ...gateMock,
  "@/lib/supabase/server": { supabaseAdmin: () => fakeDeleteDb() },
});

const chunkParams = (id) => ({ params: Promise.resolve({ id }) });

test("chunk delete: owner deletes by id (200), missing row is 404, bad id is 400", async () => {
  gateState.status = "owner";
  deleteState.rows = [{ id: CHUNK_ID }];
  deleteState.calls.length = 0;
  const deleted = await chunkRoute.DELETE(new Request("http://localhost/x"), chunkParams(CHUNK_ID));
  assert.equal(deleted.status, 200);
  assert.deepEqual(await deleted.json(), { ok: true, id: CHUNK_ID });
  assert.deepEqual(deleteState.calls[0], ["from", "central_knowledge_chunks"]);

  deleteState.rows = [];
  const missing = await chunkRoute.DELETE(new Request("http://localhost/x"), chunkParams(CHUNK_ID));
  assert.equal(missing.status, 404);

  const bad = await chunkRoute.DELETE(new Request("http://localhost/x"), chunkParams("nope"));
  assert.equal(bad.status, 400);
});

test("chunk delete: unauthenticated 401 and non-owner 403", async () => {
  gateState.status = "unauthenticated";
  assert.equal(
    (await chunkRoute.DELETE(new Request("http://localhost/x"), chunkParams(CHUNK_ID))).status,
    401,
  );
  gateState.status = "forbidden";
  assert.equal(
    (await chunkRoute.DELETE(new Request("http://localhost/x"), chunkParams(CHUNK_ID))).status,
    403,
  );
});

// -------------------------------------------------------------- tier PATCH

const tierCalls = [];
const TIER_DEFAULTS = {
  free: { max_knowledge_files: 5, daily_competitor_monitor: false },
  pro: { max_knowledge_files: -1, daily_competitor_monitor: true },
  agency: { max_knowledge_files: -1, daily_competitor_monitor: true },
};
// Id-aware fake workspace lookup so unknown ids exercise the route's 404.
function trackingWorkspaceDbFactory(seen) {
  return () => ({
    from() {
      const builder = {
        select: () => builder,
        eq: (_column, value) => {
          builder.__workspaceId = value;
          seen.push(value);
          return builder;
        },
        maybeSingle: () =>
          Promise.resolve({
            data: seen.includes(WORKSPACE_ID) && builder.__workspaceId === WORKSPACE_ID
              ? { id: WORKSPACE_ID }
              : null,
            error: null,
          }),
      };
      return builder;
    },
  });
}

const seenWorkspaceIds = [];
const tierRouteTracked = load("apps/web/app/api/admin/workspaces/[id]/tier/route.ts", {
  ...gateMock,
  "@/lib/supabase/server": { supabaseAdmin: trackingWorkspaceDbFactory(seenWorkspaceIds) },
  "@/lib/phase4/tiers": {
    normalizePlanTier: (value) =>
      ["free", "pro", "agency"].includes(value) ? value : null,
    updateWorkspaceTierSettings: async (workspaceId, patch) => {
      tierCalls.push([workspaceId, patch]);
      return {
        ok: true,
        settings: {
          workspace_id: workspaceId,
          plan_tier: patch.plan_tier,
          ...TIER_DEFAULTS[patch.plan_tier],
          morning_brief_enabled: true,
          morning_brief_channel: "email",
          white_label_brand: null,
        },
      };
    },
  },
});
test("tier PATCH: owner updates plan_tier for the workspace in the path", async () => {
  gateState.status = "owner";
  tierCalls.length = 0;
  seenWorkspaceIds.length = 0;
  const response = await tierRouteTracked.PATCH(
    new Request("http://localhost/x", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan_tier: "pro" }),
    }),
    { params: Promise.resolve({ id: WORKSPACE_ID }) },
  );
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.settings.plan_tier, "pro");
  assert.deepEqual(tierCalls, [[WORKSPACE_ID, { plan_tier: "pro" }]]);
});

test("tier PATCH: invalid tier is 400, unknown workspace is 404", async () => {
  gateState.status = "owner";
  const onlyFree = (tier) =>
    new Request("http://localhost/x", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan_tier: tier }),
    });
  assert.equal(
    (await tierRouteTracked.PATCH(onlyFree("enterprise"), {
      params: Promise.resolve({ id: WORKSPACE_ID }),
    })).status,
    400,
  );
  assert.equal(
    (await tierRouteTracked.PATCH(onlyFree("agency"), {
      params: Promise.resolve({ id: CHUNK_ID }),
    })).status,
    404,
  );
});

test("tier PATCH: unauthenticated 401 and non-owner 403", async () => {
  const request = () =>
    new Request("http://localhost/x", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan_tier: "pro" }),
    });
  const params = { params: Promise.resolve({ id: WORKSPACE_ID }) };
  gateState.status = "unauthenticated";
  assert.equal((await tierRouteTracked.PATCH(request(), params)).status, 401);
  gateState.status = "forbidden";
  assert.equal((await tierRouteTracked.PATCH(request(), params)).status, 403);
  gateState.status = "owner";
});

// ------------------------------------------------------------- tier defaults

const tiers = load("apps/web/lib/phase4/tiers.ts", {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("pure tier helpers must not touch Supabase");
    },
  },
});

test("tier entitlements: free 5 files/manual, pro unlimited/daily, agency unlimited/daily", () => {
  const free = tiers.getTierEntitlements("free");
  assert.equal(free.max_knowledge_files, 5);
  assert.equal(free.daily_competitor_monitor, false);

  const pro = tiers.getTierEntitlements("pro");
  assert.equal(pro.max_knowledge_files, -1);
  assert.equal(pro.daily_competitor_monitor, true);

  const agency = tiers.getTierEntitlements("agency");
  assert.equal(agency.max_knowledge_files, -1);
  assert.equal(agency.daily_competitor_monitor, true);
});

test("buildDefaultTierSettings syncs max_knowledge_files and daily monitor per tier", () => {
  assert.deepEqual(tiers.buildDefaultTierSettings(WORKSPACE_ID, "free"), {
    workspace_id: WORKSPACE_ID,
    plan_tier: "free",
    morning_brief_enabled: true,
    morning_brief_channel: "email",
    white_label_brand: null,
    max_knowledge_files: 5,
    daily_competitor_monitor: false,
  });
  const pro = tiers.buildDefaultTierSettings(WORKSPACE_ID, "pro");
  assert.equal(pro.max_knowledge_files, -1);
  assert.equal(pro.daily_competitor_monitor, true);

  const unknown = tiers.buildDefaultTierSettings(WORKSPACE_ID, "enterprise");
  assert.equal(unknown.plan_tier, "free");
  assert.equal(unknown.max_knowledge_files, 5);
});

test("sanitizeTierSettingsPatch syncs entitlement defaults when plan_tier changes", () => {
  const toAgency = tiers.sanitizeTierSettingsPatch({ plan_tier: "agency" }, { plan_tier: "free" });
  assert.equal(toAgency.ok, true);
  assert.equal(toAgency.patch.max_knowledge_files, -1);
  assert.equal(toAgency.patch.daily_competitor_monitor, true);

  const toFree = tiers.sanitizeTierSettingsPatch({ plan_tier: "free" }, { plan_tier: "pro" });
  assert.equal(toFree.ok, true);
  assert.equal(toFree.patch.max_knowledge_files, 5);
  assert.equal(toFree.patch.daily_competitor_monitor, false);
  assert.equal(toFree.patch.white_label_brand, null);

  const invalid = tiers.sanitizeTierSettingsPatch({ plan_tier: "enterprise" }, null);
  assert.equal(invalid.ok, false);
});

// -------------------------------------------------------- overview pure core

const core = load("apps/web/lib/admin/overview-core.ts", {});

test("summarizeGuestQuota aggregates totals, unique guests, and IPs at cap per day", () => {
  const summary = core.summarizeGuestQuota(
    [
      { quota_day: "2026-12-13", ip_hash: "a", used_count: 20 },
      { quota_day: "2026-12-13", ip_hash: "b", used_count: 5 },
      { quota_day: "2026-12-14", ip_hash: "a", used_count: 25 },
      { quota_day: "2026-12-14", ip_hash: "c", used_count: 1 },
      { quota_day: "not-a-day", ip_hash: "z", used_count: 99 },
    ],
    20,
  );
  assert.deepEqual(summary, [
    { quota_day: "2026-12-14", total_requests: 26, unique_guests: 2, ips_at_cap: 1 },
    { quota_day: "2026-12-13", total_requests: 25, unique_guests: 2, ips_at_cap: 1 },
  ]);
  assert.deepEqual(core.summarizeGuestQuota([], 20), []);
});

test("guestQuotaSinceIso returns the first day of the trailing 14-day window", () => {
  assert.equal(core.guestQuotaSinceIso(new Date("2026-12-14T12:00:00.000Z"), 14), "2026-12-01");
});

test("extractSourceDomains dedupes in order and ignores junk", () => {
  assert.deepEqual(
    core.extractSourceDomains([
      { source_domain: "a.example" },
      { source_domain: "a.example" },
      { source_domain: "b.example" },
      { no_domain: true },
      "junk",
    ]),
    ["a.example", "b.example"],
  );
  assert.deepEqual(core.extractSourceDomains(null), []);
});

test("chunk filters: tier, evergreen, and weekly digest shapes", () => {
  const chunks = [
    { id: "1", title: "High", confidence_tier: "high_consensus", cluster_key: "k1", is_evergreen: false },
    { id: "2", title: "Corr", confidence_tier: "corroborated", cluster_key: "k2", is_evergreen: false },
    { id: "3", title: "Ever", confidence_tier: "evergreen", cluster_key: "k3", is_evergreen: true },
    { id: "4", title: "Auth", confidence_tier: "high_consensus", cluster_key: "k4", is_evergreen: true },
    { id: "5", title: "Weekly Industry Digest — tech (2026-W50)", confidence_tier: "high_consensus", cluster_key: "digest-2026-W50-tech", is_evergreen: false },
  ];
  const ids = (filter) => core.filterAdminChunks(chunks, filter).map((chunk) => chunk.id);
  assert.deepEqual(ids("all"), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(ids("high_consensus"), ["1", "4", "5"]);
  assert.deepEqual(ids("corroborated"), ["2"]);
  assert.deepEqual(ids("evergreen"), ["3", "4"]);
  assert.deepEqual(ids("weekly_digest"), ["5"]);
});

test("countBrainMemories counts valid payloads and reports null for junk", () => {
  const payload = {
    memories: [
      { text: "ชอบกาแฟ", kind: "fact", createdAt: "2026-12-01T00:00:00.000Z" },
      { text: "เป้า Q1", kind: "decision", createdAt: "2026-12-02T00:00:00.000Z" },
    ],
    playbooks: [],
    feedback: [],
  };
  assert.equal(core.countBrainMemories(payload), 2);
  assert.equal(core.countBrainMemories({ nope: true }), null);
  assert.equal(core.countBrainMemories(null), null);
});

// ------------------------------------------------------------- UI wiring

test("admin console renders the four tabs with cron, delete, quota, and tier actions", () => {
  const source = readWeb("apps/web/components/admin/admin-console.tsx");
  for (const label of ["แหล่งข่าวและ Cron", "Central RAG QA", "โควต้า Free Chat", "Workspaces &amp; แพ็กเกจ"]) {
    assert.match(source, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(source, /\/api\/admin\/cron/);
  assert.match(source, /method: "DELETE"/);
  assert.match(source, /\/api\/admin\/chunks\/\$\{/);
  assert.match(source, /\/api\/admin\/workspaces\/\$\{workspaceId\}\/tier/);
  assert.match(source, /method: "PATCH"/);
  assert.match(source, /<h1/);
});

test("admin API routes delegate authorization to the strict owner gate", () => {
  for (const route of [
    "apps/web/app/api/admin/overview/route.ts",
    "apps/web/app/api/admin/cron/route.ts",
    "apps/web/app/api/admin/chunks/[id]/route.ts",
    "apps/web/app/api/admin/workspaces/[id]/tier/route.ts",
  ]) {
    assert.match(readWeb(route), /getStrictOwnerSession\(\)/, route);
    assert.match(readWeb(route), /strictOwnerGateResponse/, route);
  }
});
