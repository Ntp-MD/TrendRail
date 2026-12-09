// Weekly forecast card UI: cached ready/unavailable states, seven Bangkok
// dates, Thai/English content, separate no-weather and missing-holiday
// coverage messages, and accessibility semantics. Renders the real server
// component with a scripted `getOrCreateWeeklyForecast`; no database, model,
// network, placement, section order, or grid-track assumptions.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const { loadTsModule } = require("./load-ts.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const { thaiMarketingWeek } = loadTsModule(path.join(WEB, "lib/forecast/thai-calendar.ts"));

function loadTsx(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      const base = path.join(WEB, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      return loadTsx(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      return loadTsx(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const CARD_PATH = path.join(WEB, "components/live/weekly-forecast-card.tsx");
const PAGE_PATH = path.join(WEB, "app/live/(shell)/page.tsx");
const WS = "ws-trusted-1";

function loadCard(result) {
  const calls = [];
  const card = loadTsx(CARD_PATH, {
    "server-only": {},
    "@/lib/forecast/weekly-forecast": {
      getOrCreateWeeklyForecast: async (workspaceId) => {
        calls.push(workspaceId);
        return result;
      },
    },
  });
  return { card, calls };
}

function decode(html) {
  return html
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}

async function renderCard(result, { workspaceId = WS, lang = "en" } = {}) {
  const { card, calls } = loadCard(result);
  const element = await card.WeeklyForecastCard({ workspaceId, lang });
  return { html: element ? decode(renderToStaticMarkup(element)) : "", calls, card };
}

function readyResult(week, overrides = {}) {
  return {
    status: "ready",
    weekStartDate: week.weekStartDate,
    weekEndDate: week.weekEndDate,
    days: week.days,
    sources: week.sources,
    recommendationTh: "เตรียมเนื้อหาสงกรานต์ล่วงหน้า",
    recommendationEn: "Prepare Songkran content in advance",
    usedLlm: true,
    generatedAt: "2026-04-13T05:00:00.000Z", // 12:00 in Asia/Bangkok
    ...overrides,
  };
}

// Mon 2026-04-13 .. Sun 2026-04-19, fully holiday-covered (Songkran week).
const COVERED = thaiMarketingWeek(new Date("2026-04-13T05:00:00.000Z"));
// Mon 2026-12-28 .. Sun 2027-01-03: 2026 days covered, 2027 days not.
const PARTIAL = thaiMarketingWeek(new Date("2026-12-31T05:00:00.000Z"));
// Mon 2027-01-04 .. Sun 2027-01-10: no holiday coverage at all.
const UNCOVERED = thaiMarketingWeek(new Date("2027-01-05T05:00:00.000Z"));

test("ready English forecast shows seven Monday-Sunday Bangkok dates and labels", async () => {
  const { html, calls } = await renderCard(readyResult(COVERED), { lang: "en" });

  assert.deepEqual(calls, [WS]);
  assert.equal((html.match(/<li[\s>]/g) ?? []).length, 7);
  assert.deepEqual(
    [...html.matchAll(/<li[\s\S]*?<time dateTime="([^"]+)"/g)].map((m) => m[1]),
    COVERED.days.map((d) => d.date),
  );
  for (const weekday of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) {
    assert.match(html, new RegExp(weekday));
  }
  assert.match(html, /Songkran Festival/);
  assert.match(html, /Prepare Songkran content in advance/);
  assert.doesNotMatch(html, /เตรียมเนื้อหาสงกรานต์ล่วงหน้า/);
  // Machine-readable week range and generation time, converted to Bangkok.
  assert.match(html, /<time dateTime="2026-04-13">/);
  assert.match(html, /<time dateTime="2026-04-19">/);
  assert.match(html, /<time dateTime="2026-04-13T05:00:00\.000Z"[^>]*>([^<]*12:00)/);
  assert.match(html, /\(Asia\/Bangkok\)/);
});

test("ready Thai forecast shows Thai weekdays, labels, and recommendation only", async () => {
  const { html } = await renderCard(readyResult(COVERED), { lang: "th" });

  assert.equal((html.match(/<li[\s>]/g) ?? []).length, 7);
  for (const weekday of ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"]) {
    assert.match(html, new RegExp(weekday));
  }
  assert.doesNotMatch(html, /Monday|Tuesday|Wednesday/);
  assert.match(html, /เทศกาลสงกรานต์/);
  assert.match(html, /เตรียมเนื้อหาสงกรานต์ล่วงหน้า/);
  assert.doesNotMatch(html, /Prepare Songkran content in advance/);
  assert.match(html, /เวลาเอเชีย\/กรุงเทพฯ/);
  // Long Thai labels must be allowed to wrap instead of overflowing at 320px.
  assert.match(html, /break-words/);
  assert.match(html, /min-w-0/);
  assert.match(html, /flex-wrap/);
});

test("recommendation attribution is truthful for AI and calendar fallback", async () => {
  const ai = await renderCard(readyResult(COVERED, { usedLlm: true }), { lang: "en" });
  assert.match(ai.html, /AI-generated recommendation/);
  assert.doesNotMatch(ai.html, /Calendar-based recommendation/);

  const fallback = await renderCard(readyResult(COVERED, { usedLlm: false }), { lang: "en" });
  assert.match(fallback.html, /Calendar-based recommendation/);
  assert.doesNotMatch(fallback.html, /AI-generated recommendation/);

  const fallbackTh = await renderCard(readyResult(COVERED, { usedLlm: false }), { lang: "th" });
  assert.match(fallbackTh.html, /คำแนะนำจากปฏิทิน/);
  assert.doesNotMatch(fallbackTh.html, /คำแนะนำที่สร้างโดย AI/);
});

test("ready forecast names its sources as links", async () => {
  const { html } = await renderCard(readyResult(COVERED), { lang: "en" });

  for (const url of COVERED.sources) {
    assert.ok(html.includes(`href="${url}"`), url);
  }
  assert.match(html, /banhwa\.go\.th/);
  assert.match(html, /thaigov\.go\.th/);
  assert.match(html, /Sources:/);
});

test("missing-holiday coverage is explicit, separate from the no-weather note", async () => {
  const { html } = await renderCard(
    readyResult(PARTIAL, { generatedAt: "2026-12-31T05:00:00.000Z" }),
    { lang: "en" },
  );

  const gap = html.match(/Holiday coverage is not available for ([\s\S]*?)Public holidays are not shown for those dates\./);
  assert.ok(gap, "expected an explicit holiday-coverage gap message");
  for (const date of ["2027-01-01", "2027-01-02", "2027-01-03"]) {
    assert.ok(gap[1].includes(`dateTime="${date}"`), `gap should list ${date}`);
  }
  for (const date of ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]) {
    assert.ok(!gap[1].includes(`dateTime="${date}"`), `gap must not list covered ${date}`);
  }
  // The no-weather note is its own message, outside the coverage sentence.
  assert.match(html, /does not include weather data/);
  assert.ok(!gap[0].includes("weather"), "coverage message must not mention weather");
  assert.equal((html.match(/<li[\s>]/g) ?? []).length, 7);

  const th = await renderCard(readyResult(PARTIAL, { generatedAt: "2026-12-31T05:00:00.000Z" }), {
    lang: "th",
  });
  assert.match(th.html, /ยังไม่มีข้อมูลวันหยุดราชการสำหรับ/);
  assert.match(th.html, /ไม่รวมข้อมูลสภาพอากาศ/);
});

test("a fully uncovered week guesses no holidays and lists no sources", async () => {
  const { html } = await renderCard(
    readyResult(UNCOVERED, { generatedAt: "2027-01-05T05:00:00.000Z" }),
    { lang: "en" },
  );

  assert.equal((html.match(/<li[\s>]/g) ?? []).length, 7);
  assert.match(html, /Holiday coverage is not available for/);
  assert.doesNotMatch(html, /New Year/);
  assert.doesNotMatch(html, /Sources:/);
});

test("unavailable English state says unavailable and check back later, with no Monday promise or ready content", async () => {
  const { html, calls } = await renderCard({ status: "unavailable" }, { lang: "en" });

  assert.deepEqual(calls, [WS]);
  assert.match(html, /Weekly forecast/);
  assert.match(html, /This week's forecast is unavailable/);
  assert.match(html, /Please check back later/);
  // The same unavailable result can mean an in-flight claim, a read error, or
  // invalid data, so no weekday, timing, or specific cause is promised.
  assert.doesNotMatch(html, /Monday/i);
  assert.doesNotMatch(html, /<li[\s>]/);
  assert.doesNotMatch(html, /<time/);
  assert.doesNotMatch(html, /weather/i);
  assert.doesNotMatch(html, /<button[\s>]/);
  // No ready-only content: no recommendation, attribution, sources, or generated time.
  assert.doesNotMatch(html, /Prepare Songkran content in advance|AI-generated recommendation|Calendar-based recommendation/);
  assert.doesNotMatch(html, /Sources:|Generated/);
  // No zero placeholders standing in for missing forecast values.
  assert.doesNotMatch(html, />\s*0\s*</);
});

test("unavailable Thai state mirrors the unavailable message without a Monday promise or English leakage", async () => {
  const { html } = await renderCard({ status: "unavailable" }, { lang: "th" });

  assert.match(html, /พยากรณ์รายสัปดาห์/);
  assert.match(html, /พยากรณ์สัปดาห์นี้ยังไม่พร้อมใช้งาน/);
  assert.match(html, /โปรดกลับมาตรวจสอบอีกครั้งภายหลัง/);
  assert.doesNotMatch(html, /เช้าวันจันทร์|วันจันทร์/);
  assert.doesNotMatch(html, /Monday|Weekly forecast|weather|unavailable|check back later/i);
  assert.doesNotMatch(html, /<li[\s>]/);
  assert.doesNotMatch(html, /<time/);
  // No ready-only content in Thai either.
  assert.doesNotMatch(html, /เตรียมเนื้อหาสงกรานต์ล่วงหน้า|คำแนะนำที่สร้างโดย AI|คำแนะนำจากปฏิทิน/);
  assert.doesNotMatch(html, /แหล่งข้อมูล:|สร้างเมื่อ/);
});

test("blank workspace renders nothing and never calls the forecast service", async () => {
  const { html, calls } = await renderCard(readyResult(COVERED), { workspaceId: "   " });

  assert.equal(html, "");
  assert.deepEqual(calls, []);
});

test("Suspense fallback is localized, busy, and skeleton-only", () => {
  const { card } = loadCard({ status: "unavailable" });

  const en = decode(renderToStaticMarkup(React.createElement(card.WeeklyForecastCardFallback, { lang: "en" })));
  assert.match(en, /aria-busy="true"/);
  assert.match(en, /Weekly forecast/);
  assert.match(en, /Loading weekly forecast/);
  assert.doesNotMatch(en, /<li[\s>]/);

  const th = decode(renderToStaticMarkup(React.createElement(card.WeeklyForecastCardFallback, { lang: "th" })));
  assert.match(th, /พยากรณ์รายสัปดาห์/);
  assert.match(th, /กำลังโหลดพยากรณ์รายสัปดาห์/);
});

test("ready card exposes labelled-region, heading, list, and time semantics", async () => {
  const { html } = await renderCard(readyResult(COVERED), { lang: "en" });

  assert.match(html, /<section aria-labelledby="weekly-forecast-title"/);
  assert.match(html, /<h2 id="weekly-forecast-title">Weekly forecast<\/h2>/);
  assert.match(html, /<ul aria-label="Days this week"/);
  assert.ok((html.match(/<time dateTime=/g) ?? []).length >= 10, "day, week, and generated times");
  assert.match(html, /target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /<button[\s>]/);
  assert.doesNotMatch(html, /onClick/);
});

test("Overview wires the card once, for the verified workspace, in Suspense", () => {
  const page = fs.readFileSync(PAGE_PATH, "utf8");
  const cardSrc = fs.readFileSync(CARD_PATH, "utf8");

  assert.match(page, /WeeklyForecastCardFallback lang=\{lang\}/);
  assert.match(page, /<WeeklyForecastCard workspaceId=\{workspaceId\} lang=\{lang\} \/>/);
  assert.match(page, /\{workspaceId \? \([\s\S]*?<Suspense fallback=/);
  assert.equal((page.match(/WeeklyForecastCard/g) ?? []).length >= 2, true);

  // Server component only: no client bundle, click, or direct model/weather call.
  assert.doesNotMatch(cardSrc, /"use client"/);
  assert.match(cardSrc, /getOrCreateWeeklyForecast\(workspaceId\)/);
  assert.doesNotMatch(cardSrc, /callServerLlm|fetch\(|onClick|<button/);
  assert.doesNotMatch(cardSrc, /open-meteo|weatherapi|generativelanguage|@google\/generative-ai/i);
  // Unavailable copy never promises a weekday or an exact time: the same
  // result can mean an in-flight claim, a read error, or invalid data.
  assert.doesNotMatch(cardSrc, /Monday mornings|เช้าวันจันทร์/);
  assert.doesNotMatch(cardSrc, /\b\d{1,2}:\d{2}\b/);
  // Card primitives are reused rather than a hand-rolled surface.
  assert.match(cardSrc, /from "@\/components\/ui\/card"/);
  assert.match(cardSrc, /<Card>/);
});
