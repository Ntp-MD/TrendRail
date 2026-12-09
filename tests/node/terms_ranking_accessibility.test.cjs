// Top Terms ranking links: accessible names expose the visible trend badge and,
// for the lead row only, the visible previous-period comparison. The real page is
// rendered offline (source_health.test.cjs loader pattern, extended with mocks
// for its server boundaries); assertions cover names and hrefs, not layout.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");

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
      const base = path.join(WEB, id.slice(2));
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

const { tr } = load(path.join(WEB, "lib/i18n.ts"));

const state = { lang: "en", current: null, previous: null, calls: [] };

function Link({ href, children, prefetch, ...rest }) {
  return React.createElement("a", { href, ...rest }, children);
}
const mocks = {
  "next/link": Object.assign(Link, { default: Link }),
  "@/components/i18n/language-provider": {
    T: ({ th }) => React.createElement(React.Fragment, null, tr(state.lang, th)),
    useT: () => (thai) => tr(state.lang, thai),
    useLang: () => state.lang,
  },
  "@/components/live/context-bar": {
    ContextBar: () => React.createElement("div", { "data-context-bar": "" }),
  },
  "@/lib/data/live": {
    getSummary: async (args) => {
      state.calls.push(args);
      return args.offsetDays ? state.previous : state.current;
    },
    listProfiles: async () => [],
  },
  "@/lib/data/scope": {
    resolveScope: async (input) => {
      const keyword = (input.keyword ?? "").trim();
      const q = (input.q ?? "").trim();
      const days = Math.max(0, Number(input.days) || 0);
      const params = new URLSearchParams();
      if (keyword) params.set("keyword", keyword);
      if (q) params.set("q", q);
      if (days) params.set("days", String(days));
      return {
        keyword,
        q,
        days,
        profile: null,
        profiles: [],
        keywords: [],
        params,
        query: params.size ? `?${params}` : "",
        label: keyword || "ทุกคีย์เวิร์ด",
        rangeLabel: days ? `${days} วัน` : "ทั้งหมด",
      };
    },
  },
  "@/lib/i18n-server": { getLang: async () => state.lang },
};

const { default: TermsPage } = load(path.join(WEB, "app/live/(shell)/terms/page.tsx"), mocks);

function summary(topTerms, total) {
  return {
    topTerms,
    items: [{ keyword: "coffee" }],
    total: total ?? topTerms.reduce((sum, [, count]) => sum + count, 0),
  };
}

async function renderTerms({ lang, days = "7", currentTerms, previousTerms, previousTotal }) {
  state.lang = lang;
  state.calls = [];
  state.current = summary(currentTerms);
  state.previous = previousTerms ? summary(previousTerms, previousTotal) : null;
  const element = await TermsPage({ searchParams: Promise.resolve({ days }) });
  const html = renderToStaticMarkup(element);
  const unescape = (value) => value.replaceAll("&amp;", "&").replaceAll("&quot;", '"');
  const links = [...html.matchAll(/<a\b[^>]*class="term-rank"[^>]*>/g)].map((match) => ({
    href: new URL(unescape(match[0].match(/href="([^"]*)"/)[1]), "http://trendrail.invalid"),
    label: unescape(match[0].match(/aria-label="([^"]*)"/)[1]),
  }));
  return links;
}

function assertDestinations(links, words, { days = "7" } = {}) {
  assert.deepEqual(links.map((link) => link.href.pathname), words.map(() => "/live/items"));
  assert.deepEqual(links.map((link) => link.href.searchParams.get("q")), words);
  for (const link of links) {
    if (days) {
      assert.equal(link.href.searchParams.get("days"), days);
      assert.ok(Number.isFinite(Date.parse(link.href.searchParams.get("savedSince"))));
    } else {
      assert.equal(link.href.searchParams.get("days"), null);
      assert.equal(link.href.searchParams.get("savedSince"), null);
    }
  }
}

test("English lead with positive delta carries comparison and Rising; non-lead only Rising", async () => {
  const links = await renderTerms({
    lang: "en",
    currentTerms: [["coffee", 20], ["tea", 12]],
    previousTerms: [["coffee", 10], ["tea", 4]],
  });
  assert.deepEqual(links.map((link) => link.label), [
    "View items containing coffee. 20 mentions. Previous period 10, +10. Rising",
    "View items containing tea. 12 mentions. Rising",
  ]);
  assertDestinations(links, ["coffee", "tea"]);
  assert.equal(state.calls.length, 2);
  assert.equal(state.calls[1].offsetDays, 7);
});

test("English new lead carries New but no previous-period comparison", async () => {
  const links = await renderTerms({
    lang: "en",
    currentTerms: [["coffee", 20], ["tea", 4]],
    previousTerms: [["tea", 4]],
  });
  assert.deepEqual(links.map((link) => link.label), [
    "View items containing coffee. 20 mentions. New",
    "View items containing tea. 4 mentions",
  ]);
  assertDestinations(links, ["coffee", "tea"]);
});

test("Thai lead with zero delta keeps the unsigned zero and no badge", async () => {
  const links = await renderTerms({
    lang: "th",
    currentTerms: [["กาแฟ", 10], ["ชาเย็น", 6]],
    previousTerms: [["กาแฟ", 10], ["ชาเย็น", 6]],
  });
  assert.deepEqual(links.map((link) => link.label), [
    "ดูรายการที่มีคำว่า กาแฟ. 10 ครั้ง. ช่วงก่อน 10, 0",
    "ดูรายการที่มีคำว่า ชาเย็น. 6 ครั้ง",
  ]);
  assertDestinations(links, ["กาแฟ", "ชาเย็น"]);
});

test("Thai lead with negative delta carries the signed change", async () => {
  const links = await renderTerms({
    lang: "th",
    currentTerms: [["กาแฟ", 8], ["ชาเย็น", 5]],
    previousTerms: [["กาแฟ", 10], ["ชาเย็น", 5]],
  });
  assert.deepEqual(links.map((link) => link.label), [
    "ดูรายการที่มีคำว่า กาแฟ. 8 ครั้ง. ช่วงก่อน 10, -2",
    "ดูรายการที่มีคำว่า ชาเย็น. 5 ครั้ง",
  ]);
  assertDestinations(links, ["กาแฟ", "ชาเย็น"]);
});

test("without a comparable window the names stay at destination, count only", async () => {
  const links = await renderTerms({
    lang: "en",
    days: "0",
    currentTerms: [["coffee", 20], ["tea", 12]],
    previousTerms: null,
  });
  assert.deepEqual(links.map((link) => link.label), [
    "View items containing coffee. 20 mentions",
    "View items containing tea. 12 mentions",
  ]);
  assertDestinations(links, ["coffee", "tea"], { days: null });
  assert.equal(state.calls.length, 1);
});
