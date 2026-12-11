// In-platform Morning Brief (Step 2): pure signal/calendar builders, the
// Supabase server loader, and the /live card wiring. Fully offline: the real
// persona matcher and Thai calendar load through the TypeScript transpiler,
// and the loader runs against a fake Supabase client chain.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const NOW = new Date("2026-12-10T05:00:00.000Z"); // Bangkok: 2026-12-10 12:00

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

let supabaseAdminCalls = 0;
const TEST_MOCKS = {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      supabaseAdminCalls += 1;
      throw new Error("supabaseAdmin must not be called when a client is injected");
    },
  },
};

const brief = load("apps/web/lib/phase4/in-platform-brief.ts", TEST_MOCKS);

function readWeb(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function source(url, domain, publishedAt = "2026-12-09T00:00:00.000Z") {
  return { title: domain, url, source_domain: domain, source_tier: 1, published_at: publishedAt };
}

function chunk(overrides) {
  return {
    id: "chunk-1",
    cluster_key: "cluster-1",
    title: "Bangkok bakery cafes rush office lunch bread sets",
    summary:
      "Bakery cafes in Bangkok sell more bread and coffee shop lunch sets to office workers on weekdays",
    lane: "media",
    confidence_tier: "high_consensus",
    source_count: 3,
    sources: [
      source("https://example.com/bakery-lunch-rush", "example.com"),
      source("https://news.example.org/bakery-lunch", "news.example.org"),
      source("https://daily.example.net/cafe-bread", "daily.example.net"),
    ],
    published_at: "2026-12-09T00:00:00.000Z",
    ...overrides,
  };
}

const BAKERY_PERSONA = {
  business_name: "Sakura Bakery",
  products: "bakery bread cafe coffee shop lunch sets",
  audience: "office workers in Bangkok",
  competitors: "Bake House",
  watch_topics: ["bakery", "office lunch"],
};

// ----------------------------------------------- signal selection: filtering

test("selectInPlatformBriefSignals keeps only verified tiers with HTTPS sources", () => {
  const signals = brief.selectInPlatformBriefSignals(
    [
      chunk({ id: "ok" }),
      chunk({ id: "evergreen", confidence_tier: "evergreen" }),
      chunk({ id: "emerging", confidence_tier: "emerging" }),
      chunk({
        id: "http-only",
        sources: [source("http://example.com/plain-http", "example.com")],
      }),
      chunk({ id: "malformed", sources: [{ url: "not a url at all" }] }),
      chunk({ id: "no-sources", sources: [] }),
      null,
      "junk",
    ],
    BAKERY_PERSONA,
  );

  assert.equal(signals.length, 1);
  const [signal] = signals;
  assert.equal(signal.id, "ok");
  assert.equal(signal.confidenceTier, "high_consensus");
  assert.equal(signal.sourceUrl, "https://example.com/bakery-lunch-rush");
  assert.equal(signal.sourceDomain, "example.com");
  assert.equal(signal.publishedAt, "2026-12-09T00:00:00.000Z");
  assert.equal(signal.verifiedSourceCount, 3);
  assert.ok(signal.title.includes("bakery"));
  assert.ok(signal.chatPrompt.includes(signal.title), "chatPrompt drafts the signal title");
  assert.ok(signal.chatPrompt.includes(signal.sourceUrl), "chatPrompt cites the source URL");
});

test("primary verified source skips insecure/duplicate URLs and counts distinct HTTPS sources", () => {
  const signals = brief.selectInPlatformBriefSignals(
    [
      chunk({
        id: "mixed-sources",
        sources: [
          source("http://example.com/insecure-first", "example.com"),
          source("https://example.com/secure-primary", "example.com"),
          source("https://example.com/secure-primary", "example.com"),
          source("https://other.example.org/second", "other.example.org"),
        ],
      }),
    ],
    BAKERY_PERSONA,
  );

  assert.equal(signals.length, 1);
  assert.equal(signals[0].sourceUrl, "https://example.com/secure-primary");
  assert.equal(signals[0].verifiedSourceCount, 2);
});

// ------------------------------------- signal selection: dedupe and digests

test("deduplication by primary URL prefers the non-digest chunk over Weekly Industry Digest", () => {
  const primary = source("https://example.com/serum-surge", "example.com");
  const signals = brief.selectInPlatformBriefSignals(
    [
      chunk({
        id: "digest-1",
        cluster_key: "digest-2026-W50-beauty",
        title: "Weekly Industry Digest — beauty (2026-W50)",
        summary:
          "- Weekly Industry Digest — beauty (2026-W50): - Bangkok skincare serum sales surge: Thai beauty shoppers buy serums online",
        sources: [primary, source("https://other.example.org/serum-2", "other.example.org")],
      }),
      chunk({
        id: "real-1",
        title: "Bangkok skincare serum sales surge",
        summary: "Thai beauty shoppers buy serums online during payday promotions",
        sources: [primary, source("https://second.example.net/serum", "second.example.net")],
      }),
    ],
    { products: "skincare serum beauty", watch_topics: ["skincare", "serum"] },
  );

  assert.equal(signals.length, 1, "same primary URL collapses to one signal");
  assert.equal(signals[0].id, "real-1");
  assert.equal(signals[0].title, "Bangkok skincare serum sales surge");
  assert.doesNotMatch(signals[0].title, /Weekly Industry Digest/);
  assert.doesNotMatch(signals[0].summary, /Weekly Industry Digest/);
});

test("digest-only chunk strips nested digest prefixes and derives its title from the first bullet", () => {
  const signals = brief.selectInPlatformBriefSignals(
    [
      chunk({
        id: "digest-only",
        cluster_key: "digest-2026-W50-beauty",
        title: "Weekly Industry Digest — beauty (2026-W50)",
        summary:
          "- Bangkok clinic bookings rise: wellness clinics report more weekend appointments",
        sources: [source("https://example.com/clinic-rise", "example.com")],
      }),
      chunk({
        id: "nested-prefix",
        title: "Thai beauty shoppers stock up on serum",
        summary:
          "- Weekly Industry Digest — beauty (2026-W50): - Thai beauty shoppers stock up on serum during promotions",
        sources: [source("https://example.com/serum-stock-up", "example.com")],
      }),
    ],
    BAKERY_PERSONA,
  );

  assert.equal(signals.length, 2);
  const digestOnly = signals.find((signal) => signal.id === "digest-only");
  assert.ok(digestOnly, "digest-only chunk still surfaces");
  assert.equal(digestOnly.title, "Bangkok clinic bookings rise");
  assert.doesNotMatch(digestOnly.title, /Weekly Industry Digest/);
  assert.doesNotMatch(digestOnly.summary, /Weekly Industry Digest/);
  assert.match(digestOnly.summary, /wellness clinics/);

  const nested = signals.find((signal) => signal.id === "nested-prefix");
  assert.ok(nested, "chunk with nested digest prefix in summary still surfaces");
  assert.doesNotMatch(nested.summary, /Weekly Industry Digest/);
  assert.match(nested.summary, /stock up on serum/);
});

// ------------------------------------------ signal selection: persona ranking

test("persona ranking puts the bakery-matching signal first and exposes matched terms", () => {
  const signals = brief.selectInPlatformBriefSignals(
    [
      chunk({
        id: "watch-gadget",
        cluster_key: "cluster-watch",
        title: "Huawei watch smartwatch wearable tracker launches",
        summary: "A new wearable smartwatch fitness band arrives for runners",
        sources: [source("https://tech.example.com/watch-launch", "tech.example.com")],
      }),
      chunk({
        id: "bakery-lunch",
        cluster_key: "cluster-bakery",
        title: "Bangkok bakery cafes rush office lunch bread sets",
        summary:
          "Bakery cafes sell bread coffee and lunch sets to Bangkok office workers rush hour",
        sources: [source("https://food.example.com/bakery-lunch", "food.example.com")],
      }),
      chunk({
        id: "office-lunch",
        cluster_key: "cluster-office",
        title: "Office lunch demand climbs in Bangkok",
        summary: "Office workers buy more bakery lunch sets and cafe coffee on weekdays",
        sources: [source("https://biz.example.com/office-lunch", "biz.example.com")],
      }),
    ],
    BAKERY_PERSONA,
  );

  assert.equal(signals.length, 3);
  assert.equal(signals[0].id, "bakery-lunch", "strongest persona match ranks first");
  assert.ok(
    signals[0].matchedTerms.some((term) => ["bakery", "bread", "cafe", "lunch"].includes(term)),
    `matchedTerms should name bakery terms, got ${signals[0].matchedTerms.join(",")}`,
  );
  assert.notEqual(signals[signals.length - 1].id, "bakery-lunch");
});

test("selectInPlatformBriefSignals defaults to 3 and respects an explicit limit", () => {
  const many = [
    chunk({ id: "a", sources: [source("https://a.example.com/1", "a.example.com")] }),
    chunk({ id: "b", sources: [source("https://b.example.com/2", "b.example.com")] }),
    chunk({ id: "c", sources: [source("https://c.example.com/3", "c.example.com")] }),
    chunk({ id: "d", sources: [source("https://d.example.com/4", "d.example.com")] }),
  ];
  assert.equal(brief.selectInPlatformBriefSignals(many, null).length, 3);
  assert.equal(brief.selectInPlatformBriefSignals(many, null, 2).length, 2);
  assert.equal(brief.selectInPlatformBriefSignals(many, null, 0).length, 0);
  assert.deepEqual(brief.selectInPlatformBriefSignals([], null), []);
  assert.deepEqual(brief.selectInPlatformBriefSignals(null, null), []);
});

// ------------------------------------------------------- Thai calendar window

test("buildUpcomingThaiCalendarWindow returns labelled moments inside the 14-day Bangkok window", () => {
  const moments = brief.buildUpcomingThaiCalendarWindow(NOW);

  assert.ok(moments.length > 0, "window has moments");
  assert.ok(moments.length <= 6, "window is capped at 6 items");
  for (const moment of moments) {
    assert.match(moment.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(
      moment.date >= "2026-12-10" && moment.date <= "2026-12-23",
      `${moment.date} stays inside the 14-day window starting 2026-12-10`,
    );
    assert.ok(moment.daysUntil >= 0 && moment.daysUntil <= 13);
    assert.ok(moment.labelTh && moment.labelEn && moment.chatPrompt);
    assert.ok(moment.chatPrompt.includes(moment.date), "calendar prompt names its date");
  }
  const dates = moments.map((moment) => moment.date);
  assert.deepEqual(dates, [...dates].sort(), "moments are chronological");

  const doubleDay = moments.find((moment) => moment.date === "2026-12-12");
  assert.ok(doubleDay, "12.12 double day is in the window");
  assert.equal(doubleDay.kind, "double_day");
  assert.equal(doubleDay.daysUntil, 2);

  const midMonth = moments.filter((moment) => moment.kind === "mid_month");
  assert.deepEqual(
    midMonth.map((moment) => moment.date),
    ["2026-12-15", "2026-12-16"],
  );
});

test("calendar window marks today as daysUntil 0", () => {
  const moments = brief.buildUpcomingThaiCalendarWindow(new Date("2026-12-12T05:00:00.000Z"));
  const today = moments.find((moment) => moment.date === "2026-12-12");
  assert.ok(today, "today's double day is listed");
  assert.equal(today.daysUntil, 0);
});

test("consecutive payday days collapse to the first upcoming payday day", () => {
  // Bangkok 2026-12-24; the payday run spans Dec 25 – Jan 5 (across New Year).
  const moments = brief.buildUpcomingThaiCalendarWindow(new Date("2026-12-24T05:00:00.000Z"));
  const paydays = moments.filter((moment) => moment.kind === "payday");
  assert.equal(paydays.length, 1, "the whole payday run collapses to one strip item");
  assert.equal(paydays[0].date, "2026-12-25");
  assert.equal(paydays[0].daysUntil, 1);
  for (const moment of moments) {
    assert.ok(moment.date <= "2027-01-06", `${moment.date} inside the 14-day window`);
  }
});

test("a window starting mid-payday-run keeps today as the collapsed payday item", () => {
  const moments = brief.buildUpcomingThaiCalendarWindow(new Date("2026-12-28T05:00:00.000Z"));
  const paydays = moments.filter((moment) => moment.kind === "payday");
  assert.equal(paydays.length, 1);
  assert.equal(paydays[0].date, "2026-12-28");
  assert.equal(paydays[0].daysUntil, 0);
});

test("calendar window caps at 6 moments even over a long horizon and spans upcoming weeks", () => {
  const moments = brief.buildUpcomingThaiCalendarWindow(NOW, 60);
  assert.equal(moments.length, 6, "cap holds for a 60-day ask");
  assert.ok(
    moments.some((moment) => moment.date > "2026-12-13"),
    "moments come from upcoming weeks, not just the current one",
  );
  assert.ok(
    moments.some((moment) => moment.date === "2026-12-25" && moment.kind === "payday"),
    "the payday moment from a later week is included",
  );
  const paydayDates = moments.filter((moment) => moment.kind === "payday").map((m) => m.date);
  assert.deepEqual(paydayDates, [...new Set(paydayDates)], "no duplicate payday dates");
});

// ------------------------------------------------------------------- loader

function fakeSupabaseClient(result) {
  const calls = [];
  const chain = {
    from(table) {
      calls.push(["from", table]);
      return chain;
    },
    select(columns) {
      calls.push(["select", columns]);
      return chain;
    },
    in(column, values) {
      calls.push(["in", column, values]);
      return chain;
    },
    order(column, options) {
      calls.push(["order", column, options]);
      return chain;
    },
    limit(count) {
      calls.push(["limit", count]);
      return Promise.resolve(result);
    },
  };
  return { client: chain, calls };
}

test("loadInPlatformMorningBrief reads the freshest 24 verified chunks and builds both sections", async () => {
  const { client, calls } = fakeSupabaseClient({
    data: [chunk({ id: "loaded-1" })],
    error: null,
  });

  const loaded = await brief.loadInPlatformMorningBrief({
    workspaceId: "11111111-1111-4111-8111-111111111111",
    persona: BAKERY_PERSONA,
    now: NOW,
    client,
  });

  assert.equal(loaded.generatedDate, "2026-12-10");
  assert.equal(loaded.unavailable, false);
  assert.equal(loaded.signals.length, 1);
  assert.equal(loaded.signals[0].id, "loaded-1");
  assert.ok(loaded.calendarMoments.length > 0, "calendar strip is built locally");
  assert.ok(
    loaded.calendarMoments.some((moment) => moment.date === "2026-12-12"),
    "calendar includes the 12.12 double day",
  );

  assert.deepEqual(calls[0], ["from", "central_knowledge_chunks"]);
  const selectCall = calls.find(([name]) => name === "select");
  assert.ok(selectCall[1].includes("confidence_tier"), "selects the tier column");
  assert.ok(selectCall[1].includes("sources"), "selects the sources column");
  assert.deepEqual(calls.find(([name]) => name === "in"), [
    "in",
    "confidence_tier",
    ["high_consensus", "corroborated"],
  ]);
  assert.deepEqual(calls.find(([name]) => name === "order"), [
    "order",
    "published_at",
    { ascending: false },
  ]);
  assert.deepEqual(calls.find(([name]) => name === "limit"), ["limit", 24]);
});

test("loadInPlatformMorningBrief distinguishes DB failure (unavailable) from confirmed zero signals", async () => {
  const failed = fakeSupabaseClient({ data: null, error: { message: "db down" } });
  const unavailable = await brief.loadInPlatformMorningBrief({
    workspaceId: "ws-1",
    persona: BAKERY_PERSONA,
    now: NOW,
    client: failed.client,
  });
  assert.equal(unavailable.unavailable, true);
  assert.deepEqual(unavailable.signals, []);
  assert.equal(unavailable.generatedDate, "2026-12-10");
  assert.ok(
    unavailable.calendarMoments.length > 0,
    "calendar moments are still returned when the DB read fails",
  );

  const empty = fakeSupabaseClient({ data: [], error: null });
  const confirmedZero = await brief.loadInPlatformMorningBrief({
    workspaceId: "ws-1",
    persona: BAKERY_PERSONA,
    now: NOW,
    client: empty.client,
  });
  assert.equal(confirmedZero.unavailable, false);
  assert.deepEqual(confirmedZero.signals, [], "confirmed zero stays empty, not unavailable");
});

test("loadInPlatformMorningBrief reports unavailable when the client throws", async () => {
  const throwing = {
    from() {
      throw new Error("connection refused");
    },
  };
  const loaded = await brief.loadInPlatformMorningBrief({
    workspaceId: "ws-1",
    persona: null,
    now: NOW,
    client: throwing,
  });
  assert.equal(loaded.unavailable, true);
  assert.deepEqual(loaded.signals, []);
});

test("loadInPlatformMorningBrief defaults to supabaseAdmin() when no client is injected", async () => {
  const before = supabaseAdminCalls;
  const loaded = await brief.loadInPlatformMorningBrief({
    workspaceId: "ws-1",
    persona: null,
    now: NOW,
  });
  assert.ok(supabaseAdminCalls > before, "supabaseAdmin() is the default reader");
  assert.equal(loaded.unavailable, true, "a throwing admin client reads as unavailable");
});

test("builder module wires persona matcher, Thai calendar, and the server reader", () => {
  const lib = readWeb("apps/web/lib/phase4/in-platform-brief.ts");
  assert.ok(lib.includes("scoreSignalAgainstPersona"), "ranks with the persona matcher");
  assert.ok(
    lib.includes('from "@/lib/workspace-rag/persona-matcher"'),
    "imports the matcher from workspace-rag",
  );
  assert.ok(lib.includes("thaiMarketingWeek"), "uses the Thai marketing week source of truth");
  assert.ok(
    lib.includes('from "@/lib/forecast/thai-calendar"'),
    "imports thaiMarketingWeek from the forecast calendar",
  );
  assert.ok(lib.includes("supabaseAdmin()"), "server reader uses supabaseAdmin()");
  assert.ok(lib.includes("central_knowledge_chunks"), "reads central chunks");
  assert.ok(lib.includes("IN_PLATFORM_BRIEF_CHUNK_LIMIT = 24"), "reads the freshest 24 chunks");
  assert.doesNotMatch(lib, /callServerLlm|callLlm/, "no live LLM call on page load");
});

// ----------------------------------------------------------------- UI wiring

test("morning-brief-card.tsx is a shadcn client card with fallback, signals, and calendar strip", () => {
  const card = readWeb("apps/web/components/live/morning-brief-card.tsx");

  assert.match(card, /^"use client";/m, "card is a Client Component");
  assert.ok(card.includes('from "@/components/ui/card"'), "uses shadcn Card primitives");
  assert.ok(card.includes("CardHeader") && card.includes("CardContent"), "header/content slots");
  assert.ok(card.includes('from "@/components/ui/badge"'), "uses shadcn Badge");
  assert.ok(card.includes('from "@/components/ui/button"'), "uses shadcn Button");
  assert.ok(card.includes("buttonVariants"), "link buttons use buttonVariants");
  assert.ok(card.includes('from "@/components/ui/skeleton"'), "uses shadcn Skeleton");
  assert.ok(card.includes("export function MorningBriefCard"), "exports the card");
  assert.ok(
    card.includes("export function MorningBriefCardFallback"),
    "exports the fallback skeleton",
  );

  assert.ok(card.includes("Morning Brief ประจำวัน"), "Thai title");
  assert.ok(card.includes("Daily Morning Brief"), "English title");
  assert.ok(card.includes("/live/chat?handoffPrompt="), "chat handoff links");
  assert.ok(!card.includes("/live/settings?section=brief"), "brief settings shortcut removed");
  assert.ok(card.includes("ถาม Raily ต่อ"), "ask-Raily action per signal");
  assert.ok(card.includes("signal.confidenceTier"), "confidence badge bound to the tier");
  assert.ok(card.includes("signal.verifiedSourceCount"), "verified source count displayed");
  assert.ok(card.includes("signal.sourceUrl"), "clickable source link bound to sourceUrl");
  assert.ok(card.includes("signal.sourceDomain"), "source domain displayed");
  assert.ok(card.includes("signal.chatPrompt"), "ask link uses the pre-drafted chatPrompt");

  // Honest states stay distinct.
  assert.ok(card.includes("unavailable"), "unavailable branch present");
  assert.ok(card.includes("ยังไม่มีสัญญาณที่ยืนยันได้ในวันนี้"), "honest empty state");
  assert.ok(card.includes("โหลดสัญญาณ Morning Brief ไม่สำเร็จชั่วคราว"), "honest unavailable state");

  // Calendar strip relative labels.
  assert.ok(card.includes("วันนี้"), "today label");
  assert.ok(card.includes("พรุ่งนี้"), "tomorrow label");
  assert.ok(card.includes("อีก ${daysUntil} วัน"), "in-N-days label");

  // Craft rules.
  assert.ok(card.includes("min-h-11"), "44px touch targets");
  assert.ok(card.includes("min-w-0"), "min-width guards");
  assert.ok(card.includes("[overflow-wrap:anywhere]"), "long-token wrapping");
  assert.doesNotMatch(card, /!important/, "no !important");
  assert.doesNotMatch(card, /style=\{\{/, "no static inline layout styles");
});

test("create-task button posts to /api/lead/todos, locks on success, and calms 401/403 errors", () => {
  const card = readWeb("apps/web/components/live/morning-brief-card.tsx");

  assert.ok(card.includes("/api/lead/todos"), "posts to the todos endpoint");
  assert.ok(card.includes('method: "POST"'), "POST create");
  assert.ok(card.includes('<Button') && card.includes('type="button"'), "explicit button type");
  assert.ok(card.includes("สร้างงานแล้ว"), "locks to the created label on success");
  assert.ok(card.includes("disabled={state !== \"idle\"}"), "disabled while busy/done");
  assert.ok(card.includes("res.status === 401"), "401 gets its own calm notice");
  assert.ok(card.includes("res.status === 403"), "403 gets its own calm notice");
  assert.ok(
    card.includes("เข้าสู่ระบบก่อนเพื่อสร้างงานจากสัญญาณนี้"),
    "401 copy asks for sign-in without a raw code",
  );
  assert.ok(card.includes('role="status"'), "inline notice is a status region");
});

test("/live page mounts the server loader behind Suspense with the fallback", () => {
  const page = readWeb("apps/web/app/live/(shell)/page.tsx");

  assert.ok(page.includes("MorningBriefCardFallback"), "page imports the fallback");
  assert.match(
    page,
    /<Suspense fallback=\{<MorningBriefCardFallback/,
    "Suspense boundary uses the fallback",
  );
  assert.ok(page.includes("loadInPlatformMorningBrief"), "server loader is called from the page");
  assert.ok(page.includes("morningBriefSlot="), "slot is passed to the overview");
  assert.ok(page.includes("MorningBriefServerCard"), "server wrapper renders the client card");
});

test("lead-studio renders morningBriefSlot right after pulseBarSlot and overview-bento passes it through", () => {
  const studio = readWeb("apps/web/components/live/lead-studio.tsx");
  assert.ok(studio.includes("morningBriefSlot?: ReactNode"), "slot prop is typed");
  const pulseAt = studio.indexOf("{pulseBarSlot}");
  const briefAt = studio.indexOf("{morningBriefSlot}");
  assert.ok(pulseAt >= 0 && briefAt > pulseAt, "brief slot renders after the pulse bar");

  const bento = readWeb("apps/web/components/live/overview-bento.tsx");
  assert.ok(bento.includes("morningBriefSlot"), "bento accepts the slot");
  assert.ok(
    bento.includes("morningBriefSlot={morningBriefSlot}"),
    "bento forwards the slot to LeadStudio",
  );
});
