// Phase 1 contracts, migration invariants, stores, and split quotas (local mocks only).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const MIGRATION = path.join(ROOT, "supabase/migrations/20261203000000_raily_model_a_foundation.sql");

function loadTs(filename, mocks = {}) {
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
    if (id.startsWith("@/")) return loadTs(path.join(WEB, `${id.slice(2)}.ts`), mocks);
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { isBusinessProfile } = loadTs(path.join(WEB, "lib/ai/contracts.ts"));
const lead = loadTs(path.join(WEB, "lib/lead/contracts.ts"));

test("Phase 1 SQL migration enforces cascade delete, fail-closed RLS, and service-role RPCs", () => {
  const sql = fs.readFileSync(MIGRATION, "utf8");

  for (const table of [
    "workspace_brief_snapshots",
    "workspace_todos",
    "rail_conversations",
    "rail_messages",
    "rail_write_idempotency",
    "ai_workspace_bucket_usage",
  ]) {
    assert.match(sql, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`));
  }

  const fkMatches = sql.match(/workspace_id\s+uuid not null references public\.workspaces \(id\) on delete cascade/g) ?? [];
  assert.equal(fkMatches.length, 6, "all 6 workspace-scoped tables must cascade delete on workspace_id");

  assert.match(sql, /create policy "rail_conversations_member_read"[\s\S]*account_id = auth\.uid\(\) and public\.is_workspace_member\(workspace_id\)/);
  assert.match(sql, /create policy "rail_messages_member_read"[\s\S]*account_id = auth\.uid\(\) and public\.is_workspace_member\(workspace_id\)/);
  assert.match(sql, /revoke all on public\.rail_write_idempotency from public, anon, authenticated/);

  for (const fn of [
    "touch_workspace_activity",
    "reserve_workspace_ai_quota",
    "refund_workspace_ai_quota",
    "workspace_usage",
  ]) {
    assert.match(sql, new RegExp(`create or replace function public\\.${fn}`));
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}[^;]*from public, anon, authenticated`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${fn}[^;]*to service_role`));
  }
  assert.match(sql, /for update/);
  assert.match(sql, /set search_path = public, pg_temp/);
  assert.match(sql, /'public\.workspace_brief_snapshots'/);
  assert.match(sql, /'public\.workspace_todos'/);
  assert.match(sql, /'public\.rail_conversations'/);
  assert.match(sql, /'public\.rail_messages'/);
});

test("BusinessProfile validator supports legacy profiles and validates extended Persona fields", () => {
  assert.equal(
    isBusinessProfile({
      business_name: "ร้านกาแฟ",
      products: "กาแฟสเปเชียลตี้",
      audience: "คนทำงาน",
      goals: "เพิ่มลูกค้าประจำ",
    }),
    true,
  );

  assert.equal(
    isBusinessProfile({
      business_name: "ITOPPLUS",
      products: "บริการรับทำ SEO",
      audience: "SME ไทย",
      goals: "เพิ่มลีดคุณภาพ",
      website_url: "https://www.itopplus.com",
      value_proposition: "ทำครบตั้งแต่เว็บจนถึงโฆษณา",
      watch_topics: ["AI SEO", "Google Ads SME"],
      auth_channels: [{ kind: "meta_ads", label: "Meta Ads Manager" }],
      internal_notes: "ห้ามส่งออกนอกระบบ",
      persona_status: "confirmed",
      onboarding_completed_at: "2026-12-03T03:00:00Z",
    }),
    true,
  );

  assert.equal(
    isBusinessProfile({
      business_name: "Bad",
      products: "SEO",
      audience: "SME",
      goals: "Grow",
      persona_status: "invalid_state",
    }),
    false,
  );
  assert.equal(
    isBusinessProfile({
      business_name: "Bad",
      products: "SEO",
      audience: "SME",
      goals: "Grow",
      auth_channels: [{ kind: "unknown_channel", label: "x" }],
    }),
    false,
  );
  assert.equal(
    isBusinessProfile({
      business_name: "Bad",
      products: "SEO",
      audience: "SME",
      goals: "Grow",
      watch_topics: "not-an-array",
    }),
    false,
  );
});

test("Persona readiness and public/private boundary guard", () => {
  assert.equal(lead.assessPersonaReadiness(null), "missing");
  assert.equal(
    lead.assessPersonaReadiness({
      business_name: "Legacy",
      products: "กาแฟ",
      audience: "คนทำงาน",
      goals: "โต",
    }),
    "legacy_incomplete",
  );
  assert.equal(
    lead.assessPersonaReadiness({
      business_name: "New",
      products: "กาแฟ",
      audience: "คนทำงาน",
      goals: "โต",
      persona_status: "confirmed",
    }),
    "ready",
  );

  const publicCtx = lead.extractPublicPersonaContext(
    {
      business_name: "Acme Coffee",
      products: "Specialty Coffee",
      audience: "Office Workers",
      goals: "Internal revenue target 5M",
      market: "Bangkok",
      competitors: "Cafe A, sk-secretkey12345678901234567890",
      watch_topics: ["AI coffee trend", "ต้นทุนเมล็ดกาแฟต่อแก้ว"],
      website_url: "https://acmecoffee.example",
      internal_notes: "margin 42% and internal supplier cost",
    },
    ["Cafe B", "Cafe A"],
  );
  assert.ok(publicCtx);
  assert.equal("internal_notes" in publicCtx, false);
  assert.equal("goals" in publicCtx, false);
  assert.deepEqual(publicCtx.competitors, ["Cafe A", "Cafe B"]);
  assert.deepEqual(publicCtx.watchTopics, ["AI coffee trend"]);
  assert.equal(publicCtx.websiteUrl, "https://acmecoffee.example");
});

test("parseRailWriteEnvelope validates version, idempotencyKey, action, secrets, and payload", () => {
  const validRaw = `\`\`\`json
  {
    "version": "raily-write-v1",
    "idempotencyKey": "turn-123-todo",
    "action": "create_todo",
    "payload": { "title": "ตรวจโฆษณาคู่แข่ง", "priority": "high" }
  }
  \`\`\``;
  const ok = lead.parseRailWriteEnvelope(validRaw);
  assert.equal(ok.ok, true);
  assert.equal(ok.envelope.action, "create_todo");
  assert.equal(ok.envelope.idempotencyKey, "turn-123-todo");

  assert.equal(
    lead.parseRailWriteEnvelope({
      version: "raily-write-v99",
      idempotencyKey: "k1",
      action: "create_todo",
      payload: { title: "x" },
    }).code,
    "invalid_version",
  );
  assert.equal(
    lead.parseRailWriteEnvelope({
      version: "raily-write-v1",
      idempotencyKey: "   ",
      action: "create_todo",
      payload: { title: "x" },
    }).code,
    "missing_idempotency_key",
  );
  assert.equal(
    lead.parseRailWriteEnvelope({
      version: "raily-write-v1",
      idempotencyKey: "k2",
      action: "drop_database",
      payload: {},
    }).code,
    "unknown_action",
  );
  assert.equal(
    lead.parseRailWriteEnvelope({
      version: "raily-write-v1",
      idempotencyKey: "k3",
      action: "save_brief_note",
      payload: { note: "x", apiKey: "secret-should-reject" },
    }).code,
    "secret_rejected",
  );
  assert.equal(
    lead.parseRailWriteEnvelope({
      version: "raily-write-v1",
      idempotencyKey: "k4",
      action: "update_todo_status",
      payload: { todoId: "t1", status: "archived" },
    }).code,
    "invalid_payload",
  );
});

test("buildAuthQuickLink, isSafeQuickLinkUrl, and isWorkspaceActiveForCron enforce safety rules", () => {
  assert.equal(lead.isSafeQuickLinkUrl("javascript:alert(1)"), false);
  assert.equal(lead.isSafeQuickLinkUrl("https://user:pass@example.com/"), false);
  assert.equal(lead.isSafeQuickLinkUrl("https://www.facebook.com/ads/library/"), true);

  const metaCard = lead.buildAuthQuickLink({ channelKind: "meta_ads", query: "Coffee BKK" });
  assert.ok(metaCard);
  assert.equal(metaCard.requiresAuth, true);
  assert.match(metaCard.url, /facebook\.com\/ads\/library/);

  const badOther = lead.buildAuthQuickLink({
    channelKind: "other",
    url: "javascript:alert(1)",
  });
  assert.equal(badOther, null);

  const now = new Date("2026-12-03T10:00:00Z");
  assert.equal(lead.isWorkspaceActiveForCron("2026-11-25T10:00:00Z", now, 14), true);
  assert.equal(lead.isWorkspaceActiveForCron("2026-11-10T10:00:00Z", now, 14), false);
  assert.equal(lead.isWorkspaceActiveForCron(null, now, 14), false);
  assert.equal(lead.isWorkspaceActiveForCron("not-a-date", now, 14), false);
});

test("lead/store and split quota buckets work cleanly in mockup and fail-closed / degrade in prod", async () => {
  // 1. Mockup mode returns showcase fixtures without touching DB
  const mockStore = loadTs(path.join(WEB, "lib/lead/store.ts"), {
    "@/lib/variant": { appVariant: () => "mockup" },
    "@/lib/supabase/server": {
      supabaseAdmin: () => {
        throw new Error("mockup must never touch supabaseAdmin");
      },
    },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => null,
      requireActorId: async () => "mock",
      writeScope: async () => ({ workspaceId: null, ownerId: "mock" }),
    },
  });
  const mockBrief = await mockStore.readLatestBriefSnapshot();
  assert.equal(mockBrief.status, "ok");
  assert.ok(mockBrief.value.heroHighlight.headline.length > 0);
  assert.ok((await mockStore.listWorkspaceTodos()).length > 0);
  const mockChat = await mockStore.readRailConversationHistory();
  assert.ok(mockChat.messages.length > 0);
  assert.ok(mockChat.quickLinks.length > 0);

  // 2. Prod mode with unmigrated tables (42P01) degrades safely for reads
  const missingTableClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: () => ({
              maybeSingle: async () => ({ data: null, error: { code: "42P01", message: "relation does not exist" } }),
              then: (resolve) => resolve({ data: null, error: { code: "42P01", message: "relation does not exist" } }),
            }),
          }),
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: { code: "42P01", message: "relation does not exist" } }),
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: { code: "42P01", message: "relation does not exist" } }),
            }),
          }),
        }),
      }),
    }),
  };
  const prodDegradeStore = loadTs(path.join(WEB, "lib/lead/store.ts"), {
    "@/lib/variant": { appVariant: () => "prod" },
    "@/lib/supabase/server": { supabaseAdmin: () => missingTableClient },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => "ws-1",
      requireActorId: async () => "user-1",
      writeScope: async () => ({ workspaceId: "ws-1", ownerId: "user-1" }),
    },
  });
  assert.deepEqual(await prodDegradeStore.readLatestBriefSnapshot(), { status: "empty" });
  assert.deepEqual(await prodDegradeStore.listWorkspaceTodos(), []);
  assert.deepEqual(await prodDegradeStore.readRailConversationHistory(), {
    conversationId: null,
    mode: "lead",
    messages: [],
    quickLinks: [],
  });

  // 3. Split chat vs cron quotas reserve/refund independently and fail closed without workspace
  const counters = new Map();
  const quotaDb = {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: { code: "42P01", message: "does not exist" } }),
            }),
          }),
        }),
      }),
    }),
    rpc: async (fn, args) => {
      const k = `${args.p_workspace}:${args.p_bucket}:${args.p_period}`;
      const prev = counters.get(k) ?? 0;
      if (fn === "reserve_workspace_ai_quota") {
        if (prev >= args.p_limit) {
          return { data: [{ allowed: false, used: prev, limit_count: args.p_limit, remaining: 0 }], error: null };
        }
        const next = prev + 1;
        counters.set(k, next);
        return { data: [{ allowed: true, used: next, limit_count: args.p_limit, remaining: args.p_limit - next }], error: null };
      }
      if (fn === "refund_workspace_ai_quota") {
        const next = Math.max(0, prev - 1);
        counters.set(k, next);
        return { data: [{ used: next }], error: null };
      }
      throw new Error(`unexpected rpc: ${fn}`);
    },
  };

  const quotaMod = loadTs(path.join(WEB, "lib/ai/quota.ts"), {
    "@/lib/variant": { appVariant: () => "prod" },
    "@/lib/supabase/server": { supabaseAdmin: () => quotaDb },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => "ws-1",
      requireActorId: async () => "user-1",
    },
  });
  const d = new Date("2026-12-03T00:00:00Z");
  const readFallback = await quotaMod.readBucketQuota("chat", "ws-1", d);
  assert.equal(readFallback.used, 0);
  const c1 = await quotaMod.reserveBucketQuota("chat", "ws-1", d);
  const r1 = await quotaMod.reserveBucketQuota("cron", "ws-1", d);
  assert.equal(c1.allowed, true);
  assert.equal(c1.used, 1);
  assert.equal(c1.bucket, "chat");
  assert.equal(r1.allowed, true);
  assert.equal(r1.used, 1);
  assert.equal(r1.bucket, "cron");
  const ref = await quotaMod.refundBucketQuota("cron", "ws-1", d);
  assert.equal(ref.used, 0);

  const failClosedQuota = loadTs(path.join(WEB, "lib/ai/quota.ts"), {
    "@/lib/variant": { appVariant: () => "prod" },
    "@/lib/supabase/server": { supabaseAdmin: () => quotaDb },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => null,
      requireActorId: async () => "user-1",
    },
  });
  await assert.rejects(() => failClosedQuota.reserveBucketQuota("chat"), /workspace context missing/);
});
