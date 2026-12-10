// Phase 4: Proactive Morning Brief, k-anonymous Crowd-Trend Index, and
// tiered monetization / agency controls. Fully offline: fake Supabase
// clients back the tier/unsubscribe routes and cron stores, the persona
// scorer and embedders are the real modules, loaded through the TypeScript
// transpiler like the Phase 2/3 suites.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const NOW = new Date("2026-12-10T12:00:00.000Z");
const SECRET = "phase4-test-unsubscribe-secret";
process.env.MORNING_BRIEF_UNSUBSCRIBE_SECRET = SECRET;
delete process.env.CRON_SECRET;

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
      return load(base.endsWith(".ts") ? path.relative(ROOT, base) : `${path.relative(ROOT, base)}.ts`, mocks);
    }
    if (id.startsWith("@/")) {
      return load(path.join("apps/web", id.slice(2)) + ".ts", mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const SERVER_MOCK = {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a store/client is injected");
    },
  },
};

const brief = load("apps/web/lib/phase4/morning-brief.ts", SERVER_MOCK);
const crowd = load("apps/web/lib/phase4/crowd-index.ts", SERVER_MOCK);
const tiers = load("apps/web/lib/phase4/tiers.ts", SERVER_MOCK);

const WS_A = "11111111-1111-4111-8111-111111111111";
const WS_B = "22222222-2222-4222-8222-222222222222";

function readWeb(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

// ------------------------------------------------------------ fixtures

const bakeryPersona = {
  business_name: "Sakura House",
  products: "Japanese lunch sets and bakery bread",
  audience: "Office workers in Bangkok",
  goals: "Grow weekday lunch orders",
  competitors: "Sushi House",
  watch_topics: ["office lunch"],
};

function briefSignals() {
  return [
    {
      title: "Huawei Watch D3 launched with wearable fitness tracking",
      summary: "Huawei Watch D3 smartwatch brings advanced wearable health sensors to runners",
      url: "https://example.com/huawei-watch-d3",
    },
    {
      title: "Sushi House launches weekday office lunch promotion in Bangkok",
      summary:
        "Sushi House offers weekday office lunch sets for Bangkok office workers to grow lunch orders with Japanese bakery bread",
      url: "https://example.com/sushi-house-lunch",
    },
    {
      title: "Bangkok office workers rush weekday lunch sets from bakery cafes",
      summary:
        "Office workers in Bangkok are buying Japanese lunch sets and bakery bread on weekdays, growing weekday lunch orders",
      url: "https://example.com/office-lunch-rush",
    },
    {
      title: "Japanese lunch sets and sourdough bread draw office lunch crowds",
      summary:
        "Bakery cafes report office workers choosing Japanese lunch sets, bakery bread and sourdough for weekday lunch in Bangkok",
      url: "https://example.com/japanese-lunch-sets",
    },
    {
      title: "Central bank holds rates steady for finance markets",
      summary: "Banking and insurance investment markets watch the central bank decision",
      url: "https://example.com/central-bank",
    },
  ];
}

function competitorUpdates() {
  return [
    {
      competitorName: "Sushi House",
      offerLabel: "Weekday lunch set",
      price: 249,
      previousPrice: 299,
      currency: "THB",
      status: "changed",
      url: "https://example.com/sushi-house",
      checkedAt: "2026-12-10T06:00:00.000Z",
    },
    {
      competitorName: "BreadTalk",
      offerLabel: "Sourdough loaf",
      price: 120,
      currency: "THB",
      status: "unchanged",
      url: "https://example.com/breadtalk",
    },
  ];
}

function crowdSamples(category, count, offset = 0) {
  return Array.from({ length: count }, (_, index) => {
    const n = offset + index + 1;
    return {
      workspaceId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      workspace_id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      category,
      topic: `${category} trends`,
      brand: `SecretBrand${n}XYZ`,
      businessName: `Hidden Bakery ${n}`,
    };
  });
}

// ------------------------------------------------- (a) morning brief

test("(a) Morning Brief picks top 3 persona-matched signals + competitor updates + deep links", () => {
  const token = brief.signUnsubscribeToken(WS_A, SECRET);
  const built = brief.buildMorningBrief({
    workspace: { id: WS_A, name: "Sakura House" },
    persona: bakeryPersona,
    signals: briefSignals(),
    competitorUpdates: competitorUpdates(),
    unsubscribeToken: token,
    now: NOW,
  });

  assert.equal(built.workspaceId, WS_A);
  assert.equal(built.signals.length, 3, "exactly top 3 signals");
  assert.equal(built.topSignals, built.signals);
  const titles = built.signals.map((signal) => signal.title);
  assert.ok(!titles.some((title) => title.includes("Huawei")), `wearable excluded: ${titles}`);
  assert.ok(!titles.some((title) => title.includes("Central bank")), `off-domain excluded: ${titles}`);
  assert.ok(titles[0].includes("Sushi House"), `top match first: ${titles}`);
  // Scores are persona-matcher scores in descending order.
  const scores = built.signals.map((signal) => signal.score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.ok(scores.every((score) => score > 0));

  for (const signal of built.signals) {
    assert.ok(
      signal.deepLink.startsWith("/live/knowledge?handoffPrompt="),
      signal.deepLink,
    );
    assert.ok(signal.handoffPrompt.includes(signal.title.split(" ")[0]));
    assert.equal(decodeURIComponent(signal.deepLink.split("handoffPrompt=")[1]).length > 0, true);
  }

  assert.equal(built.competitorUpdates.length, 2);
  assert.equal(built.competitorUpdates[0].competitorName, "Sushi House");
  assert.match(built.competitorUpdates[0].summary, /THB 299/);
  assert.match(built.competitorUpdates[0].summary, /THB 249/);
  assert.match(built.competitorUpdates[0].summary, /changed/);
  assert.ok(built.competitorUpdates[0].deepLink.startsWith("/live/knowledge?handoffPrompt="));

  // Email HTML + text render both sections and the signed unsubscribe link.
  assert.equal(typeof built.emailHtml, "string");
  assert.ok(built.emailHtml.includes("<h1>"));
  assert.ok(built.emailHtml.includes("Sushi House launches weekday office lunch promotion"));
  assert.ok(built.emailHtml.includes("Competitor updates"));
  assert.ok(built.emailHtml.includes(`/api/brief/unsubscribe?token=${encodeURIComponent(token)}`));
  assert.equal(built.email.html, built.emailHtml);
  assert.ok(built.email.subject.includes("2026-12-10"));
  assert.ok(built.emailText.includes("Unsubscribe: /api/brief/unsubscribe?token="));

  // LINE OA Flex payload mirrors the same content with URI buttons.
  assert.equal(built.line.type, "flex");
  assert.equal(built.lineFlex, built.line);
  assert.equal(built.line.contents.type, "bubble");
  const flexJson = JSON.stringify(built.line);
  assert.ok(flexJson.includes("/live/knowledge?handoffPrompt="));
  assert.ok(flexJson.includes(`/api/brief/unsubscribe?token=${encodeURIComponent(token)}`));
  assert.ok(flexJson.includes("Sushi House"));
  assert.equal(built.unsubscribeUrl, `/api/brief/unsubscribe?token=${encodeURIComponent(token)}`);
  assert.equal(built.unsubscribeLink, built.unsubscribeUrl);

  // Secret-signed variant: buildMorningBrief can sign internally too.
  const signed = brief.buildMorningBrief({
    workspace: { workspaceId: WS_A },
    persona: bakeryPersona,
    signals: briefSignals(),
    competitorUpdates: [],
    unsubscribeSecret: SECRET,
    now: NOW,
  });
  assert.equal(brief.verifyUnsubscribeToken(signed.unsubscribeToken, SECRET), true);
});

test("(a) HMAC unsubscribe token: valid passes, tampered/wrong-secret rejected", () => {
  const token = brief.signUnsubscribeToken(WS_A, SECRET);
  assert.ok(token.startsWith(`${WS_A}.`));
  assert.equal(brief.verifyUnsubscribeToken(token, SECRET), true);
  assert.equal(brief.parseUnsubscribeToken(token), WS_A);
  assert.equal(brief.workspaceIdFromUnsubscribeToken(token, SECRET), WS_A);

  const tamperedSig = `${token.slice(0, -2)}aa`;
  assert.equal(brief.verifyUnsubscribeToken(tamperedSig, SECRET), false);
  assert.equal(brief.workspaceIdFromUnsubscribeToken(tamperedSig, SECRET), null);

  const tamperedWorkspace = token.replace(WS_A, WS_B);
  assert.equal(brief.verifyUnsubscribeToken(tamperedWorkspace, SECRET), false);

  assert.equal(brief.verifyUnsubscribeToken(token, "another-secret"), false);
  assert.equal(brief.verifyUnsubscribeToken("", SECRET), false);
  assert.equal(brief.verifyUnsubscribeToken("no-dot-token", SECRET), false);
  assert.equal(brief.signUnsubscribeToken("", SECRET), "");
  assert.equal(brief.signUnsubscribeToken(WS_A, ""), "");

  const other = brief.signUnsubscribeToken(WS_B, SECRET);
  assert.equal(brief.verifyUnsubscribeToken(other, SECRET), true);
  assert.notEqual(other, token);
});

// ------------------------------------------- unsubscribe route (live handler)

function makeUnsubscribeDb() {
  const state = { updates: [] };
  const db = {
    from(table) {
      assert.equal(table, "workspace_tier_settings");
      return {
        update(patch) {
          const record = { patch, eqCol: null, eqVal: null };
          const builder = {
            eq(col, val) {
              record.eqCol = col;
              record.eqVal = val;
              return builder;
            },
            then(resolve) {
              state.updates.push({ ...record });
              resolve({ error: null });
            },
          };
          return builder;
        },
      };
    },
  };
  return { db, state };
}

test("(a) GET/POST /api/brief/unsubscribe verifies token and turns the brief off", async () => {
  const { db, state } = makeUnsubscribeDb();
  const route = load("apps/web/app/api/brief/unsubscribe/route.ts", {
    "@/lib/supabase/server": { supabaseAdmin: () => db },
  });
  const token = brief.signUnsubscribeToken(WS_A, SECRET);

  const ok = await route.GET(new Request(`http://localhost:3000/api/brief/unsubscribe?token=${token}`));
  assert.equal(ok.status, 200);
  assert.deepEqual((await ok.json()).ok, true);
  assert.equal(state.updates.length, 1);
  assert.equal(state.updates[0].eqCol, "workspace_id");
  assert.equal(state.updates[0].eqVal, WS_A);
  assert.equal(state.updates[0].patch.morning_brief_enabled, false);
  assert.equal(state.updates[0].patch.morning_brief_channel, "off");

  const tampered = await route.GET(
    new Request(`http://localhost:3000/api/brief/unsubscribe?token=${token.slice(0, -2)}aa`),
  );
  assert.equal(tampered.status, 401);
  assert.equal(state.updates.length, 1, "tampered token updates nothing");

  const posted = await route.POST(
    new Request("http://localhost:3000/api/brief/unsubscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    }),
  );
  assert.equal(posted.status, 200);
  assert.equal(state.updates.length, 2);
  assert.equal(state.updates[1].eqVal, WS_A);

  const badPost = await route.POST(
    new Request("http://localhost:3000/api/brief/unsubscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "forged.token" }),
    }),
  );
  assert.equal(badPost.status, 401);
  assert.equal(state.updates.length, 2);
});

test("(a) runMorningBriefCron builds per enabled workspace and skips off/disabled settings", async () => {
  const delivered = [];
  const store = {
    async listEnabledTierSettings() {
      return [
        { workspace_id: WS_A, morning_brief_enabled: true, morning_brief_channel: "email", plan_tier: "pro" },
        { workspace_id: WS_B, morning_brief_enabled: true, morning_brief_channel: "off", plan_tier: "pro" },
        { workspace_id: WS_B, morning_brief_enabled: false, morning_brief_channel: "email", plan_tier: "pro" },
      ];
    },
    async getPersona() {
      return bakeryPersona;
    },
    async listRecentSignals() {
      return briefSignals();
    },
    async listCompetitorUpdates() {
      return competitorUpdates();
    },
  };
  const result = await brief.runMorningBriefCron({
    store,
    secret: SECRET,
    now: NOW,
    deliver: (built) => {
      delivered.push(built);
    },
  });
  assert.equal(result.workspaces, 3);
  assert.equal(result.briefsBuilt, 1);
  assert.equal(result.delivered, 1);
  assert.equal(result.skipped, 2);
  assert.equal(result.failed, 0);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].signals.length, 3);
  assert.equal(brief.verifyUnsubscribeToken(delivered[0].unsubscribeToken, SECRET), true);
  assert.ok(!JSON.stringify(result).includes(WS_A), "cron summary leaks no workspace id");
});

// ---------------------------------------------- (b) crowd-trend index

test("(b) Crowd-Trend Index suppresses k<10, publishes k>=10, counts distinct workspaces", () => {
  const nine = crowd.buildCrowdTrendIndex(crowdSamples("beauty", 9), { now: NOW });
  assert.equal(nine.chunks.length, 0, "9 workspaces must be suppressed");
  assert.deepEqual(nine.suppressedCategories, ["beauty"]);
  assert.equal(nine.minWorkspaces, 10);

  const ten = crowd.buildCrowdTrendIndex(crowdSamples("skincare", 10, 100), { now: NOW });
  assert.equal(ten.chunks.length, 1, "10 workspaces publish");
  const chunk = ten.chunks[0];
  assert.equal(chunk.cluster_key, "crowd-index-2026-12-skincare");
  assert.equal(chunk.lane, "authority");
  assert.equal(chunk.confidence_tier, "high_consensus");
  assert.equal(chunk.is_evergreen, false);
  assert.equal(chunk.expires_at, new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString());
  assert.equal(chunk.source_count, 10);
  assert.equal(chunk.embedding.length, 768);
  assert.deepEqual(chunk.evidence_ids, []);
  assert.deepEqual(chunk.sources, []);

  // Distinct-workspace counting: 15 samples from ONE workspace never reach k.
  const dup = crowd.buildCrowdTrendIndex(
    Array.from({ length: 15 }, () => ({
      workspaceId: WS_A,
      category: "beauty",
      brand: "SecretBrandXYZ",
    })),
    { now: NOW },
  );
  assert.equal(dup.chunks.length, 0);
  assert.equal(dup.distinctWorkspaces, 1);
  assert.equal(dup.suppressed[0].workspaceCount, 1);
  assert.equal(dup.suppressed[0].sampleCount, 15);

  // Custom k.
  assert.equal(crowd.buildCrowdTrendIndex(crowdSamples("fitness", 3, 200), { now: NOW, minWorkspaces: 3 }).chunks.length, 1);
  assert.equal(crowd.buildCrowdTrendIndex(crowdSamples("fitness", 2, 200), { now: NOW, minWorkspaces: 3 }).chunks.length, 0);

  // Inferred category from free topic text (no explicit category field).
  const inferred = crowd.buildCrowdTrendIndex(
    crowdSamples("unused", 0, 300).concat(
      Array.from({ length: 10 }, (_, i) => ({
        workspaceId: `00000000-0000-4000-8000-${String(301 + i).padStart(12, "0")}`,
        topic: "skincare serum routines",
        brand: `SecretBrand${301 + i}XYZ`,
      })),
    ),
    { now: NOW },
  );
  assert.deepEqual(inferred.publishedCategories, ["beauty"]);
  assert.equal(inferred.chunks[0].cluster_key, "crowd-index-2026-12-beauty");
});

test("(b) published crowd cards contain zero workspace IDs or brand names", () => {
  const samples = [
    ...crowdSamples("food", 12, 400),
    ...crowdSamples("beauty", 9, 500),
  ];
  const result = crowd.buildCrowdTrendIndex(samples, { now: NOW });
  assert.equal(result.chunks.length, 1);
  assert.equal(result.chunks[0].cluster_key, "crowd-index-2026-12-food");

  const serializedChunks = JSON.stringify(result.chunks);
  const serializedAll = JSON.stringify(result);
  for (const sample of samples) {
    assert.ok(!serializedChunks.includes(sample.workspaceId), `chunk leaks ${sample.workspaceId}`);
    assert.ok(!serializedChunks.includes(sample.brand), `chunk leaks brand ${sample.brand}`);
    assert.ok(!serializedChunks.includes(sample.businessName));
    assert.ok(!serializedAll.includes(sample.workspaceId), `result leaks ${sample.workspaceId}`);
    assert.ok(!serializedAll.includes(sample.brand), `result leaks brand ${sample.brand}`);
  }
  assert.equal(crowd.containsForbiddenPii(result.chunks, samples), false);
  assert.equal(
    crowd.buildCrowdTrendChunks(samples, { now: NOW })[0].cluster_key,
    "crowd-index-2026-12-food",
  );
});

test("(b) runCrowdTrendIndex upserts only published cards via the store", async () => {
  const upserts = [];
  const samples = [...crowdSamples("food", 11, 600), ...crowdSamples("beauty", 4, 700)];
  const store = {
    async listTopicSamples() {
      return samples;
    },
    async upsertChunks(chunks) {
      upserts.push(chunks);
      return chunks.length;
    },
  };
  const result = await crowd.runCrowdTrendIndex({ store, now: NOW });
  assert.equal(result.ok, true);
  assert.equal(result.period, "2026-12");
  assert.equal(result.published, 1);
  assert.equal(result.suppressed, 1);
  assert.equal(result.chunksUpserted, 1);
  assert.equal(upserts.length, 1);
  assert.equal(upserts[0][0].cluster_key, "crowd-index-2026-12-food");
  assert.ok(!JSON.stringify(upserts).includes("SecretBrand"));
  assert.ok(!JSON.stringify(result).includes(WS_A));
  const libSource = readWeb("apps/web/lib/phase4/crowd-index.ts");
  assert.ok(libSource.includes("central_knowledge_chunks"));
  assert.ok(libSource.includes("workspace_knowledge_chunks"));
});

// --------------------------------------------------- (c) tier entitlements

test("(c) TIER_ENTITLEMENTS for free/pro/agency", () => {
  assert.deepEqual(Object.keys(tiers.TIER_ENTITLEMENTS).sort(), ["agency", "free", "pro"]);

  const free = tiers.TIER_ENTITLEMENTS.free;
  assert.equal(free.max_knowledge_files, 5);
  assert.equal(free.maxKnowledgeFiles, 5);
  assert.equal(free.daily_competitor_monitor, false);
  assert.equal(free.competitorMonitorMode, "manual");
  assert.equal(free.manual_competitor_check, true);
  assert.equal(free.max_workspaces, 1);
  assert.equal(free.white_label, false);
  assert.equal(free.mcp_api_access, false);
  assert.equal(free.multi_workspace, false);
  assert.equal(free.morning_brief, false);

  const pro = tiers.TIER_ENTITLEMENTS.pro;
  assert.equal(pro.max_knowledge_files, -1);
  assert.equal(pro.daily_competitor_monitor, true);
  assert.equal(pro.competitorMonitorMode, "daily");
  assert.equal(pro.morning_brief, true);
  assert.equal(pro.white_label, false);
  assert.equal(pro.mcp_api_access, false);
  assert.equal(pro.max_workspaces, 1);

  const agency = tiers.TIER_ENTITLEMENTS.agency;
  assert.equal(agency.max_knowledge_files, -1);
  assert.equal(agency.daily_competitor_monitor, true);
  assert.equal(agency.morning_brief, true);
  assert.equal(agency.max_workspaces, -1);
  assert.equal(agency.multi_workspace, true);
  assert.equal(agency.multiWorkspaceIsolation, true);
  assert.equal(agency.white_label, true);
  assert.equal(agency.white_label_brand, true);
  assert.equal(agency.mcp_api_access, true);
  assert.equal(agency.mcpApiAccess, true);
});

test("(c) checkWorkspaceEntitlement gates counts and boolean features per tier", () => {
  // Knowledge files: free caps at 5, pro/agency unlimited (-1).
  assert.deepEqual(
    (({ allowed, limit }) => ({ allowed, limit }))(tiers.checkWorkspaceEntitlement("free", "max_knowledge_files", 4)),
    { allowed: true, limit: 5 },
  );
  const atCap = tiers.checkWorkspaceEntitlement("free", "max_knowledge_files", 5);
  assert.equal(atCap.allowed, false);
  assert.equal(atCap.limit, 5);
  assert.match(atCap.reason, /limit 5/);
  assert.equal(tiers.checkWorkspaceEntitlement("free", "maxKnowledgeFiles", 99).allowed, false);
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "max_knowledge_files", 10000).allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "max_knowledge_files", 10000).limit, -1);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "knowledge_files", 10000).allowed, true);

  // Daily competitor monitor: manual on free, daily on pro/agency.
  assert.equal(tiers.checkWorkspaceEntitlement("free", "daily_competitor_monitor").allowed, false);
  assert.match(tiers.checkWorkspaceEntitlement("free", "daily_competitor_monitor").reason, /pro/);
  assert.equal(tiers.checkWorkspaceEntitlement("free", "dailyCompetitorMonitor").allowed, false);
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "daily_competitor_monitor").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "daily_competitor_monitor").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("free", "manual_competitor_check").allowed, true);

  // Morning brief: pro/agency feature.
  assert.equal(tiers.checkWorkspaceEntitlement("free", "morning_brief").allowed, false);
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "morning_brief").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "morning_brief").allowed, true);

  // White-label + MCP/API + multi-workspace: agency only.
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "white_label").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "white-label-brand").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "white_label").allowed, false);
  assert.match(tiers.checkWorkspaceEntitlement("pro", "white_label_brand").reason, /agency/);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "mcp_api_access").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "mcp/api").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "mcp_api").allowed, false);
  assert.equal(tiers.checkWorkspaceEntitlement("free", "api_access").allowed, false);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "multi_workspace").allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "multi_workspace").allowed, false);

  // Workspaces count: free/pro 1, agency unlimited.
  assert.equal(tiers.checkWorkspaceEntitlement("free", "max_workspaces", 1).allowed, false);
  assert.equal(tiers.checkWorkspaceEntitlement("free", "max_workspaces", 0).allowed, true);
  assert.equal(tiers.checkWorkspaceEntitlement("agency", "max_workspaces", 25).allowed, true);

  // Unknown feature / tier fail closed-ish (unknown tier falls back to free).
  assert.equal(tiers.checkWorkspaceEntitlement("pro", "nope_feature").allowed, false);
  assert.equal(tiers.checkWorkspaceEntitlement("enterprise", "daily_competitor_monitor").allowed, false);
  assert.equal(tiers.isTierFeatureEntitled("agency", "white_label"), true);
});

test("(c) sanitizeTierSettingsPatch validates, gates, and syncs entitlement defaults", () => {
  const freeCurrent = tiers.buildDefaultTierSettings(WS_A, "free");

  const whiteDenied = tiers.sanitizeTierSettingsPatch({ white_label_brand: "Acme" }, freeCurrent);
  assert.equal(whiteDenied.ok, false);
  assert.equal(whiteDenied.code, "entitlement_denied");

  const agencyCurrent = tiers.buildDefaultTierSettings(WS_A, "agency");
  const whiteOk = tiers.sanitizeTierSettingsPatch({ whiteLabelBrand: "Acme Agency" }, agencyCurrent);
  assert.equal(whiteOk.ok, true);
  assert.equal(whiteOk.patch.white_label_brand, "Acme Agency");

  const upgrade = tiers.sanitizeTierSettingsPatch({ plan_tier: "agency", white_label_brand: "Acme" }, freeCurrent);
  assert.equal(upgrade.ok, true);
  assert.equal(upgrade.patch.max_knowledge_files, -1);
  assert.equal(upgrade.patch.daily_competitor_monitor, true);

  const downgrade = tiers.sanitizeTierSettingsPatch({ planTier: "free" }, agencyCurrent);
  assert.equal(downgrade.ok, true);
  assert.equal(downgrade.patch.max_knowledge_files, 5);
  assert.equal(downgrade.patch.daily_competitor_monitor, false);
  assert.equal(downgrade.patch.white_label_brand, null);

  assert.equal(tiers.sanitizeTierSettingsPatch({ daily_competitor_monitor: true }, freeCurrent).ok, false);
  assert.equal(tiers.sanitizeTierSettingsPatch({ max_knowledge_files: 5 }, freeCurrent).ok, true);
  assert.equal(tiers.sanitizeTierSettingsPatch({ max_knowledge_files: 6 }, freeCurrent).ok, false);
  assert.equal(tiers.sanitizeTierSettingsPatch({ max_knowledge_files: -1 }, freeCurrent).ok, false);
  assert.equal(tiers.sanitizeTierSettingsPatch({ max_knowledge_files: -1 }, agencyCurrent).ok, true);
  assert.equal(tiers.sanitizeTierSettingsPatch({ morning_brief_channel: "sms" }, freeCurrent).ok, false);
  assert.equal(tiers.sanitizeTierSettingsPatch({ plan_tier: "enterprise" }, freeCurrent).ok, false);

  const off = tiers.sanitizeTierSettingsPatch({ morning_brief_channel: "off" }, freeCurrent);
  assert.equal(off.ok, true);
  assert.equal(off.patch.morning_brief_enabled, false);

  const spoof = tiers.sanitizeTierSettingsPatch({ workspace_id: WS_B, plan_tier: "pro" }, freeCurrent);
  assert.equal(spoof.ok, true);
  assert.ok(!Object.hasOwn(spoof.patch, "workspace_id"), "patch never carries a workspace id");
});

// ------------------------------------------- tier store + route (live handler)

function makeTierDb(initialRows = []) {
  const rows = new Map(initialRows.map((row) => [row.workspace_id, { ...row }]));
  const calls = [];
  function builder() {
    let filter = null;
    const chain = {
      select() {
        return chain;
      },
      eq(col, val) {
        filter = [col, val];
        return chain;
      },
      maybeSingle: async () => {
        const row = filter ? rows.get(filter[1]) : null;
        return { data: row ? { ...row } : null, error: null };
      },
      then(resolve) {
        resolve({ data: [...rows.values()].map((row) => ({ ...row })), error: null });
      },
    };
    return chain;
  }
  const db = {
    from(table) {
      assert.equal(table, "workspace_tier_settings");
      return {
        select() {
          calls.push(["select"]);
          return builder();
        },
        upsert(row, options) {
          calls.push(["upsert", { ...row }, options]);
          const stored = { ...rows.get(row.workspace_id), ...row };
          rows.set(row.workspace_id, stored);
          return {
            select() {
              return {
                maybeSingle: async () => ({ data: { ...stored }, error: null }),
              };
            },
          };
        },
        update(patch) {
          const state = { patch, filter: null };
          const chain = {
            eq(col, val) {
              state.filter = [col, val];
              return chain;
            },
            then(resolve) {
              const row = rows.get(state.filter[1]);
              if (row) Object.assign(row, state.patch);
              calls.push(["update", state]);
              resolve({ error: null });
            },
          };
          return chain;
        },
      };
    },
  };
  return { db, rows, calls };
}

test("(c) tier store reads defaults and upserts scoped to one workspace", async () => {
  const { db, rows } = makeTierDb();
  const store = tiers.createSupabaseWorkspaceTierStore(db);

  const defaults = await store.getSettings(WS_A);
  assert.equal(defaults.plan_tier, "free");
  assert.equal(defaults.max_knowledge_files, 5);
  assert.equal(defaults.daily_competitor_monitor, false);
  assert.equal(defaults.morning_brief_channel, "email");
  assert.equal(defaults.workspaceId, WS_A);

  const saved = await store.upsertSettings(WS_A, {
    plan_tier: "agency",
    white_label_brand: "Acme Agency",
    max_knowledge_files: -1,
    daily_competitor_monitor: true,
  });
  assert.equal(saved.plan_tier, "agency");
  assert.equal(rows.get(WS_A).white_label_brand, "Acme Agency");
  assert.equal(rows.has(WS_B), false, "no other workspace row is touched");

  const viaHelper = await tiers.getWorkspaceTierSettings(WS_B, { client: db });
  assert.equal(viaHelper.plan_tier, "free");
  assert.equal(viaHelper.workspace_id, WS_B);
});

function tierRequest(pathName, method, body) {
  return new Request(`http://localhost:3000${pathName}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("(c) /api/workspace/tier GET/PATCH are authenticated, workspace-scoped, never leak", async () => {
  const { db, rows } = makeTierDb();
  const route = load("apps/web/app/api/workspace/tier/route.ts", {
    "@/lib/supabase/server": { supabaseAdmin: () => db },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => WS_A,
      requireWorkspacePermission: async () => {},
    },
    "@/lib/variant": { assertWritable: () => {} },
  });

  const got = await route.GET(tierRequest("/api/workspace/tier", "GET"));
  assert.equal(got.status, 200);
  const gotBody = await got.json();
  assert.equal(gotBody.settings.workspace_id, WS_A);
  assert.equal(gotBody.settings.plan_tier, "free");
  assert.equal(gotBody.entitlements.max_knowledge_files, 5);

  const mismatchGet = await route.GET(tierRequest(`/api/workspace/tier?workspaceId=${WS_B}`, "GET"));
  assert.equal(mismatchGet.status, 403);

  const mismatchPatch = await route.PATCH(
    tierRequest("/api/workspace/tier", "PATCH", { workspaceId: WS_B, plan_tier: "agency" }),
  );
  assert.equal(mismatchPatch.status, 403);
  assert.equal(rows.has(WS_B), false);

  const upgraded = await route.PATCH(
    tierRequest("/api/workspace/tier", "PATCH", {
      plan_tier: "agency",
      white_label_brand: "Acme Agency",
    }),
  );
  assert.equal(upgraded.status, 200);
  const upgradedBody = await upgraded.json();
  assert.equal(upgradedBody.settings.plan_tier, "agency");
  assert.equal(upgradedBody.settings.white_label_brand, "Acme Agency");
  assert.equal(upgradedBody.settings.max_knowledge_files, -1);
  assert.equal(upgradedBody.settings.daily_competitor_monitor, true);
  assert.equal(rows.get(WS_A).plan_tier, "agency");

  const denied = await route.PATCH(
    tierRequest("/api/workspace/tier", "PATCH", { plan_tier: "free", white_label_brand: "Nope" }),
  );
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, "entitlement_denied");

  const downgraded = await route.PATCH(
    tierRequest("/api/workspace/tier", "PATCH", { plan_tier: "free" }),
  );
  assert.equal(downgraded.status, 200);
  assert.equal((await downgraded.json()).settings.white_label_brand, null);

  const dailyDenied = await route.PATCH(
    tierRequest("/api/workspace/tier", "PATCH", { daily_competitor_monitor: true }),
  );
  assert.equal(dailyDenied.status, 403);

  const off = await route.PATCH(
    tierRequest("/api/workspace/tier", "PATCH", { morning_brief_channel: "off" }),
  );
  assert.equal(off.status, 200);
  const offBody = await off.json();
  assert.equal(offBody.settings.morning_brief_enabled, false);
  assert.equal(offBody.settings.morning_brief_channel, "off");
  assert.deepEqual([...rows.keys()], [WS_A], "only the caller's workspace row exists");
});

// ------------------------------------------------- (d) migration + wiring

test("(d) migration creates workspace_tier_settings with idempotent RLS, no drop policy", () => {
  const sql = readWeb("supabase/migrations/20261210040000_phase4_brief_prefs_and_tiers.sql");
  assert.match(sql, /create table if not exists public\.workspace_tier_settings/);
  assert.match(sql, /workspace_id uuid primary key references public\.workspaces\s*\(id\) on delete cascade/);
  assert.match(sql, /plan_tier text not null default 'free' check \(plan_tier in \('free','pro','agency'\)\)/);
  assert.match(sql, /morning_brief_enabled boolean not null default true/);
  assert.match(sql, /morning_brief_channel text not null default 'email' check \(morning_brief_channel in \('email','line','both','off'\)\)/);
  assert.match(sql, /white_label_brand text/);
  assert.match(sql, /max_knowledge_files integer not null default 5/);
  assert.match(sql, /daily_competitor_monitor boolean not null default false/);
  assert.match(sql, /updated_at timestamptz not null default now\(\)/);
  assert.match(sql, /alter table public\.workspace_tier_settings enable row level security/);
  assert.match(sql, /do \$\$/);
  assert.match(sql, /pg_policies/);
  assert.match(sql, /workspace_tier_settings_select_members/);
  assert.match(sql, /workspace_tier_settings_update_members/);
  assert.match(sql, /for select to authenticated\s+using \(public\.is_workspace_member\(workspace_id\)\)/);
  assert.match(sql, /for update to authenticated/);
  assert.match(sql, /with check \(public\.is_workspace_member\(workspace_id\)\)/);
  assert.match(sql, /for all to service_role/);
  assert.match(sql, /revoke all on table public\.workspace_tier_settings from public, anon/);
  assert.match(sql, /grant select, update on public\.workspace_tier_settings to authenticated/);
  assert.match(sql, /grant all on public\.workspace_tier_settings to service_role/);
  assert.ok(!/drop policy/i.test(sql), "migration must not drop policies");
});

test("(d) cron routes, proxy.ts, and vercel.json wiring for Phase 4", () => {
  const proxy = readWeb("apps/web/proxy.ts");
  assert.ok(proxy.includes('["/api/cron/morning-brief", "GET"]'), "proxy allows GET morning-brief");
  assert.ok(proxy.includes('["/api/cron/crowd-index", "GET"]'), "proxy allows GET crowd-index");
  assert.ok(proxy.includes('"/api/brief/unsubscribe"'), "proxy allows unsubscribe");
  assert.ok(proxy.includes("BRIEF_UNSUBSCRIBE_PATH"), "unsubscribe path constant wired");
  assert.ok(proxy.includes('request.method !== "GET" && request.method !== "POST"'), "unsubscribe GET+POST");

  const vercel = JSON.parse(readWeb("apps/web/vercel.json"));
  const morning = vercel.crons.find((cron) => cron.path === "/api/cron/morning-brief");
  assert.ok(morning, "vercel schedules morning-brief");
  assert.equal(morning.schedule, "0 0 * * *");
  const crowdCron = vercel.crons.find((cron) => cron.path === "/api/cron/crowd-index");
  assert.ok(crowdCron, "vercel schedules crowd-index");
  assert.match(crowdCron.schedule, /^\S+ \S+ \S+ \S+ \S$/);
  assert.equal(crowdCron.schedule.split(" ").length, 5);
  assert.ok(crowdCron.schedule.endsWith(" 1"), `crowd-index is weekly (Mondays): ${crowdCron.schedule}`);

  const expectations = [
    ["apps/web/app/api/cron/morning-brief/route.ts", "runMorningBriefCron", "morning_brief_unavailable"],
    ["apps/web/app/api/cron/crowd-index/route.ts", "runCrowdTrendIndex", "crowd_index_unavailable"],
  ];
  for (const [file, runner, errorCode] of expectations) {
    const route = readWeb(file);
    assert.match(route, /export const runtime = "nodejs"/, file);
    assert.match(route, /export const maxDuration = 60/, file);
    assert.ok(route.includes("timingSafeEqual"), `${file}: timing-safe secret check`);
    assert.ok(route.includes("CRON_SECRET"), `${file}: CRON_SECRET`);
    assert.ok(route.includes('"localhost"') && route.includes('"127.0.0.1"'), `${file}: localhost fallback`);
    assert.ok(route.includes('"Cache-Control": "no-store"'), `${file}: no-store`);
    assert.ok(route.includes(runner), `${file}: calls ${runner}`);
    assert.ok(route.includes(errorCode), `${file}: 503 error code`);
    assert.ok(route.includes("export async function GET"), `${file}: GET handler`);
  }

  const unsubscribe = readWeb("apps/web/app/api/brief/unsubscribe/route.ts");
  assert.ok(unsubscribe.includes("export async function GET"));
  assert.ok(unsubscribe.includes("export async function POST"));
  assert.ok(unsubscribe.includes("verifyUnsubscribeToken"));
  assert.ok(unsubscribe.includes("workspace_tier_settings"));
  assert.ok(unsubscribe.includes("morning_brief_enabled: false"));
  assert.ok(unsubscribe.includes('morning_brief_channel: "off"'));

  const tierRoute = readWeb("apps/web/app/api/workspace/tier/route.ts");
  assert.ok(tierRoute.includes("export async function GET"));
  assert.ok(tierRoute.includes("export async function PATCH"));
  assert.ok(tierRoute.includes("activeWorkspaceId"));
  assert.ok(tierRoute.includes("workspace_scope_mismatch"));
  assert.ok(tierRoute.includes("requireWorkspacePermission"));

  const briefLib = readWeb("apps/web/lib/phase4/morning-brief.ts");
  assert.ok(briefLib.includes("scoreSignalAgainstPersona"), "brief reuses Phase 2.3 persona scorer");
  assert.ok(briefLib.includes("/live/knowledge?handoffPrompt="), "deep link literal");
  assert.ok(briefLib.includes("/api/brief/unsubscribe?token="), "unsubscribe link literal");
  assert.ok(briefLib.includes("createHmac"), "HMAC-SHA256 signing");
  assert.ok(briefLib.includes("timingSafeEqual"), "timing-safe verify");
  assert.ok(briefLib.includes('"flex"'), "LINE Flex payload");
  assert.ok(briefLib.includes("workspace_tier_settings"), "cron reads tier settings");

  const crowdLib = readWeb("apps/web/lib/phase4/crowd-index.ts");
  assert.ok(crowdLib.includes("central_knowledge_chunks"));
  assert.ok(crowdLib.includes("crowd-index-"), "crowd cluster key prefix");
  assert.ok(crowdLib.includes('"authority"'));
  assert.ok(crowdLib.includes('"high_consensus"'));
  assert.ok(crowdLib.includes("CROWD_INDEX_TTL_DAYS = 30"));
});
