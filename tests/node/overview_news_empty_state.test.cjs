// Overview News & items empty-day message: the selected-day empty copy must
// describe the current view (day + active source filter), not claim that
// nothing was collected that day. Renders the real BentoNewsTableTile offline
// with synthetic rows (transpile/mock pattern from market_brief_ui.test.cjs);
// assertions cover copy and visible rows, not layout.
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

// BentoNewsTableTile keeps its source tab in useState("all"). Delegate to the
// real hook (preserving hook order) but return the preset tab, so a static
// render can exercise a specific-source selection without a DOM click.
const sourceTabState = { value: "all" };
const reactMock = {
  ...React,
  useState(initial) {
    const [value, setter] = React.useState(initial);
    return [initial === "all" ? sourceTabState.value : value, setter];
  },
};

function Link({ href, children, ...rest }) {
  return React.createElement("a", { href, ...rest }, children);
}

const mocks = {
  react: reactMock,
  "next/link": Object.assign(Link, { default: Link }),
  "@/components/live/charts": { BentoSignalSvg: () => null },
  "@/components/live/source-icon": { SourceIcon: () => null },
  "@/lib/lead/contracts": { decodeHtmlText: (text) => text },
  "@/components/ui/badge": {
    Badge: ({ children, variant, ...rest }) => React.createElement("span", rest, children),
  },
  "@/components/ui/button": {
    Button: ({ children, variant, size, render, ...rest }) =>
      React.createElement("button", { type: rest.type ?? "button", ...rest }, children),
  },
  "@/components/ui/dropdown-menu": {
    DropdownMenu: ({ children }) => React.createElement(React.Fragment, null, children),
    DropdownMenuTrigger: ({ children, render }) =>
      render ? React.cloneElement(render, null, children) : React.createElement(React.Fragment, null, children),
    DropdownMenuContent: () => null,
    DropdownMenuItem: () => null,
  },
  "@/components/ui/table": {
    Table: ({ children, ...rest }) => React.createElement("table", rest, children),
    TableBody: ({ children, ...rest }) => React.createElement("tbody", rest, children),
    TableCell: ({ children, ...rest }) => React.createElement("td", rest, children),
    TableRow: ({ children, ...rest }) => React.createElement("tr", rest, children),
  },
  "@/components/ui/tabs": {
    Tabs: ({ children }) => React.createElement("div", null, children),
    TabsList: ({ children, ...rest }) => React.createElement("div", rest, children),
    TabsTrigger: ({ children, value, ...rest }) =>
      React.createElement("button", { type: "button", "data-value": value }, children),
  },
};

const { BentoNewsTableTile } = loadTsx(
  path.join(WEB, "components/live/overview-workbench.tsx"),
  mocks,
);

const SELECTED_DAY = "2026-12-07";
// Another source (YouTube) is present on the selected day; Google News rows
// exist only on a different day, so the Google News view of the selected day
// is empty even though items were collected that day.
const rows = [
  {
    id: "youtube-selected-day",
    title: "YouTube item on selected day",
    url: "https://example.com/youtube-item",
    source: "youtube",
    dateIso: "2026-12-07T00:00:00Z",
    dayKey: SELECTED_DAY,
    category: "market",
    reach: 1200,
  },
  {
    id: "gnews-other-day",
    title: "Google News item on other day",
    url: "https://example.com/gnews-item",
    source: "gnews",
    dateIso: "2026-12-06T00:00:00Z",
    dayKey: "2026-12-06",
    category: "market",
    reach: 900,
  },
];

function renderTile({ tileRows = rows, selectedDay, lang, sourceTab = "all" }) {
  sourceTabState.value = sourceTab;
  try {
    const html = renderToStaticMarkup(
      React.createElement(BentoNewsTableTile, {
        rows: tileRows,
        totalItems: tileRows.length,
        itemsHref: "/live/items",
        selectedDay,
        onClearDay: () => {},
        onAskRaily: () => {},
        lang,
      }),
    );
    return html.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#x27;", "'");
  } finally {
    sourceTabState.value = "all";
  }
}

test("source/day mismatch in English names the active source filter and the day", () => {
  const html = renderTile({ selectedDay: SELECTED_DAY, lang: "en", sourceTab: "gnews" });
  assert.match(html, /No items from Google News match this view for 2026-12-07\./);
  assert.doesNotMatch(html, /No items collected on/);
  // The YouTube row collected that day is filtered out of this view.
  assert.doesNotMatch(html, /YouTube item on selected day/);
  assert.doesNotMatch(html, /Google News item on other day/);
});

test("source/day mismatch in Thai names the active source filter and the day", () => {
  const html = renderTile({ selectedDay: SELECTED_DAY, lang: "th", sourceTab: "gnews" });
  assert.match(html, /ไม่มีรายการจาก Google News ที่ตรงกับมุมมองนี้สำหรับวันที่ 2026-12-07/);
  assert.doesNotMatch(html, /ไม่มีรายการที่เก็บในวันที่/);
  assert.doesNotMatch(html, /YouTube item on selected day/);
  assert.doesNotMatch(html, /Google News item on other day/);
});

test("empty day under All sources describes this view for that day in Thai and English", () => {
  const en = renderTile({ selectedDay: "2026-12-08", lang: "en", sourceTab: "all" });
  assert.match(en, /No items match this view for 2026-12-08\./);
  assert.doesNotMatch(en, /No items collected on/);
  assert.doesNotMatch(en, /YouTube item on selected day/);

  const th = renderTile({ selectedDay: "2026-12-08", lang: "th", sourceTab: "all" });
  assert.match(th, /ไม่มีรายการที่ตรงกับมุมมองนี้สำหรับวันที่ 2026-12-08/);
  assert.doesNotMatch(th, /ไม่มีรายการที่เก็บในวันที่/);
  assert.doesNotMatch(th, /YouTube item on selected day/);
});

test("nonempty control shows the matching row and its destination link, with no empty message", () => {
  const html = renderTile({ selectedDay: SELECTED_DAY, lang: "en", sourceTab: "all" });
  assert.match(html, /YouTube item on selected day/);
  assert.match(html, /href="https:\/\/example\.com\/youtube-item"/);
  assert.match(html, /href="\/live\/items"/);
  assert.doesNotMatch(html, /No items match this view/);
});

test("no-day empty copy is unchanged in Thai and English", () => {
  const en = renderTile({ tileRows: [], selectedDay: null, lang: "en" });
  assert.match(en, /No news or items in this selection yet\./);

  const th = renderTile({ tileRows: [], selectedDay: null, lang: "th" });
  assert.match(th, /ยังไม่มีข่าวหรือรายการในขอบเขตนี้/);
});
