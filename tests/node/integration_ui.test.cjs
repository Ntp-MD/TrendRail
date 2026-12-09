// Integrations page controls. The first two tests are the brief's static structure checks;
// the rest load the real component and render it with fixtures + mocked server actions so
// the assertions cover rendered markup rather than a bare string existence check.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const COMPONENT = path.resolve(WEB, "components/live/integration-setup.tsx");
const PAGE = path.resolve(WEB, "app/live/(shell)/sources/page.tsx");

/** Transpile a local TS/TSX module with JSX; callers inject the server-action boundary. */
function load(filename, mocks = {}) {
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
      const base = path.resolve(WEB, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return load(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return load(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const i18n = load(path.resolve(WEB, "lib/i18n.ts"));
const { tr } = i18n;

const calls = [];
const actionMocks = {
  requestOpenBrowser: async (sourceId) => {
    calls.push(["open", sourceId]);
    return "req-fixture";
  },
  requestTestConnection: async (sourceId, key) => {
    calls.push(["test", sourceId, key]);
    return { ok: true, message: "Connection successful" };
  },
  saveIntegrationKey: async (sourceId, key) => {
    calls.push(["save", sourceId, key]);
  },
  toggleSource: async (sourceId, enabled) => {
    calls.push(["toggle", sourceId, enabled]);
  },
};
const providerMocks = {
  useT: () => (thai) => tr("en", thai),
  T: ({ th }) => React.createElement(React.Fragment, null, tr("en", th)),
};
const componentModule = load(COMPONENT, {
  "next/navigation": { useRouter: () => ({ refresh() {} }) },
  "@/app/live/(shell)/sources/actions": actionMocks,
  "@/components/i18n/language-provider": providerMocks,
});
const { IntegrationSetup, resultCopy } = componentModule;

const COLLECTION_TIME_COMPONENT = path.resolve(
  WEB,
  "components/live/source-collection-time.tsx",
);
const { SourceCollectionTime } = load(COLLECTION_TIME_COMPONENT);
const FIXED_NOW = Date.parse("2026-06-15T12:00:00.000Z");

function renderCollectionTime(at, lang) {
  return renderToStaticMarkup(
    React.createElement(SourceCollectionTime, { at, lang, now: FIXED_NOW }),
  );
}

function agoIso(elapsedMs) {
  return new Date(FIXED_NOW - elapsedMs).toISOString();
}

const ADS_PAGE = path.resolve(WEB, "app/live/(shell)/ads/page.tsx");
const adsState = { lang: "th", fb: [], tt: [], fbTotal: null, ttTotal: null, calls: [] };
function AdsLink({ href, children, className }) {
  return React.createElement("a", { href, className }, children);
}
const { default: AdsPage } = load(ADS_PAGE, {
  "next/link": Object.assign(AdsLink, { default: AdsLink }),
  "@/components/i18n/language-provider": {
    useT: () => (thai) => tr(adsState.lang, thai),
    T: ({ th }) => React.createElement(React.Fragment, null, tr(adsState.lang, th)),
  },
  "@/lib/i18n-server": { getLang: async () => adsState.lang },
  "@/lib/data/items-query": {
    queryItems: async ({ source, pageSize }) => {
      adsState.calls.push([source, pageSize]);
      const items = source === "fbads" ? adsState.fb : adsState.tt;
      const total =
        source === "fbads"
          ? (adsState.fbTotal ?? items.length)
          : (adsState.ttTotal ?? items.length);
      return { items, total, page: 1, pages: 1 };
    },
  },
  // ItemRows only needs the pure band/label helpers; "@/lib/data/live" also pulls
  // the Supabase server boundary, which the offline loader must not touch.
  "@/lib/data/live": {
    scoreBand: () => ({ label: "ปกติ", cls: "steady" }),
    sourceLabel: (source) => source,
  },
});

function adItem(createdAt) {
  return {
    id: `ad-${createdAt}`,
    keyword: "keyword",
    source: "fbads",
    url: "https://example.com/ad",
    canonical_url: "https://example.com/ad",
    title: "Saved ad",
    author: "Advertiser",
    channel_url: "",
    score: 0,
    metric: "none",
    views: 0,
    published: "2026-06-01",
    created_at: createdAt,
    updated_at: createdAt,
  };
}

async function renderAds({ lang, fb = [], tt = [], fbTotal, ttTotal }) {
  adsState.lang = lang;
  adsState.fb = fb;
  adsState.tt = tt;
  adsState.fbTotal = fbTotal ?? null;
  adsState.ttTotal = ttTotal ?? null;
  adsState.calls.length = 0;
  const realNow = Date.now;
  Date.now = () => FIXED_NOW;
  try {
    // SSR separates adjacent text nodes with comments; drop them for text checks.
    return renderToStaticMarkup(await AdsPage()).replaceAll("<!-- -->", "");
  } finally {
    Date.now = realNow;
  }
}

const ADS_COPY = {
  th: {
    prefix: "บันทึกล่าสุดในรายการที่แสดง",
    none: "ไม่มีข้อมูลเวลา",
    stale: "ข้อมูลโฆษณาอาจเก่า",
    neutral: "โฆษณาเก็บแบบค้นหาด้วยตนเอง",
    empty: "ยังไม่มีโฆษณาที่เก็บไว้",
  },
  en: {
    prefix: "Last saved in this list",
    none: "No timestamp",
    stale: "Ads data may be stale",
    neutral: "Collected via manual search",
    empty: "No saved ads yet",
  },
};

function assertAdsNote(html, lang, ageLabel, stale) {
  const copy = ADS_COPY[lang];
  assert.ok(
    html.includes(`${copy.prefix} ${ageLabel}`),
    `${lang} note shows "${ageLabel}": ${html}`,
  );
  if (stale) {
    assert.ok(html.includes(copy.stale), `${lang} shows the stale note: ${html}`);
    assert.ok(!html.includes(copy.neutral), `${lang} drops the neutral note when stale`);
  } else {
    assert.ok(html.includes(copy.neutral), `${lang} shows the neutral note: ${html}`);
    assert.ok(!html.includes(copy.stale), `${lang} is not stale`);
  }
}

/** Distinct saved ads staggered by minute offset so channels never share row ids. */
function adItems(count, start = 0) {
  return Array.from({ length: count }, (_, i) => adItem(agoIso((start + i) * 60_000)));
}

function assertNoPartialNote(html, lang) {
  const marker = lang === "th" ? ": แสดง" : ": Showing";
  assert.ok(!html.includes(`FB Ads${marker}`), `${lang} shows no FB Ads partial-list note: ${html}`);
  assert.ok(
    !html.includes(`TikTok Ads${marker}`),
    `${lang} shows no TikTok Ads partial-list note: ${html}`,
  );
}

const HELP_API = {
  mode: "api",
  providerUrl: "https://bsky.app/",
  steps: ["เปิดเว็บ provider", "สร้าง token", "วาง token ในช่อง API key"],
};
const HELP_BROWSER = {
  mode: "browser",
  providerUrl: "https://www.tiktok.com/",
  steps: ["เปิดเว็บ provider", "เข้าสู่ระบบ"],
};
const SETTING = { sourceId: "S01", enabled: false, keyHint: "1234" };

function render(overrides = {}) {
  const props = {
    sourceId: "S01",
    setting: SETTING,
    help: HELP_API,
    canConfigure: true,
    simulate: false,
    pollRequest: async () => null,
    ...overrides,
  };
  return renderToStaticMarkup(React.createElement(IntegrationSetup, props));
}

test("integration-setup.tsx has the required control structure", () => {
  const source = fs.readFileSync(COMPONENT, "utf8");
  assert.match(source, /target="_blank"/, "provider link opens a new tab");
  assert.match(source, /rel="noopener noreferrer"/, "provider link is safe");
  assert.match(source, /requestTestConnection\s*\(/, "calls the test-connection action");
  assert.match(source, /requestOpenBrowser\s*\(/, "calls the open-browser action");
  assert.match(source, /aria-expanded=/, "the disclosure exposes its expanded state");
  assert.match(source, /MAX_POLLS/, "the poll has a bounded attempt budget");
  assert.match(source, /MAX_MISSES/, "repeated null snapshots end the poll");
  assert.match(source, /REQUEST_STATUS_UNAVAILABLE/, "the poll ends in a terminal state");
});

test("sources page renders IntegrationSetup with setting and help", () => {
  const source = fs.readFileSync(PAGE, "utf8");
  assert.match(source, /<IntegrationSetup\b/, "page renders the component");
  assert.match(source, /setting=\{/, "page passes setting");
  assert.match(source, /help=\{/, "page passes help");
});

test("api mode renders a disclosure, a safe provider link, and key controls", () => {
  const html = render();
  assert.match(html, /aria-expanded="false"/, "disclosure starts collapsed");
  assert.match(html, /How to set up/, "disclosure is translated in EN");
  assert.match(
    html,
    /href="https:\/\/bsky\.app\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
    "provider link carries both safety attributes",
  );
  assert.match(html, /type="password"/, "key field masks the typed credential");
  assert.match(html, /Test connection/, "test button is present");
  assert.match(html, /Save/, "save button is present");
  assert.match(html, /1234/, "only the key hint is shown");
  assert.doesNotMatch(html, /supersecretvalue/, "no credential value is rendered");
});

test("browser mode renders login and session-test buttons, not key controls", () => {
  const html = render({
    sourceId: "tiktok",
    setting: { sourceId: "tiktok", enabled: true, keyHint: null },
    help: HELP_BROWSER,
  });
  assert.match(html, /Open browser to sign in/);
  assert.match(html, /Sign in again to test session/, "session button is honest about reopening the browser");
  assert.match(html, /Testing the session reopens the browser to sign in again\./);
  assert.doesNotMatch(html, />Test session</, "the old misleading label is gone");
  assert.match(html, /https:\/\/www\.tiktok\.com\//);
  assert.doesNotMatch(html, /type="password"/);
  assert.doesNotMatch(html, /Test connection/);
});

test("none mode renders only an enable switch, with no disclosure or key input", () => {
  const html = render({ help: null });
  assert.match(html, /role="switch"/);
  assert.match(html, /aria-checked="false"/);
  assert.doesNotMatch(html, /aria-expanded=/);
  assert.doesNotMatch(html, /type="password"/);
});

test("only action controls are disabled when workspaces are unavailable", () => {
  const html = render({ canConfigure: false });
  assert.match(html, /Managing sources requires permission in this workspace\./);
  assert.match(html, /disabled/, "at least one action control is gated");
  const toggle = html.match(/<button[^>]*setup-how-toggle[^>]*>/)?.[0] ?? "";
  assert.ok(toggle, "the how-to disclosure is rendered");
  assert.doesNotMatch(toggle, /disabled/, "instructions stay readable without a workspace");
});

test("unknown server messages never leak raw English into the Thai UI", () => {
  const th = (source) => tr("th", source);
  const en = (source) => tr("en", source);
  assert.equal(resultCopy("Some mystery worker failure", th), "ไม่สามารถแปลข้อความสถานะได้ — กรุณาลองใหม่");
  assert.equal(resultCopy("Some mystery worker failure", en), "Status message unavailable — please try again.");
  assert.equal(resultCopy("LOGIN_TIMED_OUT", th), "หมดเวลาการเข้าสู่ระบบ browser — กรุณาลองใหม่");
  assert.equal(resultCopy("REQUEST_STATUS_UNAVAILABLE", en), "Worker status unavailable — please try again.");
});

test("mockup renders the same controls without calling any server action", () => {
  calls.length = 0;
  const html = render({ simulate: true });
  assert.match(html, /Test connection/);
  assert.match(html, /Save/);
  assert.equal(calls.length, 0, "simulated controls must not reach Supabase actions");
});

test("every authored integration-control copy string has an English mapping", () => {
  const authored = [
    "การตั้งค่า",
    "คีย์ API",
    "บันทึกแล้ว",
    "ทดสอบการเชื่อมต่อ",
    "เข้าสู่ระบบอีกครั้งเพื่อทดสอบ session",
    "การทดสอบ session จะเปิด browser ให้เข้าสู่ระบบอีกครั้ง",
    "เปิด browser เพื่อเข้าสู่ระบบ",
    "เปิดใช้งาน",
    "ต้องเปิดใช้งาน workspace ก่อนตั้งค่าแหล่งนี้",
    "เกิดข้อผิดพลาด กรุณาลองใหม่",
    "เชื่อมต่อสำเร็จ",
    "คีย์สั้นเกินไป — ต้องมีอย่างน้อย 16 ตัวอักษร",
    "รูปแบบคีย์ใช้ได้ — รอ collector",
    "ไม่มี endpoint สำหรับทดสอบแหล่งนี้",
    "ตรวจสอบการเชื่อมต่อไม่สำเร็จ",
    "ไม่มีการทดสอบการเชื่อมต่อสำหรับแหล่งนี้",
    "provider ปฏิเสธคีย์ ({status})",
    "บันทึก session ของ browser แล้ว",
    "ปิด browser โดยยังไม่ได้บันทึก session",
    "หมดเวลาการเข้าสู่ระบบ browser — กรุณาลองใหม่",
    "ไม่ได้รับสถานะจาก worker — กรุณาลองใหม่",
    "ไม่สามารถแปลข้อความสถานะได้ — กรุณาลองใหม่",
  ];
  for (const thai of authored) {
    assert.ok(Object.hasOwn(i18n.EN, thai), `EN mapping must exist for ${thai}`);
    assert.notEqual(tr("en", thai), thai, `${thai} must translate in EN`);
    assert.equal(tr("th", thai), thai, `${thai} stays Thai in th`);
  }
});

test("byok setup controls start collapsed behind a configure disclosure", () => {
  const html = render();
  assert.match(html, /aria-controls="setup-panel-S01"/, "a configure toggle controls the panel");
  assert.match(html, /Configure source/);
  assert.match(
    html,
    /id="setup-panel-S01"[^>]*hidden/,
    "the setup panel starts hidden",
  );
  assert.match(html, /aria-expanded="false"/, "the disclosure exposes its collapsed state");
});

test("source-collection-time shows Not collected yet when no timestamp was recorded", () => {
  for (const at of [null, undefined]) {
    const th = renderCollectionTime(at, "th");
    assert.ok(th.includes("ยังไม่เก็บข้อมูล"), `missing th copy for at=${at}`);
    assert.doesNotMatch(th, /<time\b/, "missing timestamp renders no time element");
    assert.doesNotMatch(th, /ที่แล้ว|ago/, "missing timestamp has no orphaned ago");
    const en = renderCollectionTime(at, "en");
    assert.ok(en.includes("Not collected yet"), `missing en copy for at=${at}`);
    assert.doesNotMatch(en, /<time\b/, "missing timestamp renders no time element");
    assert.doesNotMatch(en, /ที่แล้ว|ago/, "missing timestamp has no orphaned ago");
  }
});

test("source-collection-time shows No timestamp for invalid or future timestamps", () => {
  const cases = ["not-a-date", new Date(FIXED_NOW + 60_000).toISOString()];
  for (const at of cases) {
    const th = renderCollectionTime(at, "th");
    assert.ok(th.includes("ไม่มีข้อมูลเวลา"), `invalid/future th copy for at=${at}`);
    assert.doesNotMatch(th, /<time\b/, "invalid/future timestamp renders no time element");
    assert.doesNotMatch(th, /ที่แล้ว|ago/, "invalid/future timestamp has no orphaned ago");
    const en = renderCollectionTime(at, "en");
    assert.ok(en.includes("No timestamp"), `invalid/future en copy for at=${at}`);
    assert.doesNotMatch(en, /<time\b/, "invalid/future timestamp renders no time element");
    assert.doesNotMatch(en, /ที่แล้ว|ago/, "invalid/future timestamp has no orphaned ago");
  }
});

test("source-collection-time floors elapsed units with a fixed clock in Thai and English", () => {
  const cases = [
    // [elapsed ms, Thai label, English label]
    [0, "0 นาที ที่แล้ว", "0 min ago"],
    [(59 * 60 + 30) * 1_000, "59 นาที ที่แล้ว", "59 min ago"],
    [60 * 60 * 1_000, "1 ชม. ที่แล้ว", "1 h ago"],
    [((47 * 60 + 30) * 60) * 1_000, "47 ชม. ที่แล้ว", "47 h ago"],
    [48 * 60 * 60 * 1_000, "2 วัน ที่แล้ว", "2 days ago"],
  ];
  for (const [elapsedMs, thai, english] of cases) {
    const at = agoIso(elapsedMs);
    for (const [lang, expected] of [
      ["th", thai],
      ["en", english],
    ]) {
      const html = renderCollectionTime(at, lang);
      assert.ok(
        html.includes(`dateTime="${at}"`),
        `${lang} keeps the original dateTime value for at=${at}: ${html}`,
      );
      assert.ok(
        html.includes(`>${expected}</time>`),
        `${lang} shows "${expected}" inside the time element for at=${at}: ${html}`,
      );
    }
  }
});

test("ads page uses the latest valid saved time and ignores future timestamps", async () => {
  const fb = [
    adItem(new Date(FIXED_NOW + 3_600_000).toISOString()),
    adItem(agoIso(3 * 86_400_000)),
    adItem(agoIso(10 * 60_000)),
  ];
  const tt = [adItem(agoIso(2 * 3_600_000))];
  for (const [lang, label] of [
    ["th", "10 นาทีที่แล้ว"],
    ["en", "10 min ago"],
  ]) {
    const html = await renderAds({ lang, fb, tt });
    assertAdsNote(html, lang, label, false);
  }
  assert.deepEqual(adsState.calls, [
    ["fbads", 100],
    ["ttads", 100],
  ]);
});

test("ads page picks the most recent valid timestamp across both sources", async () => {
  const fb = [adItem(agoIso(5 * 86_400_000)), adItem(agoIso(2 * 3_600_000))];
  const tt = [adItem(agoIso(26 * 3_600_000)), adItem(agoIso(9 * 3_600_000))];
  for (const [lang, label] of [
    ["th", "2 ชม.ก่อน"],
    ["en", "2 h ago"],
  ]) {
    assertAdsNote(await renderAds({ lang, fb, tt }), lang, label, false);
  }
});

test("ads page falls back to no timestamp when every saved time is invalid or future", async () => {
  const fb = [adItem(""), adItem("not-a-date")];
  const tt = [adItem(new Date(FIXED_NOW + 60_000).toISOString())];
  for (const lang of ["th", "en"]) {
    const html = await renderAds({ lang, fb, tt });
    assertAdsNote(html, lang, ADS_COPY[lang].none, false);
  }
});

test("ads page treats exact now and the Unix epoch as valid saved times", async () => {
  const epochDays = Math.floor(FIXED_NOW / 86_400_000);
  for (const [lang, nowLabel, epochLabel] of [
    ["th", "0 นาทีที่แล้ว", `${epochDays} วันก่อน`],
    ["en", "0 min ago", `${epochDays} d ago`],
  ]) {
    assertAdsNote(
      await renderAds({ lang, fb: [adItem(new Date(FIXED_NOW).toISOString())] }),
      lang,
      nowLabel,
      false,
    );
    const epochHtml = await renderAds({ lang, fb: [adItem(new Date(0).toISOString())] });
    assertAdsNote(epochHtml, lang, epochLabel, true);
    assert.ok(!epochHtml.includes(ADS_COPY[lang].none), `${lang} epoch is not missing`);
  }
});

test("ads page floors minutes, then hours, then days at the 1h and 24h transitions", async () => {
  const cases = [
    [(59 * 60 + 30) * 1_000, "59 นาทีที่แล้ว", "59 min ago"],
    [3_600_000, "1 ชม.ก่อน", "1 h ago"],
    [(23 * 60 + 59) * 60_000, "23 ชม.ก่อน", "23 h ago"],
    [86_400_000, "1 วันก่อน", "1 d ago"],
  ];
  for (const [elapsedMs, thai, english] of cases) {
    for (const [lang, label] of [
      ["th", thai],
      ["en", english],
    ]) {
      assertAdsNote(
        await renderAds({ lang, fb: [adItem(agoIso(elapsedMs))] }),
        lang,
        label,
        false,
      );
    }
  }
});

test("ads page is stale only when the exact age exceeds 48 hours", async () => {
  for (const [lang, label] of [
    ["th", "2 วันก่อน"],
    ["en", "2 d ago"],
  ]) {
    assertAdsNote(
      await renderAds({ lang, fb: [adItem(agoIso(172_800_000))] }),
      lang,
      label,
      false,
    );
    assertAdsNote(
      await renderAds({ lang, fb: [adItem(agoIso(172_800_001))] }),
      lang,
      label,
      true,
    );
  }
});

test("ads page with no saved ads shows the empty state and no age note", async () => {
  for (const lang of ["th", "en"]) {
    const html = await renderAds({ lang });
    const copy = ADS_COPY[lang];
    assert.ok(html.includes(copy.empty), `${lang} shows the empty copy: ${html}`);
    assert.ok(!html.includes(copy.prefix), `${lang} shows no last-saved prefix`);
    assert.ok(!html.includes(copy.none), `${lang} shows no timestamp fallback`);
    assert.ok(!html.includes(copy.stale), `${lang} shows no stale note`);
    assert.ok(!html.includes(copy.neutral), `${lang} shows no neutral note`);
    assert.ok(!html.includes("ad-note"), `${lang} renders no ad note`);
    assertNoPartialNote(html, lang);
  }
});

test("ads page shows no partial-list note at the exact cap or below it", async () => {
  for (const lang of ["th", "en"]) {
    const html = await renderAds({
      lang,
      fb: adItems(100),
      fbTotal: 100,
      tt: adItems(2, 1_000),
      ttTotal: 2,
    });
    assertNoPartialNote(html, lang);
  }
  assert.deepEqual(adsState.calls, [
    ["fbads", 100],
    ["ttads", 100],
  ]);
});

test("ads page names only the truncated channel in Thai and in English", async () => {
  const th = await renderAds({
    lang: "th",
    fb: adItems(100),
    fbTotal: 1_234,
    tt: adItems(1, 1_000),
    ttTotal: 1,
  });
  assert.ok(
    th.includes("FB Ads: แสดง 100 จาก 1,234 รายการที่บันทึกไว้"),
    `th names FB Ads with formatted counts: ${th}`,
  );
  assert.ok(!th.includes("TikTok Ads: แสดง"), `th shows no TikTok Ads partial-list note: ${th}`);
  assert.ok(th.includes('href="/live/items?source=fbads"'), `th keeps the FB Ads channel link: ${th}`);
  assert.ok(
    th.includes('href="/live/items?source=ttads"'),
    `th keeps the TikTok Ads channel link: ${th}`,
  );

  const en = await renderAds({
    lang: "en",
    fb: adItems(1, 2_000),
    fbTotal: 1,
    tt: adItems(100, 3_000),
    ttTotal: 2_500,
  });
  assert.ok(
    en.includes("TikTok Ads: Showing 100 of 2,500 saved items"),
    `en names TikTok Ads with formatted counts: ${en}`,
  );
  assert.ok(!en.includes("FB Ads: Showing"), `en shows no FB Ads partial-list note: ${en}`);
  assert.deepEqual(adsState.calls, [
    ["fbads", 100],
    ["ttads", 100],
  ]);
});

test("ads page shows a separate partial-list note for each truncated channel", async () => {
  const fb = adItems(100);
  const tt = adItems(100, 1_000);
  for (const [lang, fbNote, ttNote] of [
    ["th", "FB Ads: แสดง 100 จาก 150 รายการที่บันทึกไว้", "TikTok Ads: แสดง 100 จาก 200 รายการที่บันทึกไว้"],
    ["en", "FB Ads: Showing 100 of 150 saved items", "TikTok Ads: Showing 100 of 200 saved items"],
  ]) {
    const html = await renderAds({ lang, fb, tt, fbTotal: 150, ttTotal: 200 });
    assert.ok(html.includes(fbNote), `${lang} shows the FB Ads note "${fbNote}": ${html}`);
    assert.ok(html.includes(ttNote), `${lang} shows the TikTok Ads note "${ttNote}": ${html}`);
    assert.equal(html.split(fbNote).length - 1, 1, `${lang} shows the FB Ads note once`);
    assert.equal(html.split(ttNote).length - 1, 1, `${lang} shows the TikTok Ads note once`);
  }
});
