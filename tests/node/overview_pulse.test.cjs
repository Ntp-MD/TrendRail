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
