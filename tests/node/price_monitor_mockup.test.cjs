// Self-hosted lunch-offer price monitor mockup contract and pure model checks.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

function loadTs(relativePath, mocks = {}) {
  const filename = path.join(WEB, relativePath);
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
    if (id.startsWith("@/")) return loadTs(`${id.slice(2)}.ts`, mocks);
    if (id.startsWith(".")) {
      const resolved = path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`));
      return loadTs(resolved, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const model = loadTs("lib/monitor/preview-model.ts");
const { MOCK_PRICE_MONITOR } = loadTs("lib/mock/previews.ts");
const i18n = loadTs("lib/i18n.ts");

test("MOCK_PRICE_MONITOR defines 3 fictional .example menus and covers all saved searches", () => {
  assert.equal(MOCK_PRICE_MONITOR.menus.length, 3);
  const menuIds = new Set(MOCK_PRICE_MONITOR.menus.map((menu) => menu.id));
  const coveredIds = new Set(MOCK_PRICE_MONITOR.savedSearches.flatMap((search) => search.menuIds));
  assert.deepEqual(coveredIds, menuIds);
  for (const menu of MOCK_PRICE_MONITOR.menus) {
    assert.match(menu.sourceUrl, /^https:\/\/[a-z0-9-]+\.example\//);
    for (const obs of menu.observations) {
      assert.match(obs.sourceUrl, /^https:\/\/[a-z0-9-]+\.example\//);
    }
  }
});

test("derivePriceChange matches expected drop, steady price, and failed read", () => {
  const siam = MOCK_PRICE_MONITOR.menus.find((m) => m.id === "siam-bento");
  const aree = MOCK_PRICE_MONITOR.menus.find((m) => m.id === "aree-noodle");
  const curry = MOCK_PRICE_MONITOR.menus.find((m) => m.id === "curry-corner");

  const siamChange = model.derivePriceChange(siam.observations);
  assert.equal(siamChange.previous.amount, 99);
  assert.equal(siamChange.latest.amount, 89);
  assert.equal(siamChange.delta, -10);
  assert.equal(siamChange.comparable, true);
  assert.equal(siamChange.latestFailed, false);

  const areeChange = model.derivePriceChange(aree.observations);
  assert.equal(areeChange.previous.amount, 119);
  assert.equal(areeChange.latest.amount, 119);
  assert.equal(areeChange.delta, 0);
  assert.equal(areeChange.comparable, true);
  assert.equal(areeChange.latestFailed, false);

  const curryChange = model.derivePriceChange(curry.observations);
  assert.equal(curryChange.latest.amount, 129);
  assert.equal(curryChange.delta, null);
  assert.equal(curryChange.comparable, false);
  assert.equal(curryChange.latestFailed, true);
});

test("siam-bento dated source passages have distinct timestamps, evidence IDs, and bilingual quotes", () => {
  const siam = MOCK_PRICE_MONITOR.menus.find((m) => m.id === "siam-bento");
  assert.equal(siam.observations.length, 2);
  const [first, second] = siam.observations;
  assert.notEqual(first.observedAt, second.observedAt);
  assert.notEqual(first.evidenceId, second.evidenceId);
  assert.ok(first.quote.th.trim().length > 0 && first.quote.en.trim().length > 0);
  assert.ok(second.quote.th.trim().length > 0 && second.quote.en.trim().length > 0);
});

test("monitorLastContact timestamps remain distinct from every menu lastSuccessfulReadingAt", () => {
  const contacts = new Set([
    MOCK_PRICE_MONITOR.monitorLastContact.offline,
    MOCK_PRICE_MONITOR.monitorLastContact.online,
  ]);
  assert.equal(contacts.size, 2);
  for (const menu of MOCK_PRICE_MONITOR.menus) {
    assert.equal(contacts.has(menu.lastSuccessfulReadingAt), false);
  }
});

test("formatBangkokTimestamp formats deterministically in EN and TH", () => {
  assert.equal(
    model.formatBangkokTimestamp("2026-11-27T11:30:00Z", "en"),
    "27 Nov 2026, 18:30 (UTC+7)",
  );
  assert.equal(
    model.formatBangkokTimestamp("2026-11-27T11:30:00Z", "th"),
    "27 พ.ย. 2026, 18:30 น. (UTC+7)",
  );
});

test("every Thai UI string in the monitor route and preview has an English mapping", () => {
  const previewSrc = fs.readFileSync(
    path.join(WEB, "components/live/price-monitor-preview.tsx"),
    "utf8",
  );
  const pageSrc = fs.readFileSync(path.join(WEB, "app/live/(shell)/monitor/page.tsx"), "utf8");
  const keys = new Set([
    "ติดตามราคา",
    "หยุดชั่วคราว",
    "กำลังติดตาม",
    "ออนไลน์",
    "ออฟไลน์",
    "กลับมาติดตามต่อ",
    "หยุดติดตามชั่วคราว",
  ]);
  for (const match of previewSrc.matchAll(/\bt\(\s*"([^"]+)"\s*\)/g)) keys.add(match[1]);
  for (const match of previewSrc.matchAll(/trTemplate\(\s*lang\s*,\s*"([^"]+)"/g)) keys.add(match[1]);
  for (const match of pageSrc.matchAll(/<T\s+th="([^"]+)"/g)) keys.add(match[1]);

  for (const key of keys) {
    assert.ok(Object.hasOwn(i18n.EN, key), `Missing EN mapping for "${key}"`);
    assert.notEqual(i18n.tr("en", key), key, `EN translation equals Thai source for "${key}"`);
  }
});

test("monitor preview keeps real actions disabled, uses native disclosures, and avoids Supabase", () => {
  const previewSrc = fs.readFileSync(
    path.join(WEB, "components/live/price-monitor-preview.tsx"),
    "utf8",
  );
  const pageSrc = fs.readFileSync(path.join(WEB, "app/live/(shell)/monitor/page.tsx"), "utf8");

  assert.doesNotMatch(pageSrc, /supabase/i);
  assert.doesNotMatch(previewSrc, /supabase|fetch\(/i);
  assert.match(previewSrc, /<details\b[^>]*>[\s\S]*?<summary>/);
  for (const label of ["เช็กราคาตอนนี้", "เพิ่มเมนู", "ค้นหาเมนูเพิ่ม", "ยกเลิกงาน"]) {
    assert.match(
      previewSrc,
      new RegExp(`<button[^>]*disabled[^>]*>[\\s\\S]{0,60}${label}`),
      `Button "${label}" must stay disabled`,
    );
  }
});

test("shell layout gates monitor nav to mockup and PageTitle maps /live/monitor", () => {
  const layoutSrc = fs.readFileSync(path.join(WEB, "app/live/(shell)/layout.tsx"), "utf8");
  const titleSrc = fs.readFileSync(path.join(WEB, "components/live/page-title.tsx"), "utf8");
  assert.match(layoutSrc, /showMonitor=\{variant === "mockup"\}/);
  assert.match(titleSrc, /\["\/live\/monitor",\s*"ติดตามราคา"\]/);
});
