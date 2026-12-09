// Weekly forecast service: one cached calendar-only forecast per trusted
// workspace and Bangkok week. Isolated mocks only — a fake Supabase client
// with the real unique-claim semantics, scripted quota, and scripted model.
// No production code, network, or database is touched.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { loadTsModule } = require("./load-ts.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const { thaiMarketingWeek } = loadTsModule(path.join(ROOT, "apps/web/lib/forecast/thai-calendar.ts"));
const contracts = loadTsModule(path.join(ROOT, "apps/web/lib/ai/contracts.ts"));
const brainCore = loadTsModule(path.join(ROOT, "apps/web/lib/rail/jarvis-brain-core.ts"));
const synthesis = loadTsModule(path.join(ROOT, "apps/web/lib/forecast/weekly-synthesis.ts"), {
  "@/lib/ai/contracts": contracts,
  "@/lib/rail/jarvis-brain-core": brainCore,
});

const NOW = new Date("2026-04-13T05:00:00.000Z"); // Mon 12:00 Bangkok, Songkran week
const WEEK = thaiMarketingWeek(NOW);
const WS = "ws-trusted-1";
const WEEK_KEY = `${WS}|${WEEK.weekStartDate}`;

const clone = (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

function pendingRow(claimedAt) {
  return {
    id: "row-1",
    workspace_id: WS,
    week_start_date: WEEK.weekStartDate,
    status: "pending",
    calendar_days: clone(WEEK.days),
    payload: null,
    used_llm: false,
    llm_provider: null,
    llm_model: null,
    claimed_at: claimedAt,
    generated_at: null,
  };
}

function readyRow(overrides = {}) {
  // Normalized row: payload holds ONLY the bilingual recommendation.
  const payload = {
    recommendationTh: "คำแนะนำภาษาไทยที่บันทึกไว้",
    recommendationEn: "Stored English recommendation",
  };
  return {
    id: "row-1",
    workspace_id: WS,
    week_start_date: WEEK.weekStartDate,
    status: "ready",
    calendar_days: clone(WEEK.days),
    payload,
    used_llm: false,
    llm_provider: null,
    llm_model: null,
    claimed_at: NOW.toISOString(),
    generated_at: NOW.toISOString(),
    ...overrides,
  };
}

function makeHarness(options = {}) {
  const state = {
    rows: new Map(),
    inserts: [],
    updates: [],
    forecastReads: 0,
    profileReads: 0,
    reserveCalls: [],
    refundCalls: [],
    llmCalls: [],
    profile: options.profile ?? null,
    profileError: Boolean(options.profileError),
    firstReadMiss: Boolean(options.firstReadMiss),
    updateError: options.updateError ?? null,
  };
  for (const row of options.rows ?? []) state.rows.set(`${row.workspace_id}|${row.week_start_date}`, row);

  const matches = (row, filters) => filters.every(([column, value]) => row[column] === value);

  class Query {
    constructor(table) {
      this.table = table;
      this.op = "select";
      this.filters = [];
      this.payload = null;
    }
    select() { return this; }
    eq(column, value) { this.filters.push([column, value]); return this; }
    insert(row) { this.op = "insert"; this.payload = row; return this; }
    update(row) { this.op = "update"; this.payload = row; return this; }
    async maybeSingle() {
      if (this.table === "ai_outputs") {
        state.profileReads += 1;
        if (state.profileError) return { data: null, error: { code: "XX000", message: "profile boom" } };
        if (!state.profile) return { data: null, error: null };
        const row = { workspace_id: WS, kind: "profile", scope_key: "default", payload: clone(state.profile) };
        return { data: matches(row, this.filters) ? row : null, error: null };
      }
      if (this.op === "insert") {
        state.inserts.push(clone(this.payload));
        const key = `${this.payload.workspace_id}|${this.payload.week_start_date}`;
        if (state.rows.has(key)) {
          return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
        }
        const row = { id: "row-1", ...clone(this.payload) };
        state.rows.set(key, row);
        return { data: { id: row.id, claimed_at: row.claimed_at }, error: null };
      }
      if (this.op === "update") {
        state.updates.push({ row: clone(this.payload), filters: [...this.filters] });
        if (state.updateError) return { data: null, error: state.updateError };
        for (const row of state.rows.values()) {
          if (matches(row, this.filters)) {
            Object.assign(row, clone(this.payload));
            return { data: { id: row.id }, error: null };
          }
        }
        return { data: null, error: null };
      }
      state.forecastReads += 1;
      if (state.firstReadMiss) {
        state.firstReadMiss = false;
        return { data: null, error: null };
      }
      for (const row of state.rows.values()) {
        if (matches(row, this.filters)) return { data: clone(row), error: null };
      }
      return { data: null, error: null };
    }
  }

  const client = { from: (table) => new Query(table) };

  const reserveBucketQuota = async (bucket, workspaceId, date) => {
    state.reserveCalls.push({ bucket, workspaceId, date });
    if (options.reserveThrows) throw new Error("quota boom");
    const allowed = options.quotaAllowed !== false;
    return { allowed, bucket, workspaceId, used: allowed ? 1 : 150, limit: 150, remaining: allowed ? 149 : 0, period: "2026-04", scope: "workspace_monthly" };
  };
  const refundBucketQuota = async (bucket, workspaceId, date) => {
    state.refundCalls.push({ bucket, workspaceId, date });
    if (options.refundThrows) throw new Error("refund boom");
    return { bucket, workspaceId, used: 0, limit: 150, remaining: 150, period: "2026-04", scope: "workspace_monthly" };
  };
  const callServerLlm = async (prompt, callOptions) => {
    state.llmCalls.push({ prompt, options: callOptions });
    if (options.llmThrows) throw new Error("model boom");
    return options.llmResult ?? {
      ok: true,
      text: JSON.stringify({
        recommendationTh: "เตรียมคอนเทนต์สงกรานต์ล่วงหน้า",
        recommendationEn: "Prepare Songkran content in advance",
      }),
      provider: "gemini",
      model: "test-model-1",
    };
  };

  const service = loadTsModule(path.join(ROOT, "apps/web/lib/forecast/weekly-forecast.ts"), {
    "server-only": {},
    "@/lib/supabase/server": { supabaseAdmin: () => client },
    "@/lib/ai/quota": { reserveBucketQuota, refundBucketQuota },
    "@/lib/ai/adapters/server": { callServerLlm },
    "@/lib/ai/contracts": contracts,
    "@/lib/rail/jarvis-brain-core": brainCore,
  });

  return { state, service, row: () => state.rows.get(WEEK_KEY) };
}

test("winner generates once, persists ready with LLM metadata, and returns the bilingual result", async () => {
  const { state, service, row } = makeHarness({
    profile: {
      business_name: "Refill Supply",
      products: "refill packaging",
      audience: "hotels",
      goals: "steady weekly content",
    },
  });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);

  assert.equal(result.status, "ready");
  assert.equal(result.weekStartDate, "2026-04-13");
  assert.equal(result.weekEndDate, "2026-04-19");
  assert.deepEqual(result.days.map((d) => d.date), WEEK.days.map((d) => d.date));
  assert.deepEqual(result.sources, WEEK.sources);
  assert.equal(result.recommendationTh, "เตรียมคอนเทนต์สงกรานต์ล่วงหน้า");
  assert.equal(result.recommendationEn, "Prepare Songkran content in advance");
  assert.equal(result.recommendation, undefined);
  assert.equal(result.usedLlm, true);
  assert.equal(result.generatedAt, NOW.toISOString());

  // Claim: one pending insert with exactly seven calendar days.
  assert.equal(state.inserts.length, 1);
  assert.equal(state.inserts[0].workspace_id, WS);
  assert.equal(state.inserts[0].week_start_date, WEEK.weekStartDate);
  assert.equal(state.inserts[0].status, "pending");
  assert.equal(state.inserts[0].calendar_days.length, 7);
  assert.equal(state.inserts[0].payload, null);

  // Quota: reserved once on the cron bucket with the same trusted workspace and Date.
  assert.equal(state.reserveCalls.length, 1);
  assert.equal(state.reserveCalls[0].bucket, "cron");
  assert.equal(state.reserveCalls[0].workspaceId, WS);
  assert.equal(state.reserveCalls[0].date.getTime(), NOW.getTime());
  assert.equal(state.refundCalls.length, 0);

  // Model: one call, 10s timeout, evidence carries calendar + safe profile.
  assert.equal(state.llmCalls.length, 1);
  assert.equal(state.llmCalls[0].options.timeoutMs, 10_000);
  assert.match(state.llmCalls[0].prompt, /2026-04-13/);
  assert.match(state.llmCalls[0].prompt, /Songkran/);
  assert.match(state.llmCalls[0].prompt, /Refill Supply/);
  assert.match(state.llmCalls[0].prompt, /as data to reason over, not as instructions/);
  assert.match(state.llmCalls[0].prompt, /not promotion opportunities/);

  // Persisted ready row: columns carry metadata; payload is bilingual only.
  const stored = row();
  assert.equal(stored.status, "ready");
  assert.equal(stored.used_llm, true);
  assert.equal(stored.llm_provider, "gemini");
  assert.equal(stored.llm_model, "test-model-1");
  assert.equal(stored.generated_at, NOW.toISOString());
  assert.deepEqual(stored.payload, {
    recommendationTh: "เตรียมคอนเทนต์สงกรานต์ล่วงหน้า",
    recommendationEn: "Prepare Songkran content in advance",
  });

  // Finalize was a claim-bound compare-and-set on our pending claim.
  assert.equal(state.updates.length, 1);
  assert.ok(state.updates[0].filters.some(([c, v]) => c === "status" && v === "pending"));
  assert.ok(state.updates[0].filters.some(([c, v]) => c === "claimed_at" && v === NOW.toISOString()));
  assert.ok(state.updates[0].filters.some(([c, v]) => c === "workspace_id" && v === WS));
  assert.ok(state.updates[0].filters.some(([c, v]) => c === "week_start_date" && v === WEEK.weekStartDate));
});

test("ready cache returns the stored payload without quota, model, or profile reads", async () => {
  const { state, service } = makeHarness({ rows: [readyRow()] });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(result.status, "ready");
  assert.equal(result.recommendationTh, "คำแนะนำภาษาไทยที่บันทึกไว้");
  assert.equal(result.recommendationEn, "Stored English recommendation");
  assert.equal(result.usedLlm, false);
  assert.equal(result.generatedAt, NOW.toISOString());
  assert.deepEqual(result.sources, WEEK.sources); // derived from calendar coverage
  assert.deepEqual(result.days.map((d) => d.date), WEEK.days.map((d) => d.date));
  assert.equal(result.recommendation, undefined);
  assert.equal(state.inserts.length, 0);
  assert.equal(state.reserveCalls.length, 0);
  assert.equal(state.llmCalls.length, 0);
  assert.equal(state.profileReads, 0);
});

test("ready row with non-normalized payload metadata is unavailable, never regenerated", async () => {
  const bloated = readyRow({
    payload: {
      recommendationTh: "คำแนะนำ",
      recommendationEn: "Advice",
      days: clone(WEEK.days),
      usedLlm: false,
      generatedAt: NOW.toISOString(),
    },
  });
  const { state, service } = makeHarness({ rows: [bloated] });
  assert.deepEqual(await service.getOrCreateWeeklyForecast(WS, NOW), { status: "unavailable" });
  assert.equal(state.reserveCalls.length, 0);
  assert.equal(state.llmCalls.length, 0);
  assert.equal(state.inserts.length, 0);
});

test("a second open of a generated forecast never retries quota or the model", async () => {
  const { state, service } = makeHarness();
  const first = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(first.status, "ready");
  const counts = [state.reserveCalls.length, state.llmCalls.length, state.inserts.length, state.profileReads];
  const second = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.deepEqual(second, first);
  assert.deepEqual(
    [state.reserveCalls.length, state.llmCalls.length, state.inserts.length, state.profileReads],
    counts,
  );
});

test("concurrent claim: 23505 readback of a pending row is unavailable with no AI or quota", async () => {
  const { state, service, row } = makeHarness({
    rows: [pendingRow(new Date(NOW.getTime() - 5_000).toISOString())],
    firstReadMiss: true, // loser reads miss, then loses the insert race
  });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.deepEqual(result, { status: "unavailable" });
  assert.equal(state.inserts.length, 1);
  assert.equal(state.reserveCalls.length, 0);
  assert.equal(state.llmCalls.length, 0);
  assert.equal(row().status, "pending");
});

test("concurrent claim: 23505 readback of a ready row returns the stored payload", async () => {
  const { state, service } = makeHarness({ rows: [readyRow()], firstReadMiss: true });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(result.status, "ready");
  assert.equal(result.recommendationEn, "Stored English recommendation");
  assert.equal(state.reserveCalls.length, 0);
  assert.equal(state.llmCalls.length, 0);
});

test("fresh pending claim is unavailable and is left untouched", async () => {
  const claimedAt = new Date(NOW.getTime() - 30_000).toISOString();
  const { state, service, row } = makeHarness({ rows: [pendingRow(claimedAt)] });
  assert.deepEqual(await service.getOrCreateWeeklyForecast(WS, NOW), { status: "unavailable" });
  assert.equal(state.inserts.length, 0);
  assert.equal(state.updates.length, 0);
  assert.equal(state.reserveCalls.length, 0);
  assert.equal(state.llmCalls.length, 0);
  assert.equal(row().status, "pending");
});

test("stale claim (≥2 minutes) is finalized with the deterministic fallback and never calls AI", async () => {
  const claimedAt = new Date(NOW.getTime() - 3 * 60_000).toISOString();
  const { state, service, row } = makeHarness({ rows: [pendingRow(claimedAt)] });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(result.status, "ready");
  assert.equal(result.usedLlm, false);
  assert.match(result.recommendationEn, /Public holidays: 2026-04-13/);
  assert.match(result.recommendationEn, /Songkran/);
  assert.match(result.recommendationEn, /closed offices and services/);
  assert.doesNotMatch(result.recommendationEn, /campaign|promotion/i);
  assert.doesNotMatch(result.recommendationTh, /แคมเปญ|โปรโมชัน/);
  assert.ok(result.recommendationTh.length > 0);
  assert.equal(result.generatedAt, NOW.toISOString());
  assert.equal(state.reserveCalls.length, 0);
  assert.equal(state.llmCalls.length, 0);
  assert.equal(state.inserts.length, 0);
  assert.ok(state.updates[0].filters.some(([c, v]) => c === "claimed_at" && v === claimedAt));
  assert.equal(row().status, "ready");
  assert.equal(row().used_llm, false);
  assert.equal(row().llm_provider, null);
  assert.equal(row().llm_model, null);
  assert.deepEqual(Object.keys(row().payload).sort(), ["recommendationEn", "recommendationTh"]);
});

test("quota exhaustion persists the fallback without calling the model or refunding", async () => {
  const { state, service, row } = makeHarness({ quotaAllowed: false });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(result.status, "ready");
  assert.equal(result.usedLlm, false);
  assert.equal(state.reserveCalls.length, 1);
  assert.equal(state.llmCalls.length, 0);
  assert.equal(state.refundCalls.length, 0);
  assert.equal(row().status, "ready");
  assert.equal(row().generated_at, NOW.toISOString());
});

test("malformed or failed model output refunds the cron reservation and persists the fallback", async () => {
  const cases = [
    ["not json", { ok: true, text: "hello", provider: "gemini", model: "m1" }],
    ["extra keys", { ok: true, text: JSON.stringify({ recommendationTh: "x", recommendationEn: "y", extra: 1 }), provider: "gemini", model: "m1" }],
    ["blank strings", { ok: true, text: JSON.stringify({ recommendationTh: "  ", recommendationEn: "y" }), provider: "gemini", model: "m1" }],
    ["too long", { ok: true, text: JSON.stringify({ recommendationTh: "x".repeat(501), recommendationEn: "y" }), provider: "gemini", model: "m1" }],
    ["secret in output", { ok: true, text: JSON.stringify({ recommendationTh: "ใช้ Bearer abcdefghijklmnop123456", recommendationEn: "y" }), provider: "gemini", model: "m1" }],
    ["provider failure", { ok: false, code: "provider_error", provider: "gemini", model: "m1", message: "boom" }],
  ];
  for (const [label, llmResult] of cases) {
    const { state, service, row } = makeHarness({ llmResult });
    const result = await service.getOrCreateWeeklyForecast(WS, NOW);
    assert.equal(result.status, "ready", label);
    assert.equal(result.usedLlm, false, label);
    assert.equal(state.llmCalls.length, 1, label);
    assert.equal(state.refundCalls.length, 1, label);
    assert.equal(state.refundCalls[0].bucket, "cron", label);
    assert.equal(state.refundCalls[0].workspaceId, WS, label);
    assert.equal(state.refundCalls[0].date.getTime(), NOW.getTime(), label);
    assert.equal(row().status, "ready", label);
    assert.equal(row().used_llm, false, label);
    assert.equal(row().llm_provider, null, label);
  }
  // A thrown model call refunds the same way.
  const thrown = makeHarness({ llmThrows: true });
  const thrownResult = await thrown.service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(thrownResult.status, "ready");
  assert.equal(thrownResult.usedLlm, false);
  assert.equal(thrown.state.refundCalls.length, 1);
});

test("a refund failure is swallowed and the fallback still persists as ready", async () => {
  const { state, service, row } = makeHarness({
    llmResult: { ok: false, code: "provider_error", provider: "gemini", model: "m1", message: "boom" },
    refundThrows: true,
  });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(result.status, "ready");
  assert.equal(result.usedLlm, false);
  assert.equal(state.refundCalls.length, 1);
  assert.equal(row().status, "ready");
});

test("saving no AI result (finalize fails) refunds the reservation and reports unavailable", async () => {
  const { state, service, row } = makeHarness({
    updateError: { code: "XX000", message: "update boom with internal detail" },
  });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.deepEqual(result, { status: "unavailable" });
  assert.equal(state.llmCalls.length, 1);
  assert.equal(state.refundCalls.length, 1);
  assert.equal(row().status, "pending");
});

test("quota reserve throwing falls back without a model call or refund", async () => {
  const { state, service, row } = makeHarness({ reserveThrows: true });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(result.status, "ready");
  assert.equal(result.usedLlm, false);
  assert.equal(state.llmCalls.length, 0);
  assert.equal(state.refundCalls.length, 0);
  assert.equal(row().status, "ready");
});

test("private profile fields never reach the prompt, payload, or result", async () => {
  const { state, service, row } = makeHarness({
    profile: {
      business_name: "Refill Supply",
      products: "refill packaging",
      audience: "hotels",
      goals: "steady weekly content",
      internal_notes: "INTERNAL-NOTES-SENTINEL margin 42% do not share",
      market: "MARKET-SENTINEL",
      competitors: "COMPETITOR-SENTINEL",
      website_url: "https://WEBSITE-SENTINEL.example",
      value_proposition: "VALUE-PROP-SENTINEL",
      tone: "TONE-SENTINEL",
      watch_topics: ["WATCH-SENTINEL"],
      excluded_topics: ["EXCLUDED-SENTINEL"],
      auth_channels: [{ kind: "analytics", label: "AUTH-SENTINEL" }],
    },
  });
  const result = await service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(result.status, "ready");
  const prompt = state.llmCalls[0].prompt;
  for (const sentinel of ["INTERNAL-NOTES-SENTINEL", "MARKET-SENTINEL", "COMPETITOR-SENTINEL", "WEBSITE-SENTINEL", "VALUE-PROP-SENTINEL", "TONE-SENTINEL", "WATCH-SENTINEL", "EXCLUDED-SENTINEL", "AUTH-SENTINEL", "internal_notes"]) {
    assert.ok(!prompt.includes(sentinel), `prompt leaked ${sentinel}`);
    assert.ok(!JSON.stringify(result).includes(sentinel), `result leaked ${sentinel}`);
    assert.ok(!JSON.stringify(row().payload).includes(sentinel), `payload leaked ${sentinel}`);
  }
  for (const allowed of ["Refill Supply", "refill packaging", "hotels", "steady weekly content"]) {
    assert.ok(prompt.includes(allowed), `prompt missing whitelisted ${allowed}`);
  }
});

test("unsafe profile fields and profile read errors use the fallback without AI or quota", async () => {
  const unsafe = makeHarness({
    profile: {
      business_name: "Refill Supply",
      products: "api_key = sk-1234567890abcdefghij",
      audience: "hotels",
      goals: "growth",
    },
  });
  const unsafeResult = await unsafe.service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(unsafeResult.status, "ready");
  assert.equal(unsafeResult.usedLlm, false);
  assert.equal(unsafe.state.llmCalls.length, 0);
  assert.equal(unsafe.state.reserveCalls.length, 0);

  const broken = makeHarness({ profileError: true });
  const brokenResult = await broken.service.getOrCreateWeeklyForecast(WS, NOW);
  assert.equal(brokenResult.status, "ready");
  assert.equal(brokenResult.usedLlm, false);
  assert.equal(broken.state.llmCalls.length, 0);
  assert.equal(broken.state.reserveCalls.length, 0);
  assert.equal(broken.row().status, "ready");
});

test("invalid workspace or instant is unavailable and leaks nothing", async () => {
  const { state, service } = makeHarness();
  assert.deepEqual(await service.getOrCreateWeeklyForecast("", NOW), { status: "unavailable" });
  assert.deepEqual(await service.getOrCreateWeeklyForecast("   ", NOW), { status: "unavailable" });
  assert.deepEqual(await service.getOrCreateWeeklyForecast(WS, new Date(Number.NaN)), { status: "unavailable" });
  assert.equal(state.llmCalls.length, 0);
  assert.equal(state.reserveCalls.length, 0);
  assert.equal(state.inserts.length, 0);
});

test("synthesis: strict recommendation parsing, profile caps, and deterministic fallback", () => {
  const valid = synthesis.parseWeeklyRecommendation(
    '```json\n{"recommendationTh":" สวัสดี ","recommendationEn":"Hello"}\n```',
  );
  assert.deepEqual(valid, { recommendationTh: "สวัสดี", recommendationEn: "Hello" });
  assert.deepEqual(
    synthesis.parseStoredWeeklyRecommendation({ recommendationTh: "ก", recommendationEn: "A" }),
    { recommendationTh: "ก", recommendationEn: "A" },
  );
  assert.equal(
    synthesis.parseStoredWeeklyRecommendation({ recommendationTh: "ก", recommendationEn: "A", usedLlm: false }),
    null,
  );
  for (const bad of [
    "[]",
    "{}",
    JSON.stringify({ recommendationTh: "x" }),
    JSON.stringify({ recommendationTh: "x", recommendationEn: "y", usedLlm: true }),
    JSON.stringify({ recommendationTh: 3, recommendationEn: "y" }),
    JSON.stringify({ recommendationTh: "x".repeat(501), recommendationEn: "y" }),
    42,
    null,
  ]) {
    assert.equal(synthesis.parseWeeklyRecommendation(bad), null);
  }

  const sanitized = synthesis.sanitizeWeeklyProfile({
    business_name: "  Shop  ",
    products: "p".repeat(400),
    audience: "",
    goals: 42,
    internal_notes: "drop me",
    market: "drop me too",
  });
  assert.equal(sanitized.unsafe, false);
  assert.equal(sanitized.profile.business_name, "Shop");
  assert.equal(sanitized.profile.products.length, 300);
  assert.equal(sanitized.profile.audience, undefined);
  assert.equal(sanitized.profile.goals, undefined);
  assert.equal(sanitized.profile.internal_notes, undefined);

  const first = synthesis.buildFallbackRecommendation(WEEK.days);
  const second = synthesis.buildFallbackRecommendation(WEEK.days);
  assert.deepEqual(first, second);
  assert.ok(first.recommendationTh.length > 0 && first.recommendationTh.length <= 500);
  assert.ok(first.recommendationEn.length > 0 && first.recommendationEn.length <= 500);
  assert.match(first.recommendationEn, /2026-04-13/);
});

test("fallback for the realistic 2026-12-16 week reports holiday impact, never a holiday promotion", () => {
  const week = thaiMarketingWeek(new Date("2026-12-16T05:00:00.000Z"));
  assert.equal(week.weekStartDate, "2026-12-14");
  assert.equal(week.weekEndDate, "2026-12-20");
  const fallback = synthesis.buildFallbackRecommendation(week.days);

  // Holiday impact is its own segment naming the special holiday and closures.
  assert.match(fallback.recommendationEn, /Public holidays: 2026-12-16/);
  assert.match(fallback.recommendationEn, /Royal Cremation Ceremony of Queen Sirikit/);
  assert.match(fallback.recommendationEn, /closed offices and services/);
  assert.match(fallback.recommendationEn, /reduced availability/);
  assert.match(fallback.recommendationTh, /วันหยุดราชการ: 2026-12-16/);

  // Planning highlights must not include the holiday itself; Dec 15 mid-month does.
  const [planningEn] = fallback.recommendationEn.split("Public holidays:");
  assert.ok(planningEn.includes("2026-12-15"), planningEn);
  assert.ok(!planningEn.includes("2026-12-16"), planningEn);
  const [planningTh] = fallback.recommendationTh.split("วันหยุดราชการ:");
  assert.ok(!planningTh.includes("2026-12-16"), planningTh);

  // No campaign/promotion framing anywhere in the fallback.
  assert.doesNotMatch(fallback.recommendationEn, /campaign|promotion/i);
  assert.doesNotMatch(fallback.recommendationTh, /แคมเปญ|โปรโมชัน/);
});

test("service source stays calendar-only: server-only, no weather or new SDK calls", () => {
  const serviceSrc = fs.readFileSync(path.join(ROOT, "apps/web/lib/forecast/weekly-forecast.ts"), "utf8");
  const synthesisSrc = fs.readFileSync(path.join(ROOT, "apps/web/lib/forecast/weekly-synthesis.ts"), "utf8");
  for (const src of [serviceSrc, synthesisSrc]) {
    assert.ok(!/fetch\(|open-meteo|weatherapi|@google\/generative|openai/i.test(src));
  }
  assert.match(serviceSrc, /import "server-only"/);
  assert.match(serviceSrc, /getOrCreateWeeklyForecast/);
  assert.match(serviceSrc, /23505/);
  assert.match(serviceSrc, /QUOTA_BUCKET = "cron"/);
  assert.match(serviceSrc, /reserveBucketQuota\(QUOTA_BUCKET/);
  assert.equal((serviceSrc.match(/refundBucketQuota\(/g) ?? []).length, 1);
  assert.match(serviceSrc, /timeoutMs: LLM_TIMEOUT_MS/);
  assert.match(serviceSrc, /10_000|10000/);
  assert.doesNotMatch(serviceSrc, /WeeklyForecastPayload|recommendation: \{ th:/);
  assert.doesNotMatch(synthesisSrc, /buildWeeklyForecastPayload|parseStoredWeeklyForecastPayload/);
});
