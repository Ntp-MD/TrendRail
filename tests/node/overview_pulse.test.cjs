const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function loadTsModule(rel, mockModules = {}) {
  const src = readWeb(rel);
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const mod = { exports: {} };
  const fn = vm.runInThisContext(`(function(module, exports, require) {\n${transpiled}\n})`, {
    filename: rel,
  });
  fn(mod, mod.exports, (spec) => (spec in mockModules ? mockModules[spec] : require(spec)));
  return mod.exports;
}

const sourceHealthMod = loadTsModule("lib/data/source-health.ts");
const pulseCore = loadTsModule("lib/data/overview-pulse-core.ts", {
  "@/lib/data/source-health": sourceHealthMod,
});

test("computeNextScheduledScan picks the nearest upcoming UTC schedule slot", () => {
  // 05:15 UTC -> next slot is 06:00 UTC free trend pulse (45 min away)
  const sample = Date.UTC(2026, 11, 7, 5, 15, 0);
  const next = pulseCore.computeNextScheduledScan(sample);
  assert.equal(next.kind, "pulse");
  assert.equal(next.minutesUntil, 45);
  assert.equal(next.nextAtIso, "2026-12-07T06:00:00.000Z");

  // 22:00 UTC -> next slot is 22:30 UTC daily monitor (30 min away)
  const late = Date.UTC(2026, 11, 7, 22, 0, 0);
  const nextLate = pulseCore.computeNextScheduledScan(late);
  assert.equal(nextLate.kind, "daily_monitor");
  assert.equal(nextLate.minutesUntil, 30);
});

test("formatCountdown renders concise TH and EN labels", () => {
  assert.equal(pulseCore.formatCountdown(45, "th"), "45 น.");
  assert.equal(pulseCore.formatCountdown(45, "en"), "45m");
  assert.equal(pulseCore.formatCountdown(125, "th"), "2 ชม. 5 น.");
  assert.equal(pulseCore.formatCountdown(120, "en"), "2h");
});

test("computeRisingTerms calculates period-over-period delta and skips NEW when prior is empty", () => {
  assert.deepEqual(
    pulseCore.computeRisingTerms([["nvidia", 10]], []),
    {},
    "Must not mark everything NEW when no previous window exists",
  );

  const momentum = pulseCore.computeRisingTerms(
    [
      ["nvidia", 15],
      ["ai", 4],
      ["cloud", 6],
    ],
    [
      ["nvidia", 10],
      ["cloud", 12],
    ],
  );
  assert.deepEqual(momentum.nvidia, { deltaPct: 50, isNew: false });
  assert.deepEqual(momentum.ai, { deltaPct: null, isNew: true });
  assert.deepEqual(momentum.cloud, { deltaPct: -50, isNew: false });
});

test("computePriceWatchSummary reports changed targets and percentage delta", () => {
  const summary = pulseCore.computePriceWatchSummary([
    {
      offerLabel: "Pro Plan",
      latest: {
        status: "changed",
        observation: { value: 880 },
        previous: { value: 1000 },
      },
    },
    {
      offerLabel: "Starter",
      latest: { status: "unchanged", observation: { value: 300 } },
    },
  ]);
  assert.deepEqual(summary, {
    total: 2,
    changed: 1,
    unchanged: 1,
    latestDeltaPct: -12,
    latestOfferLabel: "Pro Plan",
  });
});

test("computePriceWatchSummary counts only unchanged targets with a finite observed price", () => {
  const summary = pulseCore.computePriceWatchSummary([
    // Backend-verified unchanged: no previous row needs to remain loaded.
    { offerLabel: "Verified", latest: { status: "unchanged", observation: { value: 300 } } },
    // Zero is a real observed price.
    { offerLabel: "Free verified", latest: { status: "unchanged", observation: { value: 0 } } },
    { offerLabel: "Baseline", latest: { status: "baseline", observation: { value: 100 } } },
    { offerLabel: "Missing", latest: null },
    { offerLabel: "Running", latest: { status: "running", observation: { value: 100 } } },
    { offerLabel: "Failed", latest: { status: "failed" } },
    { offerLabel: "Read failed", latest: { status: "read_failed" } },
    { offerLabel: "Unsupported", latest: { status: "unsupported", observation: { value: 100 } } },
    { offerLabel: "Ambiguous", latest: { status: "ambiguous", observation: { value: 100 } } },
    { offerLabel: "Field not found", latest: { status: "field_not_found" } },
    { offerLabel: "No observation", latest: { status: "unchanged" } },
    { offerLabel: "NaN value", latest: { status: "unchanged", observation: { value: NaN } } },
    {
      offerLabel: "Infinite value",
      latest: { status: "unchanged", observation: { value: Infinity } },
    },
    {
      offerLabel: "String value",
      latest: { status: "unchanged", observation: { value: "300" } },
    },
  ]);
  assert.equal(summary.total, 14);
  assert.equal(summary.changed, 0);
  assert.equal(summary.unchanged, 2);
});

test("formatPriceWatchChipLabel distinguishes verified steady prices from incomparable ones", () => {
  const noTargets = pulseCore.computePriceWatchSummary([]);
  assert.equal(noTargets.total, 0);
  assert.equal(pulseCore.formatPriceWatchChipLabel(noTargets, "th"), "");
  assert.equal(pulseCore.formatPriceWatchChipLabel(noTargets, "en"), "");

  const allIncomparable = pulseCore.computePriceWatchSummary([
    { offerLabel: "Baseline", latest: { status: "baseline", observation: { value: 100 } } },
    { offerLabel: "Missing", latest: null },
    { offerLabel: "Running", latest: { status: "running" } },
    { offerLabel: "Failed", latest: { status: "failed" } },
    { offerLabel: "Unsupported", latest: { status: "unsupported", observation: { value: 100 } } },
    { offerLabel: "Ambiguous", latest: { status: "ambiguous", observation: { value: 100 } } },
    { offerLabel: "Malformed", latest: { status: "unchanged", observation: { value: NaN } } },
  ]);
  assert.equal(allIncomparable.unchanged, 0);
  assert.equal(
    pulseCore.formatPriceWatchChipLabel(allIncomparable, "th"),
    "เฝ้าราคา 7 หน้า · ยังเทียบราคาไม่ได้",
  );
  assert.equal(
    pulseCore.formatPriceWatchChipLabel(allIncomparable, "en"),
    "Price watch 7 · Prices not yet comparable",
  );

  const allVerifiedUnchanged = pulseCore.computePriceWatchSummary([
    { offerLabel: "Verified", latest: { status: "unchanged", observation: { value: 300 } } },
    { offerLabel: "Free verified", latest: { status: "unchanged", observation: { value: 0 } } },
  ]);
  assert.equal(allVerifiedUnchanged.unchanged, 2);
  assert.equal(
    pulseCore.formatPriceWatchChipLabel(allVerifiedUnchanged, "th"),
    "เฝ้าราคา 2 หน้า · คงที่",
  );
  assert.equal(
    pulseCore.formatPriceWatchChipLabel(allVerifiedUnchanged, "en"),
    "Price watch 2 · steady",
  );

  const mixed = pulseCore.computePriceWatchSummary([
    { offerLabel: "Verified", latest: { status: "unchanged", observation: { value: 300 } } },
    { offerLabel: "Baseline", latest: { status: "baseline", observation: { value: 100 } } },
    { offerLabel: "Missing", latest: null },
  ]);
  assert.equal(mixed.total, 3);
  assert.equal(mixed.unchanged, 1);
  assert.equal(
    pulseCore.formatPriceWatchChipLabel(mixed, "th"),
    "คงที่ 1 · ยังเทียบราคาไม่ได้ 2",
  );
  assert.equal(
    pulseCore.formatPriceWatchChipLabel(mixed, "en"),
    "1 steady · 2 not yet comparable",
  );
});

test("formatPriceWatchChipLabel keeps the changed totals and signed delta", () => {
  const summary = pulseCore.computePriceWatchSummary([
    {
      offerLabel: "Pro Plan",
      latest: {
        status: "changed",
        observation: { value: 880 },
        previous: { value: 1000 },
      },
    },
    {
      offerLabel: "Starter",
      latest: { status: "unchanged", observation: { value: 300 } },
    },
  ]);
  assert.equal(pulseCore.formatPriceWatchChipLabel(summary, "th"), "ราคาคู่แข่งขยับ 1/2 (-12%)");
  assert.equal(pulseCore.formatPriceWatchChipLabel(summary, "en"), "Price moves 1/2 (-12%)");
  assert.equal(
    pulseCore.formatPriceWatchChipLabel({ ...summary, latestDeltaPct: 10 }, "th"),
    "ราคาคู่แข่งขยับ 1/2 (+10%)",
  );
  assert.equal(
    pulseCore.formatPriceWatchChipLabel({ ...summary, latestDeltaPct: 10 }, "en"),
    "Price moves 1/2 (+10%)",
  );
});

function changedTarget(offerLabel, checkedAt, value, previous) {
  return {
    offerLabel,
    latest: {
      status: "changed",
      observation: { value, ...(checkedAt === undefined ? {} : { checkedAt }) },
      previous: { value: previous },
    },
  };
}

test("computePriceWatchSummary picks the newest checkedAt change regardless of target order", () => {
  const older = changedTarget("Older", "2026-12-07T09:00:00Z", 880, 1000);
  const newer = changedTarget("Newer", "2026-12-07T11:00:00Z", 1200, 1000);
  const steady = { offerLabel: "Steady", latest: { status: "unchanged", observation: { value: 300 } } };
  for (const targets of [
    [older, newer, steady],
    [newer, older, steady],
    [steady, newer, older],
  ]) {
    const summary = pulseCore.computePriceWatchSummary(targets);
    assert.deepEqual(summary, {
      total: 3,
      changed: 2,
      unchanged: 1,
      latestDeltaPct: 20,
      latestOfferLabel: "Newer",
    });
    assert.equal(pulseCore.formatPriceWatchChipLabel(summary, "th"), "ราคาคู่แข่งขยับ 2/3 (+20%)");
    assert.equal(pulseCore.formatPriceWatchChipLabel(summary, "en"), "Price moves 2/3 (+20%)");
  }

  const falling = pulseCore.computePriceWatchSummary([
    changedTarget("Riser", "2026-12-07T09:00:00Z", 1100, 1000),
    changedTarget("Faller", "2026-12-07T11:00:00Z", 880, 1000),
  ]);
  assert.equal(falling.latestDeltaPct, -12);
  assert.equal(falling.latestOfferLabel, "Faller");
  assert.equal(pulseCore.formatPriceWatchChipLabel(falling, "th"), "ราคาคู่แข่งขยับ 2/2 (-12%)");
  assert.equal(pulseCore.formatPriceWatchChipLabel(falling, "en"), "Price moves 2/2 (-12%)");
});

test("computePriceWatchSummary keeps the first on equal times and invalid times never outrank valid ones", () => {
  const equal = pulseCore.computePriceWatchSummary([
    changedTarget("First", "2026-12-07T10:00:00Z", 1100, 1000),
    changedTarget("Second", "2026-12-07T10:00:00Z", 500, 1000),
  ]);
  assert.equal(equal.latestOfferLabel, "First");
  assert.equal(equal.latestDeltaPct, 10);

  const invalidFirst = pulseCore.computePriceWatchSummary([
    changedTarget("Untimed", undefined, 2000, 1000),
    changedTarget("Bad date", "not-a-date", 2000, 1000),
    changedTarget("Valid newest", "2026-12-07T09:00:00Z", 880, 1000),
    changedTarget("Valid older", "2026-12-07T08:00:00Z", 1100, 1000),
  ]);
  assert.equal(invalidFirst.latestOfferLabel, "Valid newest");
  assert.equal(invalidFirst.latestDeltaPct, -12);

  const allUntimedSingle = pulseCore.computePriceWatchSummary([
    changedTarget("Only change", undefined, 880, 1000),
  ]);
  assert.equal(allUntimedSingle.latestOfferLabel, "Only change");
  assert.equal(allUntimedSingle.latestDeltaPct, -12);

  const allInvalid = pulseCore.computePriceWatchSummary([
    changedTarget("Untimed", undefined, 880, 1000),
    changedTarget("Bad date", "not-a-date", 1200, 1000),
    { offerLabel: "Steady", latest: { status: "unchanged", observation: { value: 300 } } },
  ]);
  assert.deepEqual(allInvalid, {
    total: 3,
    changed: 2,
    unchanged: 1,
    latestDeltaPct: null,
    latestOfferLabel: null,
  });
  assert.equal(pulseCore.formatPriceWatchChipLabel(allInvalid, "th"), "ราคาคู่แข่งขยับ 2/3");
  assert.equal(pulseCore.formatPriceWatchChipLabel(allInvalid, "en"), "Price moves 2/3");
});

test("computePriceWatchSummary omits the delta without substituting an older change when newest prices are unusable", () => {
  const older = changedTarget("Older", "2026-12-07T09:00:00Z", 1100, 1000);
  const unusable = [
    [100, 0],
    [100, -5],
    [NaN, 1000],
    [Infinity, 1000],
    [880, NaN],
    [880, Infinity],
    ["880", 1000],
    [880, "1000"],
    [undefined, 1000],
    [880, undefined],
    [1e308, 1e-308],
  ];
  for (const [value, previous] of unusable) {
    const summary = pulseCore.computePriceWatchSummary([
      older,
      changedTarget("Newest", "2026-12-07T11:00:00Z", value, previous),
    ]);
    assert.equal(summary.latestDeltaPct, null);
    assert.equal(summary.latestOfferLabel, "Newest");
    assert.equal(summary.total, 2);
    assert.equal(summary.changed, 2);
    assert.equal(summary.unchanged, 0);
  }

  const noPrevious = pulseCore.computePriceWatchSummary([
    older,
    {
      offerLabel: "Newest",
      latest: {
        status: "changed",
        observation: { value: 880, checkedAt: "2026-12-07T11:00:00Z" },
      },
    },
  ]);
  assert.equal(noPrevious.latestDeltaPct, null);
  assert.equal(noPrevious.latestOfferLabel, "Newest");
  assert.equal(pulseCore.formatPriceWatchChipLabel(noPrevious, "th"), "ราคาคู่แข่งขยับ 2/2");
  assert.equal(pulseCore.formatPriceWatchChipLabel(noPrevious, "en"), "Price moves 2/2");
});

test("overview pulse chip reads the Price Watch label from the helper and hides at zero targets", () => {
  const chip = readWeb("components/live/overview-pulse-bar.tsx");
  assert.match(chip, /formatPriceWatchChipLabel\(initialPriceWatch, lang\)/);
  assert.match(chip, /initialPriceWatch\.total > 0/);
});

test("computeWhatChanged counts 24h items, 24h ads, views/day velocity, and source health", () => {
  const now = Date.UTC(2026, 11, 7, 12, 0, 0);
  const items = [
    {
      created_at: new Date(now - 2 * 3_600_000).toISOString(),
      source: "gnews",
      views: 0,
    },
    {
      created_at: new Date(now - 5 * 3_600_000).toISOString(),
      source: "fbads",
      views: 0,
    },
    {
      created_at: new Date(now - 2 * 86_400_000).toISOString(),
      published: new Date(now - 2 * 86_400_000).toISOString(),
      source: "youtube",
      views: 25_000,
    },
    {
      created_at: new Date(now - 7 * 86_400_000).toISOString(),
      published: new Date(now - 7 * 86_400_000).toISOString(),
      source: "youtube",
      views: 25_000,
    },
  ];
  const statuses = {
    gnews: { ok: true, message: "", at: new Date(now - 3_600_000).toISOString(), count: 10 },
    youtube: { ok: false, message: "429 rate limit", at: new Date(now - 72 * 3_600_000).toISOString(), count: 0 },
  };
  const changed = pulseCore.computeWhatChanged(items, statuses, now);
  assert.equal(changed.newItems24h, 2);
  assert.equal(changed.newAds24h, 1);
  assert.equal(changed.viewsPerDay, 10_000);
  assert.deepEqual(changed.sourceHealth, { ok: 1, total: 2, stale: 1 });
});

test("pulse-collect cron route is registered once-daily in vercel.json, proxy allowlist, and gated by CRON_SECRET", () => {
  const vercelJson = JSON.parse(readWeb("vercel.json"));
  const pulseCron = vercelJson.crons.find((c) => c.path === "/api/cron/pulse-collect");
  assert.ok(pulseCron, "pulse-collect cron entry must exist");
  // Vercel Hobby plan rejects schedules that run more than once per day (no */N in hour field).
  assert.doesNotMatch(pulseCron.schedule, /^\S+\s+\*\//, "schedule must be once-daily for Vercel Hobby");

  const proxyTs = readWeb("proxy.ts");
  assert.match(proxyTs, /pathname === "\/api\/cron\/pulse-collect"/);

  const cronRoute = readWeb("app/api/cron/pulse-collect/route.ts");
  assert.match(cronRoute, /CRON_SECRET/);
  assert.match(cronRoute, /timingSafeEqual/);
  assert.match(cronRoute, /appVariant\(\) !== "prod"/);
});

// --- pulse-collect GET handler (offline, synthetic data only) ---
// Real lead contracts (activity window) + mocked Supabase/collectors/merge,
// loaded through the same loadTsModule pattern as the modules above. The
// workspace chain stub knows one soft-delete column, deleted_at: any other
// column errors like the real read, which the route surfaces as 503.
const aiContractsForPulse = loadTsModule("lib/ai/contracts.ts");
const leadContractsForPulse = loadTsModule("lib/lead/contracts.ts", {
  "@/lib/ai/contracts": aiContractsForPulse,
});

// Purpose-built chains for the route's exact reads. The workspace chain
// knows one soft-delete column (deleted_at) and rejects any other column
// in `.is(...)`; rows are the synthetic fixtures, already in read order.
function workspaceChain(workspaces, workspaceReadError) {
  let rows = workspaces;
  let unsupported = null;
  const chain = {
    select() {
      return chain;
    },
    is(column, value) {
      if (column !== "deleted_at") {
        unsupported = { code: "42703", message: `column workspaces.${column} does not exist` };
      } else {
        rows = rows.filter((row) => (row.deleted_at ?? null) === value);
      }
      return chain;
    },
    order() {
      return chain;
    },
    limit() {
      return chain;
    },
    then(onFulfilled, onRejected) {
      const result = unsupported
        ? { data: null, error: unsupported }
        : workspaceReadError
          ? { data: null, error: { code: "XX000", message: "synthetic workspace read failure" } }
          : { data: rows, error: null };
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return chain;
}

function profilesChain(profiles) {
  let workspaceId;
  let limitValue;
  const chain = {
    select() {
      return chain;
    },
    eq(column, value) {
      if (column === "workspace_id") workspaceId = value;
      return chain;
    },
    limit(value) {
      limitValue = value;
      return chain;
    },
    then(onFulfilled, onRejected) {
      const rows = profiles.filter((p) => p.workspace_id === workspaceId).slice(0, limitValue);
      return Promise.resolve({ data: rows, error: null }).then(onFulfilled, onRejected);
    },
  };
  return chain;
}

function loadPulseCollectHarness({ workspaces = [], profiles = [], workspaceReadError = false } = {}) {
  const collectorCalls = [];
  const mergeCalls = [];
  const fakeDb = {
    from(table) {
      if (table === "workspaces") return workspaceChain(workspaces, workspaceReadError);
      if (table === "profiles") return profilesChain(profiles);
      throw new Error(`unexpected table ${table}`);
    },
  };
  const route = loadTsModule("app/api/cron/pulse-collect/route.ts", {
    "@/lib/collect/merge": {
      mergeItems: async (items, keyword, workspaceId, ownerId) => {
        mergeCalls.push({ items: [...items], keyword, workspaceId, ownerId });
        return { added: items.length, duplicates: 0, errors: [] };
      },
    },
    "@/lib/collect/sources": {
      collectGoogleTrends: async (query) => {
        collectorCalls.push(["google_trends", query]);
        return {
          items: [{ title: "trend-1", source: "google_trends", url: "https://example.test/trends/1" }],
          errors: [],
        };
      },
      collectWikipedia: async (query) => {
        collectorCalls.push(["wikipedia", query]);
        return {
          items: [{ title: "wiki-1", source: "wikipedia", url: "https://example.test/wiki/1" }],
          errors: [],
        };
      },
      collectGnews: async (keyword, days) => {
        collectorCalls.push(["gnews", keyword, days]);
        return {
          items: [
            { title: `news-${keyword}`, source: "gnews", url: `https://example.test/news/${keyword}` },
          ],
          errors: [],
        };
      },
    },
    "@/lib/lead/contracts": leadContractsForPulse,
    "@/lib/supabase/server": { supabaseAdmin: () => fakeDb },
    "@/lib/variant": { appVariant: () => "prod" },
  });
  return { route, collectorCalls, mergeCalls };
}

async function withPulseCronEnv(run) {
  const prevSecret = process.env.CRON_SECRET;
  const prevOwner = process.env.SUPABASE_USER_ID;
  process.env.CRON_SECRET = "synthetic-cron-secret";
  process.env.SUPABASE_USER_ID = "synthetic-owner";
  try {
    return await run();
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
    if (prevOwner === undefined) delete process.env.SUPABASE_USER_ID;
    else process.env.SUPABASE_USER_ID = prevOwner;
  }
}

function pulseCronRequest() {
  return new Request("http://localhost/api/cron/pulse-collect", {
    headers: { Authorization: "Bearer synthetic-cron-secret" },
  });
}

test("pulse-collect GET only reaches mergeItems for the live, recent workspace and reports its saved items", async () => {
  const DAY_MS = 86_400_000;
  const nowMs = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  const liveRecentId = "ws-live-recent";
  const { route, collectorCalls, mergeCalls } = loadPulseCollectHarness({
    workspaces: [
      // Soft-deleted (deleted_at set) even though it is the most recently active.
      { id: "ws-deleted-recent", last_active_at: iso(nowMs - 3_600_000), deleted_at: iso(nowMs - 1_800_000) },
      // The only live + recent workspace: inside the real 14-day cron window.
      { id: liveRecentId, last_active_at: iso(nowMs - DAY_MS), deleted_at: null },
      // Live but stale: outside the activity window, so the route filters it out.
      { id: "ws-live-stale", last_active_at: iso(nowMs - 30 * DAY_MS), deleted_at: null },
    ],
    profiles: [{ workspace_id: liveRecentId, keywords: ["coffee"] }],
  });

  const response = await withPulseCronEnv(() => route.GET(pulseCronRequest()));

  assert.equal(response.status, 200);
  // 2 public items (1 trend + 1 wiki) + 1 gnews item for "coffee", all for the live workspace.
  assert.deepEqual(await response.json(), { ok: true, workspaces: 1, added: 3, errorCount: 0 });
  assert.deepEqual(collectorCalls, [
    ["google_trends", "*"],
    ["wikipedia", "*"],
    ["gnews", "coffee", 3],
  ]);
  assert.equal(mergeCalls.length, 2);
  assert.ok(
    mergeCalls.every((call) => call.workspaceId === liveRecentId && call.ownerId === "synthetic-owner"),
    "only the live, recent workspace may reach mergeItems",
  );
  assert.equal(mergeCalls[0].keyword, "*");
  assert.deepEqual(
    mergeCalls[0].items.map((item) => item.title),
    ["trend-1", "wiki-1"],
  );
  assert.equal(mergeCalls[1].keyword, "coffee");
  assert.deepEqual(
    mergeCalls[1].items.map((item) => item.title),
    ["news-coffee"],
  );
});

test("pulse-collect GET returns 503 with zero collector calls when the workspace read fails", async () => {
  const { route, collectorCalls, mergeCalls } = loadPulseCollectHarness({
    workspaces: [{ id: "ws-live-recent", last_active_at: new Date().toISOString(), deleted_at: null }],
    profiles: [{ workspace_id: "ws-live-recent", keywords: ["coffee"] }],
    workspaceReadError: true,
  });

  const response = await withPulseCronEnv(() => route.GET(pulseCronRequest()));

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "workspaces_unavailable" });
  assert.deepEqual(collectorCalls, []);
  assert.deepEqual(mergeCalls, []);
});

// --- getWorldPulse per-source health (offline, synthetic data only) ---
// Each harness loads a fresh overview-pulse module (fresh cache/history)
// with sequence-controlled collectors, so no network is ever touched.

function pulseItem(over = {}) {
  return {
    title: "synthetic",
    url: "https://example.test/item",
    body: "synthetic body",
    source: "synthetic",
    keyword: "*",
    author: "",
    channel_url: "",
    score: 0,
    views: null,
    metric: "none",
    created: "",
    published: "",
    created_at: "2026-12-07T12:00:00.000Z",
    asset: null,
    ...over,
  };
}

function loadWorldPulseHarness({ trendsImpl, wikiImpl }) {
  const calls = [];
  const pulse = loadTsModule("lib/data/overview-pulse.ts", {
    "server-only": {},
    "@/lib/collect/sources": {
      collectGoogleTrends: async (query) => {
        calls.push(["google_trends", query]);
        return trendsImpl(query);
      },
      collectWikipedia: async (query) => {
        calls.push(["wikipedia", query]);
        return wikiImpl(query);
      },
    },
  });
  return { getWorldPulse: pulse.getWorldPulse, calls };
}

function assertIso(value, label) {
  assert.equal(typeof value, "string", `${label} must be an ISO string`);
  assert.ok(Number.isFinite(Date.parse(value)), `${label} must parse: ${value}`);
}

test("getWorldPulse keeps the healthy source when the other collector rejects", async () => {
  const { getWorldPulse, calls } = loadWorldPulseHarness({
    trendsImpl: async () => {
      throw new Error("synthetic gt down");
    },
    wikiImpl: async () => ({
      items: [
        pulseItem({
          title: "wiki-a",
          views: 123_456,
          published: "2026-12-05T00:00:00.000Z",
          created_at: "2026-12-07T12:00:00.000Z",
        }),
        pulseItem({
          title: "wiki-b",
          views: 500,
          published: "2026-12-04T00:00:00.000Z",
          created_at: "2026-12-07T12:00:00.000Z",
        }),
      ],
      errors: [],
    }),
  });

  const snapshot = await getWorldPulse(true);

  assert.deepEqual(calls, [
    ["google_trends", "*"],
    ["wikipedia", "*"],
  ]);
  assertIso(snapshot.fetchedAt, "fetchedAt");
  assert.deepEqual(snapshot.trends, []);
  assert.deepEqual(
    snapshot.wiki.map((item) => item.title),
    ["wiki-a", "wiki-b"],
  );
  assert.deepEqual(snapshot.errors, ["google_trends: synthetic gt down"]);
  assert.deepEqual(Object.keys(snapshot.sourceHealth), ["google_trends", "wikipedia"]);

  const gt = snapshot.sourceHealth.google_trends;
  assert.equal(gt.state, "failed");
  assertIso(gt.checkedAt, "gt checkedAt");
  assert.equal(gt.lastSuccessfulAt, null);
  assert.equal(gt.lastKnownPublishedAt, null);
  assert.equal(gt.count, 0);
  assert.deepEqual(gt.errors, ["google_trends: synthetic gt down"]);

  const wiki = snapshot.sourceHealth.wikipedia;
  assert.equal(wiki.state, "ok");
  assertIso(wiki.checkedAt, "wiki checkedAt");
  assert.equal(wiki.lastSuccessfulAt, wiki.checkedAt);
  // Latest real publication wins; the later scrape (created_at) time must not.
  assert.equal(wiki.lastKnownPublishedAt, "2026-12-05T00:00:00.000Z");
  assert.equal(wiki.count, 2);
  assert.deepEqual(wiki.errors, []);
});

test("getWorldPulse keeps trends when Wikipedia rejects with a non-Error value", async () => {
  const { getWorldPulse } = loadWorldPulseHarness({
    trendsImpl: async () => ({
      items: [
        pulseItem({
          title: "trend-a",
          body: "Approx. traffic: 5K",
          published: "2026-12-06T09:00:00.000Z",
        }),
      ],
      errors: [],
    }),
    wikiImpl: async () => {
      // eslint-disable-next-line no-throw-literal -- synthetic non-Error rejection
      throw "synthetic wiki down";
    },
  });

  const snapshot = await getWorldPulse(true);

  assert.deepEqual(
    snapshot.trends.map((item) => item.title),
    ["trend-a"],
  );
  assert.deepEqual(snapshot.wiki, []);
  assert.deepEqual(snapshot.errors, ["wikipedia: synthetic wiki down"]);
  assert.equal(snapshot.sourceHealth.google_trends.state, "ok");
  assert.equal(snapshot.sourceHealth.google_trends.lastKnownPublishedAt, "2026-12-06T09:00:00.000Z");
  const wiki = snapshot.sourceHealth.wikipedia;
  assert.equal(wiki.state, "failed");
  assert.equal(wiki.lastSuccessfulAt, null);
  assert.equal(wiki.lastKnownPublishedAt, null);
});

test("getWorldPulse reports a healthy empty check for both sources", async () => {
  const { getWorldPulse } = loadWorldPulseHarness({
    trendsImpl: async () => ({ items: [], errors: [] }),
    wikiImpl: async () => ({ items: [], errors: [] }),
  });

  const snapshot = await getWorldPulse(true);

  assert.deepEqual(snapshot.trends, []);
  assert.deepEqual(snapshot.wiki, []);
  assert.deepEqual(snapshot.errors, []);
  for (const source of ["google_trends", "wikipedia"]) {
    const health = snapshot.sourceHealth[source];
    assert.equal(health.state, "empty", `${source} state`);
    assertIso(health.checkedAt, `${source} checkedAt`);
    // A successful empty check is still a successful check.
    assert.equal(health.lastSuccessfulAt, health.checkedAt);
    assert.equal(health.lastKnownPublishedAt, null);
    assert.equal(health.count, 0);
    assert.deepEqual(health.errors, []);
  }
});

test("getWorldPulse marks a timed-out source failed without touching the other", async () => {
  const { getWorldPulse } = loadWorldPulseHarness({
    trendsImpl: () => new Promise(() => {}),
    wikiImpl: async () => ({
      items: [pulseItem({ title: "wiki-a", published: "2026-12-05T00:00:00.000Z" })],
      errors: [],
    }),
  });

  // Shorten the module's real 4.5s timeout for this synthetic hang only.
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, Math.min(ms ?? 0, 10), ...args);
  let snapshot;
  try {
    snapshot = await getWorldPulse(true);
  } finally {
    globalThis.setTimeout = realSetTimeout;
  }

  assert.deepEqual(
    snapshot.wiki.map((item) => item.title),
    ["wiki-a"],
  );
  assert.deepEqual(snapshot.errors, ["google_trends: timeout"]);
  const gt = snapshot.sourceHealth.google_trends;
  assert.equal(gt.state, "failed");
  assert.deepEqual(gt.errors, ["google_trends: timeout"]);
  assert.equal(gt.lastSuccessfulAt, null);
  assert.equal(gt.lastKnownPublishedAt, null);
  assert.equal(snapshot.sourceHealth.wikipedia.state, "ok");
});

test("getWorldPulse preserves historical timestamps across failure, empty, and older repeat data", async () => {
  let trendsStep;
  let wikiStep;
  const pause = () => new Promise((resolve) => setTimeout(resolve, 15));
  const { getWorldPulse } = loadWorldPulseHarness({
    trendsImpl: async () => trendsStep(),
    wikiImpl: async () => wikiStep(),
  });

  // Call 1: both succeed. created_at (scrape) is later than published and
  // must never be treated as the publication time.
  trendsStep = async () => ({
    items: [
      pulseItem({
        title: "trend-nov",
        published: "2026-11-20T08:00:00Z",
        created_at: "2026-12-07T12:00:00.000Z",
      }),
    ],
    errors: [],
  });
  wikiStep = async () => ({
    items: [
      pulseItem({
        title: "wiki-dec5",
        published: "2026-12-05T00:00:00.000Z",
        created_at: "2026-12-07T12:00:00.000Z",
      }),
    ],
    errors: [],
  });
  const first = await getWorldPulse(true);
  assert.equal(first.sourceHealth.google_trends.state, "ok");
  assert.equal(first.sourceHealth.google_trends.lastKnownPublishedAt, "2026-11-20T08:00:00.000Z");
  assert.equal(first.sourceHealth.google_trends.lastSuccessfulAt, first.sourceHealth.google_trends.checkedAt);
  assert.equal(first.sourceHealth.wikipedia.state, "ok");
  assert.equal(first.sourceHealth.wikipedia.lastKnownPublishedAt, "2026-12-05T00:00:00.000Z");
  const firstGtSuccess = first.sourceHealth.google_trends.lastSuccessfulAt;
  const firstWikiSuccess = first.sourceHealth.wikipedia.lastSuccessfulAt;

  await pause();

  // Call 2: trends fails but returns a partial item (row preserved, health
  // failed, historical timestamps frozen); wiki succeeds empty (successful
  // check advances, publication history kept).
  trendsStep = async () => ({
    items: [
      pulseItem({
        title: "trend-partial",
        published: "2026-12-06T00:00:00.000Z",
        created_at: "2026-12-07T13:00:00.000Z",
      }),
    ],
    errors: ["google_trends: synthetic partial failure"],
  });
  wikiStep = async () => ({ items: [], errors: [] });
  const second = await getWorldPulse(true);

  assert.deepEqual(
    second.trends.map((item) => item.title),
    ["trend-partial"],
    "partial items returned with collector errors stay visible",
  );
  assert.deepEqual(second.errors, ["google_trends: synthetic partial failure"]);
  const gtFailed = second.sourceHealth.google_trends;
  assert.equal(gtFailed.state, "failed");
  assert.ok(Date.parse(gtFailed.checkedAt) > Date.parse(first.sourceHealth.google_trends.checkedAt));
  assert.equal(gtFailed.lastSuccessfulAt, firstGtSuccess, "failure must not move lastSuccessfulAt");
  assert.equal(
    gtFailed.lastKnownPublishedAt,
    "2026-11-20T08:00:00.000Z",
    "failed check must not falsely advance publication time",
  );
  assert.equal(gtFailed.count, 1);
  const wikiEmpty = second.sourceHealth.wikipedia;
  assert.equal(wikiEmpty.state, "empty");
  assert.equal(wikiEmpty.lastSuccessfulAt, wikiEmpty.checkedAt, "empty success advances lastSuccessfulAt");
  assert.ok(Date.parse(wikiEmpty.lastSuccessfulAt) > Date.parse(firstWikiSuccess));
  assert.equal(wikiEmpty.lastKnownPublishedAt, "2026-12-05T00:00:00.000Z", "empty keeps publication history");
  const secondWikiSuccess = wikiEmpty.lastSuccessfulAt;

  await pause();

  // Call 3: trends succeeds with older repeat data plus a fresh scrape time;
  // wiki fails outright. Neither may move publication time forward to the
  // scrape time, and wiki history stays frozen at call 2.
  trendsStep = async () => ({
    items: [
      pulseItem({
        title: "trend-nov-repeat",
        published: "2026-11-19T08:00:00.000Z",
        created_at: "2026-12-07T14:00:00.000Z",
      }),
    ],
    errors: [],
  });
  wikiStep = async () => ({ items: [], errors: ["wikipedia: synthetic down"] });
  const third = await getWorldPulse(true);

  const gtRepeat = third.sourceHealth.google_trends;
  assert.equal(gtRepeat.state, "ok");
  assert.equal(gtRepeat.lastSuccessfulAt, gtRepeat.checkedAt);
  assert.ok(Date.parse(gtRepeat.lastSuccessfulAt) > Date.parse(firstGtSuccess));
  assert.equal(
    gtRepeat.lastKnownPublishedAt,
    "2026-11-20T08:00:00.000Z",
    "older repeat data and scrape time must not advance publication time",
  );
  const wikiFailed = third.sourceHealth.wikipedia;
  assert.equal(wikiFailed.state, "failed");
  assert.equal(wikiFailed.lastSuccessfulAt, secondWikiSuccess);
  assert.equal(wikiFailed.lastKnownPublishedAt, "2026-12-05T00:00:00.000Z");
  assert.deepEqual(third.errors, ["wikipedia: synthetic down"]);
});

test("getWorldPulse keeps the 8-row limits, cache, force-refresh, and single-flight behavior", async () => {
  const trendItems = Array.from({ length: 10 }, (_, idx) =>
    pulseItem({ title: `trend-${idx}`, published: "2026-12-01T00:00:00.000Z" }),
  );
  const { getWorldPulse, calls } = loadWorldPulseHarness({
    trendsImpl: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { items: trendItems, errors: [] };
    },
    wikiImpl: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return {
        items: [pulseItem({ title: "wiki-a", published: "2026-12-01T00:00:00.000Z" })],
        errors: [],
      };
    },
  });

  // Concurrent callers share one in-flight fetch.
  const [a, b] = await Promise.all([getWorldPulse(), getWorldPulse()]);
  assert.equal(a, b);
  assert.deepEqual(a.trends.map((item) => item.title), [
    "trend-0",
    "trend-1",
    "trend-2",
    "trend-3",
    "trend-4",
    "trend-5",
    "trend-6",
    "trend-7",
  ]);
  assert.equal(a.sourceHealth.google_trends.state, "ok");
  assert.equal(a.sourceHealth.google_trends.count, 10);
  assert.equal(calls.length, 2);

  // Cached snapshot is served without new collector calls.
  const cached = await getWorldPulse();
  assert.equal(cached, a);
  assert.equal(calls.length, 2);

  // Force refresh bypasses the cache and re-checks both sources.
  const refreshed = await getWorldPulse(true);
  assert.notEqual(refreshed, a);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.slice(2), [
    ["google_trends", "*"],
    ["wikipedia", "*"],
  ]);
});

test("getWorldPulse ignores future and invalid publication dates when computing lastKnownPublishedAt", async () => {
  // Relative to the runtime clock so checkedAt (captured when each sync
  // collector settles) is after the valid dates and before the future one.
  const nowMs = Date.now();
  const futureIso = new Date(nowMs + 86_400_000).toISOString();
  const validLatestIso = new Date(nowMs - 3_600_000).toISOString();
  const validOlderIso = new Date(nowMs - 7_200_000).toISOString();
  const { getWorldPulse } = loadWorldPulseHarness({
    trendsImpl: async () => ({
      items: [
        pulseItem({ title: "trend-future", published: futureIso }),
        pulseItem({ title: "trend-invalid", published: "not-a-date" }),
        pulseItem({ title: "trend-valid-older", published: validOlderIso }),
        pulseItem({ title: "trend-valid-latest", published: validLatestIso }),
      ],
      errors: [],
    }),
    wikiImpl: async () => ({
      items: [
        pulseItem({ title: "wiki-future", published: futureIso }),
        pulseItem({ title: "wiki-invalid", published: "not-a-date" }),
      ],
      errors: [],
    }),
  });

  const snapshot = await getWorldPulse(true);

  // Card rows keep their original publishedAt data; only the health
  // computation ignores future/invalid publication dates.
  assert.deepEqual(
    snapshot.trends.map((item) => item.publishedAt),
    [futureIso, "not-a-date", validOlderIso, validLatestIso],
  );

  const trends = snapshot.sourceHealth.google_trends;
  assert.equal(trends.state, "ok");
  assert.equal(trends.lastSuccessfulAt, trends.checkedAt);
  // Latest valid date at or before the check wins over the future date.
  assert.equal(trends.lastKnownPublishedAt, validLatestIso);
  assert.equal(trends.count, 4);

  const wiki = snapshot.sourceHealth.wikipedia;
  assert.equal(wiki.state, "ok");
  assert.equal(wiki.lastSuccessfulAt, wiki.checkedAt);
  // A future/invalid-only result never creates a publication time.
  assert.equal(wiki.lastKnownPublishedAt, null);
  assert.equal(wiki.count, 2);
});
