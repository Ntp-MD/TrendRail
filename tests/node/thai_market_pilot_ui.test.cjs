// Thai market pilot UI: tests at the useful boundaries only — response
// parsing, storage, panel rendering (comparison states), and container
// gating. Mock data throughout; no network, DOM clicks, or DB writes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");

function loadTsx(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      const base = path.join(WEB, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return loadTsx(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return loadTsx(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const div = ({ children, ...rest }) => React.createElement("div", rest, children);
const mocks = {
  "@/components/ui/button": {
    Button: ({ children, variant, size, ...rest }) => React.createElement("button", { type: rest.type ?? "button", ...rest }, children),
  },
  "@/components/ui/card": { Card: div, CardHeader: div, CardTitle: div, CardDescription: div, CardContent: div },
  "@/components/ui/badge": { Badge: ({ children, variant, ...rest }) => React.createElement("span", rest, children) },
};

const { ThaiMarketPilot, ThaiMarketPilotPanel, parseThaiMarketPilotResult, loadVerifiedFacts, saveVerifiedFacts } =
  loadTsx(path.join(WEB, "components/live/thai-market-pilot.tsx"), mocks);

const CHECKED_AT = "2026-11-27T11:30:00Z";
const result = (sources) => ({ scope: "itopplus-google-ads", checkedAt: CHECKED_AT, sources });
const verifiedFacts = (record) =>
  new Map(Object.entries(record).map(([sourceId, facts]) => [sourceId, new Map(Object.entries(facts))]));
const source = (id, name, status, facts, url = "https://example.com/page") => ({ id, name, url, status, facts });
const render = (props) => renderToStaticMarkup(React.createElement(ThaiMarketPilotPanel, props));

test("response boundary parses once, dedupes by stable IDs, and fails closed when malformed", () => {
  const parsed = parseThaiMarketPilotResult(
    result([
      source("s1", "One", "verified", [
        { id: "f1", excerpt: "first" },
        { id: "f1", excerpt: "duplicate ignored" },
        { id: "f2", excerpt: "" },
      ]),
      source("s1", "Duplicate source", "verified", [{ id: "f9", excerpt: "ignored" }]),
    ]),
  );
  assert.deepEqual(parsed, {
    checkedAt: CHECKED_AT,
    sources: [{ id: "s1", name: "One", url: "https://example.com/page", status: "verified", facts: [{ id: "f1", excerpt: "first" }] }],
  });
  assert.equal(parseThaiMarketPilotResult({ ...result([]), scope: "other" }), null);
  // Scope and source ID are separate keys: the source ID alone is not the scope.
  assert.equal(parseThaiMarketPilotResult({ ...result([]), scope: "itopplus" }), null);
  assert.equal(parseThaiMarketPilotResult({ ...result([]), checkedAt: "nope" }), null);
  assert.equal(parseThaiMarketPilotResult(result([source("s", "S", "ok", [])])), null);
  assert.equal(parseThaiMarketPilotResult(result([source("s", "S", "verified", [{ id: "f", excerpt: 3 }])])), null);
  assert.equal(parseThaiMarketPilotResult(null), null);
});

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)) };
}

test("storage boundary round-trips per workspace with no cross-workspace carryover", () => {
  const storage = fakeStorage();
  const facts = verifiedFacts({ itopplus: { headline: "Stored text" } });
  saveVerifiedFacts(storage, "workspace-a", facts);
  assert.deepEqual(loadVerifiedFacts(storage, "workspace-a"), facts);
  assert.equal(loadVerifiedFacts(storage, "workspace-b").size, 0);
  assert.equal(loadVerifiedFacts(storage, "").size, 0);
  assert.equal(loadVerifiedFacts(null, "workspace-a").size, 0);
});

test("storage boundary tolerates blocked access, malformed JSON, and hostile keys silently", () => {
  const blocked = {
    getItem() { throw new Error("denied"); },
    setItem() { throw new Error("denied"); },
  };
  assert.equal(loadVerifiedFacts(blocked, "workspace-a").size, 0);
  assert.doesNotThrow(() => saveVerifiedFacts(blocked, "workspace-a", verifiedFacts({ s: { f: "x" } })));

  const malformed = fakeStorage({ "thai-market-pilot:v1:workspace-a": "{{not json" });
  assert.equal(loadVerifiedFacts(malformed, "workspace-a").size, 0);

  const hostile = fakeStorage({
    "thai-market-pilot:v1:workspace-a":
      '{"__proto__":{"polluted":"yes"},"s":{"__proto__":"kept","constructor":"also-kept","bad":7,"empty":""}}',
  });
  const loaded = loadVerifiedFacts(hostile, "workspace-a");
  assert.equal(loaded.get("__proto__")?.get("polluted"), "yes");
  assert.equal(loaded.get("s")?.get("__proto__"), "kept");
  assert.equal(loaded.get("s")?.get("constructor"), "also-kept");
  assert.equal(loaded.get("s")?.has("bad"), false);
  assert.equal({}.polluted, undefined);
});

const previous = verifiedFacts({
  itopplus: { headline: "iTopPlus headline OLD" },
  smejump: { headline: "SMEJump same text", offer: "SMEJump offer last verified" },
  makewebeasy: { offer: "MakeWebEasy last verified offer" },
});
const checkedResult = {
  checkedAt: CHECKED_AT,
  sources: [
    source("itopplus", "ITP Ads", "verified", [{ id: "headline", excerpt: "iTopPlus headline NEW" }]),
    source("smejump", "iTopPlus Impostor", "verified", [{ id: "headline", excerpt: "SMEJump same text" }]),
    source("makewebeasy", "MakeWebEasy", "read_failed", []),
    source("primal", "Primal", "verified", [{ id: "headline", excerpt: "Primal first text" }]),
  ],
};

test("panel shows comparison states, exact excerpts, exact-ID roles, links and Bangkok time (EN)", () => {
  const html = render({ th: false, result: checkedResult, previous, onRun: () => {} });
  assert.match(html, /Thai market pilot: iTopPlus public Google Ads/);
  assert.match(html, /Offer terms can differ between providers/);
  assert.match(html, /27 Nov 2026, 18:30 \(UTC\+7\)/);
  assert.match(html, /Asia\/Bangkok/);
  assert.match(html, /dateTime="2026-11-27T11:30:00Z"/);
  // Exact ID wins over name: renamed iTopPlus is still iTopPlus; an iTopPlus-named provider is not.
  assert.match(html, /ITP Ads/);
  assert.match(html, /iTopPlus Impostor/);
  assert.equal([...html.matchAll(/>iTopPlus</g)].length, 1);
  // The other three server sources are comparison providers; iTopPlus is not one of them.
  assert.equal([...html.matchAll(/Comparison provider/g)].length, 3);
  // Changed: before and after.
  assert.match(html, /Changed/);
  assert.match(html, /iTopPlus headline OLD/);
  assert.match(html, /iTopPlus headline NEW/);
  // Unchanged.
  assert.match(html, /Unchanged since the last verified check/);
  assert.match(html, /SMEJump same text/);
  // Missing fact from a verified source, and a failed source: unverified, last verified retained.
  assert.match(html, /Not verified in this check/);
  assert.match(html, /SMEJump offer last verified/);
  assert.match(html, /MakeWebEasy last verified offer/);
  assert.match(html, /Could not read this source/);
  // Baseline.
  assert.match(html, /First recorded/);
  assert.match(html, /Primal first text/);
  assert.match(html, /href="https:\/\/example\.com\/page"/);
  assert.match(html, /Check again/);
});

test("panel speaks Thai with the same evidence and Bangkok time (TH)", () => {
  const html = render({ th: true, result: checkedResult, previous, onRun: () => {} });
  assert.match(html, /ตลาดไทยนำร่อง: iTopPlus บน Google Ads สาธารณะ/);
  assert.match(html, /เงื่อนไขข้อเสนออาจแตกต่างกันระหว่างผู้ให้บริการ/);
  assert.match(html, /27 พ\.ย\. 2026, 18:30 น\. \(UTC\+7\)/);
  assert.match(html, /ผู้ให้บริการเปรียบเทียบ/);
  assert.equal([...html.matchAll(/>iTopPlus</g)].length, 1);
  assert.equal([...html.matchAll(/ผู้ให้บริการเปรียบเทียบ/g)].length, 3);
  assert.match(html, /เปลี่ยนแปลง/);
  assert.match(html, /ข้อความเดิมจากการตรวจที่ยืนยันล่าสุด/);
  assert.match(html, /ยังยืนยันไม่ได้ในการตรวจครั้งนี้/);
  assert.match(html, /บันทึกครั้งแรก/);
  assert.match(html, /iTopPlus headline OLD/);
  assert.match(html, /iTopPlus headline NEW/);
});

test("idle, loading and error states stay bilingual, announced, and free of historical claims", () => {
  const idle = render({ th: false, onRun: () => {} });
  assert.match(idle, /No check run yet/);
  assert.match(idle, /cannot show earlier changes/);
  assert.match(idle, /Run check/);
  assert.doesNotMatch(idle, /Unchanged since|Sources checked/);
  assert.match(render({ th: true, onRun: () => {} }), /ยังไม่ได้ตรวจครั้งใด/);

  const pending = render({ th: false, pending: true, onRun: () => {} });
  assert.match(pending, /Checking…/);
  assert.match(pending, /Checking public source pages…/);
  assert.match(pending, /<button[^>]*disabled/);
  assert.match(pending, /role="status"/);

  const failed = render({ th: false, error: "The check could not finish. Please try again.", onRun: () => {} });
  assert.match(failed, /role="alert"/);
  assert.match(failed, /could not finish\. Please try again\./);
});

test("unsafe URLs never become links, excerpts never render as raw HTML, failed fields read as missing", () => {
  const html = render({
    th: false,
    previous: verifiedFacts({}),
    result: {
      checkedAt: CHECKED_AT,
      sources: [
        source("s1", "Unsafe", "verified", [{ id: "f1", excerpt: "<img src=x onerror=alert(2)>" }], "javascript:alert(1)"),
        source("s2", "Plain Http", "verified", [{ id: "f1", excerpt: "plain text" }], "http://example.com/insecure"),
        source("s3", "Unreadable", "field_not_found", []),
      ],
    },
    onRun: () => {},
  });
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /href="http:\/\/example\.com\/insecure"/);
  assert.match(html, /Source link unavailable/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(2\)&gt;/);
  assert.match(html, /Field not found on the page/);
  assert.match(html, /No verified text was received from this source in this check\./);
});

test("container renders only in development for an active workspace with canRun, and never fetches on mount", () => {
  const originalEnv = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error("mount must not fetch"); };
  const renderContainer = (props) => renderToStaticMarkup(React.createElement(ThaiMarketPilot, props));
  try {
    process.env.NODE_ENV = "development";
    assert.match(renderContainer({ workspaceId: "workspace-a", th: false, canRun: true }), /Run check/);
    assert.equal(renderContainer({ workspaceId: "workspace-a", th: false, canRun: false }), "");
    assert.equal(renderContainer({ workspaceId: "", th: false, canRun: true }), "");
    process.env.NODE_ENV = "production";
    assert.equal(renderContainer({ workspaceId: "workspace-a", th: false, canRun: true }), "");
    assert.equal(fetchCalls, 0);
  } finally {
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
    globalThis.fetch = originalFetch;
  }
});

test("source wiring keeps the pilot manual, dev-gated, exact-ID, and present in every monitor branch", () => {
  const componentSrc = fs.readFileSync(path.join(WEB, "components/live/thai-market-pilot.tsx"), "utf8");
  assert.doesNotMatch(componentSrc, /useEffect|dangerouslySetInnerHTML/);
  assert.match(componentSrc, /\/api\/overview\/competitor-url/);
  assert.match(componentSrc, /kind: "thai_market_pilot"/);
  assert.match(componentSrc, /sessionStorage/);
  assert.match(componentSrc, /NODE_ENV !== "development"/);
  assert.match(componentSrc, /const ITOPPLUS_SCOPE = "itopplus-google-ads"/);
  assert.match(componentSrc, /const ITOPPLUS_SOURCE_ID = "itopplus"/);
  assert.match(componentSrc, /raw\.scope !== ITOPPLUS_SCOPE/);
  assert.match(componentSrc, /source\.id === ITOPPLUS_SOURCE_ID/);
  assert.doesNotMatch(componentSrc, /includes\("itopplus"\)|as SourceStatus/);
  assert.match(componentSrc, /value is SourceStatus/);

  const pageSrc = fs.readFileSync(path.join(WEB, "app/live/(shell)/monitor/page.tsx"), "utf8");
  assert.match(pageSrc, /process\.env\.NODE_ENV === "development" && canRun/);
  assert.match(pageSrc, /key=\{`thai-market-pilot:\$\{workspaceId\}`\}/);
  assert.equal([...pageSrc.matchAll(/\{thaiMarketPilot\}/g)].length, 3);
  assert.match(pageSrc, /Could not load price watch data/);
  assert.match(pageSrc, /No confirmed competitor yet/);
  assert.match(pageSrc, /<CompetitorUrlPilot/);
});
