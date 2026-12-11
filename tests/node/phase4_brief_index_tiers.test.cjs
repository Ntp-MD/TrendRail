// Phase 4 tiers: TIER_ENTITLEMENTS, entitlement checks, settings-patch
// sanitizing, and the workspace tier store. Fully offline: a fake
// Supabase client backs the store; the real tiers.ts module is loaded
// through the TypeScript transpiler like the Phase 2/3 suites.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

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

const tiers = load("apps/web/lib/phase4/tiers.ts", SERVER_MOCK);

const WS_A = "11111111-1111-4111-8111-111111111111";
const WS_B = "22222222-2222-4222-8222-222222222222";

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

// ------------------------------------------------------- tier store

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
