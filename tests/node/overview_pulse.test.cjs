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
