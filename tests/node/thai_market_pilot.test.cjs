const assert = require("node:assert/strict");
const fs = require("node:fs");
const { readFileSync } = fs;
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relative, mocks = {}) {
  const source = readFileSync(path.join(__dirname, "../../apps/web", relative), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", compiled)(exports, (name) => mocks[name] ?? require(name));
  return exports;
}

const aiContracts = load("lib/ai/contracts.ts");
const { decodeHtmlText } = load("lib/lead/contracts.ts", { "@/lib/ai/contracts": aiContracts });

const neverFetch = async () => assert.fail("extraction must not fetch");
function loadPilot(fetchPilotPage = neverFetch) {
  return load("lib/analysis/thai-market-pilot.ts", {
    "@/lib/analysis/competitor-url-source": { fetchPilotPage },
    "@/lib/lead/contracts": { decodeHtmlText },
  });
}
const pilot = loadPilot();

const FIXED_URLS = [
  "https://www.itopplus.com/services/google-ads",
  "https://www.smejump.co.th/google-ads-2024/",
  "https://www.makewebeasy.com/th/adwords",
  "https://www.primal.co.th/th/google-ads/",
];

const ITOPPLUS_HTML = `
  <html><head>
    <title>Google Advertising Premier Service 6 Months ฿1</title>
    <script>Google Advertising Premier Service 12 Months ฿2</script>
  </head><body>
    <p>แพ็กเกจอื่น ๆ ฿5,000</p>
    <div><span>Google Advertising Premier Service</span> <span>6 Months</span>
      <span>&#3647;</span><span>19,900</span></div>
    <div><span>Google Advertising Premier Service 12 Months</span> <span>฿35,900</span></div>
    <del>Google Advertising Premier Service 6 Months ฿1,111</del>
  </body></html>`;

const SMEJUMP_HTML = `
  <body>
    <p>แพ็กเกจอื่น 1,234 บาท/เดือน</p>
    <p>ราคารวมเริ่มต้น : 7,900 บาท/เดือน</p>
    <p>ค่าบริหารโฆษณา 20% (ขั้นต่ำ 3,000 บาท)</p>
  </body>`;

const MWE_HTML = `
  <body>
    <p>ค่าบริการอื่น 99%</p>
    <p>กรณีงบลงโฆษณา ตั้งแต่ 30,000 บาท/เดือน ทีมงานจะคิดค่าบริการเป็น 15%</p>
  </body>`;

const PRIMAL_TITLE_HTML = `
  <html><head><title>Primal | Google Premier Partner Agency</title></head>
  <body><h1>รับทำโฆษณา Google Ads</h1><p>ราคาเริ่มต้น ฿50,000</p></body></html>`;

test("iTopPlus keeps duration with each anchored price across adjacent spans", () => {
  const facts = pilot.extractThaiMarketFacts("itopplus", ITOPPLUS_HTML);
  assert.deepEqual(facts.map((fact) => fact.id), [
    "google_ads_premier_6_months",
    "google_ads_premier_12_months",
  ]);
  assert.match(facts[0].excerpt, /6 Months/);
  assert.match(facts[0].excerpt, /฿\s*19,900/);
  assert.match(facts[1].excerpt, /12 Months/);
  assert.match(facts[1].excerpt, /฿\s*35,900/);
  for (const fact of facts) {
    assert.doesNotMatch(fact.excerpt, /1,111|5,000/);
  }
  // Stable keys and excerpts on re-extraction.
  assert.deepEqual(pilot.extractThaiMarketFacts("itopplus", ITOPPLUS_HTML), facts);
});

test("iTopPlus never invents a price from unrelated numbers or a bare anchor", () => {
  assert.deepEqual(
    pilot.extractThaiMarketFacts(
      "itopplus",
      "<p>โปรโมชั่น ฿9,900</p><p>Google Advertising Premier Service 6 Months</p>",
    ),
    [],
  );
  assert.deepEqual(
    pilot.extractThaiMarketFacts("itopplus", "<p>9,900 ฿ Google Advertising Premier Service 6 Months</p>"),
    [],
  );
  assert.deepEqual(
    pilot.extractThaiMarketFacts(
      "itopplus",
      "<style>Google Advertising Premier Service 6 Months ฿9,900</style><p>ไม่มีราคา</p>",
    ),
    [],
  );
});

test("SME Jump retains starting total and management-fee minimum terms", () => {
  const facts = pilot.extractThaiMarketFacts("smejump", SMEJUMP_HTML);
  assert.deepEqual(facts.map((fact) => fact.id), [
    "starting_total_price",
    "ad_management_fee_minimum",
  ]);
  assert.match(facts[0].excerpt, /ราคารวมเริ่มต้น/);
  assert.match(facts[0].excerpt, /7,900\s*บาท\s*\/\s*เดือน/);
  assert.match(facts[1].excerpt, /ค่าบริหารโฆษณา/);
  assert.match(facts[1].excerpt, /\(ขั้นต่ำ\s*3,000\s*บาท\)/);
  assert.doesNotMatch(facts[0].excerpt, /1,234/);
});

test("SME Jump ignores script text and prices that precede the anchor", () => {
  const html = `
    <script>ราคารวมเริ่มต้น 1 บาท/เดือน ค่าบริหารโฆษณา (ขั้นต่ำ 1 บาท)</script>
    <p>9,999 บาท/เดือน ราคารวมเริ่มต้น</p>
    <p><s>ค่าบริหารโฆษณา (ขั้นต่ำ 2 บาท)</s></p>`;
  assert.deepEqual(pilot.extractThaiMarketFacts("smejump", html), []);
});

test("MakeWebEasy keeps threshold and percent in one conditional fact", () => {
  const facts = pilot.extractThaiMarketFacts("makewebeasy", MWE_HTML);
  assert.deepEqual(facts.map((fact) => fact.id), ["service_fee_percent_with_ad_spend_threshold"]);
  assert.match(facts[0].excerpt, /กรณีงบลงโฆษณา\s*ตั้งแต่\s*30,000\s*บาท\s*\/\s*เดือน/);
  assert.match(facts[0].excerpt, /ทีมงานจะคิดค่าบริการเป็น\s*15%/);
  assert.doesNotMatch(facts[0].excerpt, /99%/);
});

test("MakeWebEasy does not stitch a threshold and a percent from unrelated copy", () => {
  const split = `
    <p>กรณีงบลงโฆษณา ตั้งแต่ 30,000 บาท/เดือน</p>
    <p>ข้อเสนอพิเศษอื่นคิดค่าบริการเป็น 15%</p>`;
  assert.deepEqual(pilot.extractThaiMarketFacts("makewebeasy", split), []);
  assert.deepEqual(
    pilot.extractThaiMarketFacts("makewebeasy", "<p>กรณีงบลงโฆษณา ตั้งแต่ 30,000 บาท/เดือน</p>"),
    [],
  );
});

test("grouped decimals are preserved complete, never truncated to the integer part", () => {
  const facts = pilot.extractThaiMarketFacts(
    "itopplus",
    "<p>Google Advertising Premier Service 6 Months ฿68,800.50</p>" +
      "<p>Google Advertising Premier Service 12 Months ฿35,900.5</p>",
  );
  assert.equal(facts.length, 2);
  assert.match(facts[0].excerpt, /68,800\.50/);
  assert.match(facts[1].excerpt, /35,900\.5/);
  const sme = pilot.extractThaiMarketFacts(
    "smejump",
    "<p>ราคารวมเริ่มต้น 7,900.50 บาท/เดือน</p><p>ค่าบริหารโฆษณา (ขั้นต่ำ 3,000.25 บาท)</p>",
  );
  assert.match(sme[0].excerpt, /7,900\.50/);
  assert.match(sme[1].excerpt, /3,000\.25/);
});

test("malformed amount tokens are rejected instead of partially matched", () => {
  const cases = [
    ["itopplus", "<p>Google Advertising Premier Service 6 Months ฿68,80</p>"],
    ["itopplus", "<p>Google Advertising Premier Service 6 Months ฿68,800.505</p>"],
    ["itopplus", "<p>Google Advertising Premier Service 6 Months ฿68.800</p>"],
    ["itopplus", "<p>Google Advertising Premier Service 6 Months ฿68,,800</p>"],
    ["smejump", "<p>ราคารวมเริ่มต้น 68,80 บาท/เดือน</p>"],
    ["smejump", "<p>ค่าบริหารโฆษณา (ขั้นต่ำ 3,000.505 บาท)</p>"],
    [
      "makewebeasy",
      "<p>กรณีงบลงโฆษณา ตั้งแต่ 30,000 บาท/เดือน ทีมงานจะคิดค่าบริการเป็น 15.555%</p>",
    ],
  ];
  for (const [id, html] of cases) {
    assert.deepEqual(pilot.extractThaiMarketFacts(id, html), [], html);
  }
});

test("equivalent repeats collapse and conflicting amounts omit only that fact", () => {
  const equivalent = pilot.extractThaiMarketFacts(
    "itopplus",
    "<p>Google Advertising Premier Service 6 Months ฿19,900</p>" +
      "<p>Google Advertising Premier Service 6 Months ฿ 19,900</p>",
  );
  assert.deepEqual(equivalent.map((fact) => fact.id), ["google_ads_premier_6_months"]);
  assert.match(equivalent[0].excerpt, /19,900/);

  const conflicting = pilot.extractThaiMarketFacts(
    "itopplus",
    "<p>Google Advertising Premier Service 6 Months ฿19,900</p>" +
      "<p>Google Advertising Premier Service 6 Months ฿29,900</p>" +
      "<p>Google Advertising Premier Service 12 Months ฿35,900</p>",
  );
  assert.deepEqual(conflicting.map((fact) => fact.id), ["google_ads_premier_12_months"]);

  const sme = pilot.extractThaiMarketFacts(
    "smejump",
    "<p>ราคารวมเริ่มต้น 7,900 บาท/เดือน</p><p>ราคารวมเริ่มต้น 9,900 บาท/เดือน</p>" +
      "<p>ค่าบริหารโฆษณา (ขั้นต่ำ 3,000 บาท)</p>",
  );
  assert.deepEqual(sme.map((fact) => fact.id), ["ad_management_fee_minimum"]);

  const mwe = pilot.extractThaiMarketFacts(
    "makewebeasy",
    "<p>กรณีงบลงโฆษณา ตั้งแต่ 30,000 บาท/เดือน ทีมงานจะคิดค่าบริการเป็น 15%</p>" +
      "<p>กรณีงบลงโฆษณา ตั้งแต่ 30,000 บาท/เดือน ทีมงานจะคิดค่าบริการเป็น 20%</p>",
  );
  assert.deepEqual(mwe, []);
});

test("Primal verifies Google Premier Partner from title or H1 only, with no price", () => {
  const fromTitle = pilot.extractThaiMarketFacts("primal", PRIMAL_TITLE_HTML);
  assert.deepEqual(fromTitle.map((fact) => fact.id), ["google_premier_partner"]);
  assert.match(fromTitle[0].excerpt, /Google Premier Partner/);
  assert.doesNotMatch(fromTitle[0].excerpt, /50,000/);

  const fromH1 = pilot.extractThaiMarketFacts(
    "primal",
    "<html><head><title>Primal</title></head><body><h1>เราเป็น Google Premier Partner</h1></body></html>",
  );
  assert.deepEqual(fromH1.map((fact) => fact.id), ["google_premier_partner"]);
  assert.match(fromH1[0].excerpt, /Google Premier Partner/);
});

test("Primal ignores body mentions, struck-out text, and infers no price", () => {
  assert.deepEqual(
    pilot.extractThaiMarketFacts(
      "primal",
      "<html><head><title>Primal</title></head><body><h1>Google Ads Agency</h1><p>Google Premier Partner ฿9,900/เดือน</p></body></html>",
    ),
    [],
  );
  assert.deepEqual(
    pilot.extractThaiMarketFacts(
      "primal",
      "<html><head><title>Primal</title></head><body><h1><del>Google Premier Partner</del> เอเจนซี่</h1></body></html>",
    ),
    [],
  );
});

test("checkThaiMarketPilot isolates per-source failures and reads in parallel", async () => {
  const calls = [];
  const bodies = {
    [FIXED_URLS[0]]: { status: "ok", body: ITOPPLUS_HTML },
    [FIXED_URLS[1]]: { status: "ok", body: "<p>ไม่มีข้อมูลราคา</p>" },
    [FIXED_URLS[2]]: { status: "read_failed" },
  };
  const { checkThaiMarketPilot, THAI_MARKET_SOURCES } = loadPilot(async (url) => {
    calls.push(url);
    if (url === FIXED_URLS[3]) throw new Error("transport down");
    return bodies[url];
  });
  assert.deepEqual(THAI_MARKET_SOURCES.map((source) => source.url), FIXED_URLS);
  assert.deepEqual(THAI_MARKET_SOURCES.map((source) => source.id), [
    "itopplus",
    "smejump",
    "makewebeasy",
    "primal",
  ]);

  const pending = checkThaiMarketPilot(undefined, () => "2026-01-01T00:00:00.000Z");
  // All four fixed reads start before any result is awaited.
  assert.deepEqual(calls, FIXED_URLS);
  const result = await pending;

  assert.equal(result.scope, "itopplus-google-ads");
  assert.equal(result.checkedAt, "2026-01-01T00:00:00.000Z");
  assert.deepEqual(
    result.sources.map(({ id, status }) => ({ id, status })),
    [
      { id: "itopplus", status: "verified" },
      { id: "smejump", status: "field_not_found" },
      { id: "makewebeasy", status: "read_failed" },
      { id: "primal", status: "read_failed" },
    ],
  );
  assert.equal(result.sources[0].facts.length, 2);
  assert.deepEqual(result.sources[1].facts, []);
  assert.deepEqual(result.sources[2].facts, []);
  assert.deepEqual(result.sources[3].facts, []);
  // A verified row always carries at least one matched fact; missing is never 0.
  for (const source of result.sources) {
    if (source.status === "verified") assert.ok(source.facts.length >= 1, source.id);
  }
});

test("endpoint serves thai_market_pilot only in development behind existing gates", async () => {
  const workspaceId = "00000000-0000-0000-0000-000000000001";
  const fetched = [];
  const bodies = {
    [FIXED_URLS[0]]: ITOPPLUS_HTML,
    [FIXED_URLS[1]]: SMEJUMP_HTML,
    [FIXED_URLS[2]]: MWE_HTML,
    [FIXED_URLS[3]]: PRIMAL_TITLE_HTML,
  };
  const pilotModule = loadPilot(async (url) => {
    fetched.push(url);
    return { status: "ok", body: bodies[url] ?? "<p></p>", httpStatus: 200 };
  });
  const prohibited = () => assert.fail("thai_market_pilot must not reach storage");
  const savedCache = [];
  let cachedResult = null;
  const cacheModule = {
    saveThaiMarketPilotCache: async (ws, result) => {
      savedCache.push([ws, result]);
      cachedResult = result;
    },
    readThaiMarketPilotCache: async () => cachedResult,
  };
  const { POST } = load("app/api/overview/competitor-url/route.ts", {
    "@/lib/analysis/competitor-url-source": {
      normalizePilotUrl: (value) => new URL(value),
      fetchPilotPage: prohibited,
    },
    "@/lib/data/competitor-url-pilot": {
      checkCompetitorUrl: prohibited,
      readCompetitorUrlResult: prohibited,
      saveCompetitorUrlTarget: prohibited,
      setCompetitorUrlDailyCheck: prohibited,
    },
    "@/lib/variant": { assertWritable() {}, dailyCompetitorChecksAvailable: () => false },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => workspaceId,
      requireActorId: async () => workspaceId,
      requireWorkspacePermission: async (permission) => {
        assert.equal(permission, "collect.run");
      },
    },
    "@/lib/analysis/thai-market-pilot": pilotModule,
    "@/lib/analysis/thai-market-pilot-cache": cacheModule,
  });

  const request = (withOrigin = true) =>
    new Request("https://app.fixture.com/api/overview/competitor-url", {
      method: "POST",
      headers: {
        ...(withOrigin ? { origin: "https://app.fixture.com" } : {}),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        kind: "thai_market_pilot",
        workspaceId,
        url: "https://evil.example/phish",
        config: { urls: ["https://evil.example/phish"] },
      }),
    });

  const previousEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    assert.equal((await POST(request())).status, 403);
    assert.deepEqual(fetched, []);
    assert.deepEqual(savedCache, []);

    process.env.NODE_ENV = "development";
    assert.equal((await POST(request(false))).status, 403);
    assert.deepEqual(fetched, []);
    assert.deepEqual(savedCache, []);

    const response = await POST(request());
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.scope, "itopplus-google-ads");
    assert.equal(typeof body.checkedAt, "string");
    assert.deepEqual(body.sources.map((source) => source.url), FIXED_URLS);
    assert.deepEqual(body.sources.map((source) => source.status), [
      "verified",
      "verified",
      "verified",
      "verified",
    ]);
    // Caller-supplied URL/config ignored: only the four fixed pages fetched.
    assert.deepEqual(fetched, FIXED_URLS);
    // The usable result is stored for this workspace before it is returned,
    // with its public response shape unchanged (no result wrapper).
    assert.equal(savedCache.length, 1);
    assert.equal(savedCache[0][0], workspaceId);
    assert.deepEqual(savedCache[0][1], body);
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
  }
});

test("development loopback Host allows 127.0.0.1 when server URL is localhost, others stay forbidden", async () => {
  const workspaceId = "00000000-0000-0000-0000-000000000001";
  const checked = [];
  const prohibited = () => assert.fail("loopback origin check must not reach storage");
  const { POST } = load("app/api/overview/competitor-url/route.ts", {
    "@/lib/analysis/competitor-url-source": {
      normalizePilotUrl: (value) => new URL(value),
      fetchPilotPage: prohibited,
    },
    "@/lib/data/competitor-url-pilot": {
      checkCompetitorUrl: async (...args) => {
        checked.push(args);
        return { status: "ok" };
      },
      readCompetitorUrlResult: prohibited,
      saveCompetitorUrlTarget: prohibited,
      setCompetitorUrlDailyCheck: prohibited,
    },
    "@/lib/variant": { assertWritable() {}, dailyCompetitorChecksAvailable: () => false },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => workspaceId,
      requireActorId: async () => workspaceId,
      requireWorkspacePermission: async (permission) => {
        assert.equal(permission, "collect.run");
      },
    },
  });

  // Next may build the server URL with localhost while the browser uses
  // 127.0.0.1; a null override value omits that header entirely.
  const loopbackRequest = (overrides = {}) => {
    const headers = {
      origin: "http://127.0.0.1:3000",
      host: "127.0.0.1:3000",
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
      ...overrides,
    };
    for (const [name, value] of Object.entries(headers)) {
      if (value === null) delete headers[name];
    }
    return new Request("http://localhost:3000/api/overview/competitor-url", {
      method: "POST",
      headers,
      body: JSON.stringify({
        kind: "check",
        workspaceId,
        targetId: workspaceId,
        idempotencyKey: "fixture-request-01",
      }),
    });
  };

  const previousEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "development";
    const allowed = await POST(loopbackRequest());
    assert.equal(allowed.status, 200);
    assert.deepEqual(checked, [[workspaceId, workspaceId, "fixture-request-01"]]);

    // Foreign Origin/Host is not loopback, even with same-origin metadata.
    assert.equal(
      (
        await POST(
          loopbackRequest({ origin: "http://evil.example:3000", host: "evil.example:3000" }),
        )
      ).status,
      403,
    );
    // Without Sec-Fetch-Site: same-origin the alternate match never applies.
    assert.equal((await POST(loopbackRequest({ "sec-fetch-site": null }))).status, 403);
    // Port must match the server URL port.
    assert.equal(
      (
        await POST(
          loopbackRequest({ origin: "http://127.0.0.1:9999", host: "127.0.0.1:9999" }),
        )
      ).status,
      403,
    );
    // X-Forwarded-Host is never trusted in place of the actual Host.
    assert.equal(
      (
        await POST(
          loopbackRequest({ host: "evil.example:3000", "x-forwarded-host": "127.0.0.1:3000" }),
        )
      ).status,
      403,
    );
    assert.equal(checked.length, 1);

    process.env.NODE_ENV = "production";
    // The alternate loopback match is development-only.
    assert.equal((await POST(loopbackRequest())).status, 403);
    assert.equal(checked.length, 1);
    // The strict origin match still works in production without the metadata.
    assert.equal(
      (
        await POST(
          loopbackRequest({
            origin: "http://localhost:3000",
            host: "localhost:3000",
            "sec-fetch-site": null,
          }),
        )
      ).status,
      200,
    );
    assert.equal(checked.length, 2);
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
  }
});

const CACHE_CHECKED_AT = "2026-01-01T00:00:00.000Z";
const cacheSource = (index, status, facts = []) => ({
  id: ["itopplus", "smejump", "makewebeasy", "primal"][index],
  name: ["iTopPlus", "SME Jump", "MakeWebEasy", "Primal"][index],
  url: FIXED_URLS[index],
  status,
  facts,
});
const usableSnapshot = {
  scope: "itopplus-google-ads",
  checkedAt: CACHE_CHECKED_AT,
  sources: [
    cacheSource(0, "verified", [
      { id: "google_ads_premier_6_months", excerpt: "Google Advertising Premier Service 6 Months ฿19,900" },
    ]),
    cacheSource(1, "verified", [{ id: "starting_total_price", excerpt: "ราคารวมเริ่มต้น 7,900 บาท/เดือน" }]),
    cacheSource(2, "read_failed"),
    cacheSource(3, "field_not_found"),
  ],
};
const failedSnapshot = {
  scope: "itopplus-google-ads",
  checkedAt: "2026-01-02T00:00:00.000Z",
  sources: [0, 1, 2, 3].map((index) => cacheSource(index, "read_failed")),
};

function loadCache() {
  return load("lib/analysis/thai-market-pilot-cache.ts", {
    "@/lib/analysis/thai-market-pilot": pilot,
  });
}

function filesUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}

test("pilot cache round-trips per workspace on disk and strips caller-supplied fields", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thai-market-pilot-cache-"));
  try {
    const { readThaiMarketPilotCache, saveThaiMarketPilotCache } = loadCache();
    const workspaceA = "workspace-a";
    const workspaceB = "workspace-b";

    assert.equal(await readThaiMarketPilotCache(workspaceA, dir), null);
    assert.equal(await saveThaiMarketPilotCache(workspaceA, {
      ...usableSnapshot,
      clientSecret: "evil-client-field",
      sources: usableSnapshot.sources.map((s) => ({ ...s, clientSecret: "evil-client-field" })),
    }, dir), true);
    assert.deepEqual(await readThaiMarketPilotCache(workspaceA, dir), usableSnapshot);
    assert.equal(await readThaiMarketPilotCache(workspaceB, dir), null);

    const otherSnapshot = {
      ...usableSnapshot,
      checkedAt: "2026-01-03T00:00:00.000Z",
      sources: usableSnapshot.sources.map((s) => ({ ...s })),
    };
    assert.equal(await saveThaiMarketPilotCache(workspaceB, otherSnapshot, dir), true);
    assert.deepEqual(await readThaiMarketPilotCache(workspaceB, dir), otherSnapshot);
    assert.deepEqual(await readThaiMarketPilotCache(workspaceA, dir), usableSnapshot);

    // One bounded JSON file per workspace; no raw workspace ID or caller
    // field reaches disk, and no temp files are left behind.
    const files = filesUnder(dir);
    assert.deepEqual(files.filter((f) => f.endsWith(".json")).length, 2);
    assert.equal(files.some((f) => f.includes(".tmp")), false);
    for (const file of files) {
      assert.equal(file.includes(workspaceA), false, file);
      assert.equal(file.includes(workspaceB), false, file);
      const content = fs.readFileSync(file, "utf8");
      assert.equal(content.includes("evil-client-field"), false);
      assert.ok(Buffer.byteLength(content) <= 64 * 1024);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("pilot cache yields null for bad files and keeps the last usable snapshot on total failure", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thai-market-pilot-cache-"));
  try {
    const { readThaiMarketPilotCache, saveThaiMarketPilotCache, isUsableThaiMarketPilotResult } =
      loadCache();
    const workspaceId = "workspace-a";
    assert.equal(isUsableThaiMarketPilotResult(usableSnapshot), true);
    assert.equal(isUsableThaiMarketPilotResult(failedSnapshot), false);
    assert.equal(isUsableThaiMarketPilotResult(null), false);

    assert.equal(await saveThaiMarketPilotCache(workspaceId, usableSnapshot, dir), true);
    // All-sources-failed and no-verified runs never replace the usable one.
    assert.equal(await saveThaiMarketPilotCache(workspaceId, failedSnapshot, dir), false);
    const noVerified = {
      scope: "itopplus-google-ads",
      checkedAt: "2026-01-04T00:00:00.000Z",
      sources: usableSnapshot.sources.map((s) => ({ ...s, status: "field_not_found", facts: [] })),
    };
    assert.equal(await saveThaiMarketPilotCache(workspaceId, noVerified, dir), false);
    assert.deepEqual(await readThaiMarketPilotCache(workspaceId, dir), usableSnapshot);

    // Malformed, wrong-scope, oversized, and unverified-without-facts files
    // all read as null instead of leaking a bad snapshot.
    const [file] = filesUnder(dir).filter((f) => f.endsWith(".json"));
    assert.ok(file);
    fs.writeFileSync(file, "{{not json");
    assert.equal(await readThaiMarketPilotCache(workspaceId, dir), null);
    fs.writeFileSync(file, JSON.stringify({ ...usableSnapshot, scope: "other-scope" }));
    assert.equal(await readThaiMarketPilotCache(workspaceId, dir), null);
    const verifiedWithoutFacts = {
      ...usableSnapshot,
      sources: usableSnapshot.sources.map((s) =>
        s.status === "verified" ? { ...s, facts: [] } : s,
      ),
    };
    fs.writeFileSync(file, JSON.stringify(verifiedWithoutFacts));
    assert.equal(await readThaiMarketPilotCache(workspaceId, dir), null);
    fs.writeFileSync(file, "x".repeat(65 * 1024));
    assert.equal(await readThaiMarketPilotCache(workspaceId, dir), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("latest reads the stored pilot snapshot with no fetch, scope/workspace/development gates intact", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thai-market-pilot-cache-"));
  const workspaceId = "00000000-0000-0000-0000-000000000001";
  const fetched = [];
  let failAll = false;
  const bodies = {
    [FIXED_URLS[0]]: ITOPPLUS_HTML,
    [FIXED_URLS[1]]: SMEJUMP_HTML,
    [FIXED_URLS[2]]: MWE_HTML,
    [FIXED_URLS[3]]: PRIMAL_TITLE_HTML,
  };
  const pilotModule = loadPilot(async (url) => {
    fetched.push(url);
    if (failAll) return { status: "read_failed" };
    return { status: "ok", body: bodies[url] ?? "<p></p>", httpStatus: 200 };
  });
  // Real cache module, rooted at the test temp dir via the OS temp override.
  const cacheModule = load("lib/analysis/thai-market-pilot-cache.ts", {
    "node:os": { tmpdir: () => dir },
    "@/lib/analysis/thai-market-pilot": pilotModule,
  });
  const prohibited = () => assert.fail("pilot kinds must not reach storage");
  const { POST } = load("app/api/overview/competitor-url/route.ts", {
    "@/lib/analysis/competitor-url-source": {
      normalizePilotUrl: (value) => new URL(value),
      fetchPilotPage: prohibited,
    },
    "@/lib/data/competitor-url-pilot": {
      checkCompetitorUrl: prohibited,
      readCompetitorUrlResult: prohibited,
      saveCompetitorUrlTarget: prohibited,
      setCompetitorUrlDailyCheck: prohibited,
    },
    "@/lib/variant": { assertWritable() {}, dailyCompetitorChecksAvailable: () => false },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => workspaceId,
      requireActorId: async () => workspaceId,
      requireWorkspacePermission: async (permission) => {
        assert.equal(permission, "collect.run");
      },
    },
    "@/lib/analysis/thai-market-pilot": pilotModule,
    "@/lib/analysis/thai-market-pilot-cache": cacheModule,
  });

  const request = (kind, overrides = {}) => {
    const headers = {
      origin: "https://app.fixture.com",
      "content-type": "application/json",
      ...overrides.headers,
    };
    for (const [name, value] of Object.entries(headers)) {
      if (value === undefined) delete headers[name];
    }
    return new Request("https://app.fixture.com/api/overview/competitor-url", {
      method: "POST",
      headers,
      body: JSON.stringify({
        kind,
        workspaceId: overrides.workspaceId ?? workspaceId,
        ...(overrides.body ?? {}),
      }),
    });
  };

  const previousEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "development";
    // Nothing stored yet: latest is { result: null } and fetches nothing.
    const empty = await POST(request("thai_market_pilot_latest"));
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), { result: null });
    assert.deepEqual(fetched, []);

    // Gates: cross-workspace body and missing Origin stay forbidden; the
    // stored snapshot is never read across workspaces.
    assert.equal(
      (await POST(request("thai_market_pilot_latest", { workspaceId: "another-workspace" }))).status,
      403,
    );
    assert.equal(
      (await POST(request("thai_market_pilot_latest", { headers: { origin: undefined } }))).status,
      403,
    );
    process.env.NODE_ENV = "production";
    assert.equal((await POST(request("thai_market_pilot_latest"))).status, 403);
    assert.deepEqual(fetched, []);
    process.env.NODE_ENV = "development";

    // Manual check keeps its bare response shape and stores the result.
    const manual = await POST(request("thai_market_pilot", {
      body: { url: "https://evil.example/phish", config: { urls: ["https://evil.example/phish"] } },
    }));
    assert.equal(manual.status, 200);
    const manualBody = await manual.json();
    assert.equal(manualBody.scope, "itopplus-google-ads");
    assert.deepEqual(fetched, FIXED_URLS);

    // Latest now returns exactly that snapshot, still with zero fetches.
    const latest = await POST(request("thai_market_pilot_latest"));
    assert.equal(latest.status, 200);
    assert.deepEqual(await latest.json(), { result: manualBody });
    assert.deepEqual(fetched, FIXED_URLS);

    // A total-failure manual run returns its own result but does not
    // overwrite the last usable snapshot readable from latest.
    failAll = true;
    const failed = await POST(request("thai_market_pilot"));
    assert.equal(failed.status, 200);
    const failedBody = await failed.json();
    assert.deepEqual(failedBody.sources.map((s) => s.status), [
      "read_failed",
      "read_failed",
      "read_failed",
      "read_failed",
    ]);
    assert.deepEqual(fetched, [...FIXED_URLS, ...FIXED_URLS]);
    const afterFailure = await POST(request("thai_market_pilot_latest"));
    assert.equal(afterFailure.status, 200);
    assert.deepEqual(await afterFailure.json(), { result: manualBody });
    assert.deepEqual(fetched, [...FIXED_URLS, ...FIXED_URLS]);
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
