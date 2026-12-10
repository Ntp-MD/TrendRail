// Overview News & items empty-day message: the selected-day empty copy must
// describe the current view (day + active source filter), not claim that
// nothing was collected that day. Renders the real BentoNewsTableTile offline
// with synthetic rows (transpile/mock pattern from market_brief_ui.test.cjs);
// assertions cover copy and visible rows, not layout. Also renders the real
// BentoTopVideos with synthetic videos: its thumbnail duplicates the adjacent
// visible link title, so the thumbnail must be decorative while the single
// link keeps its destination, visible title, and publisher/metric metadata.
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

// overview-brief imports sourceLabel from "@/lib/data/live", which pulls in
// server-only data modules. Delegate to the real pure registry instead.
const { sourceLabel } = loadTsx(path.join(WEB, "lib/data/sources.ts"));

const mocks = {
  react: reactMock,
  "next/link": Object.assign(Link, { default: Link }),
  "@/components/live/charts": { BentoSignalSvg: () => null },
  "@/components/live/source-icon": { SourceIcon: () => null },
  "@/lib/data/live": { sourceLabel },
  // overview-brief imports this sibling relatively; BentoTopVideos does not
  // use it, so stub it rather than pulling in its client sheet/hooks stack.
  "./overview-related-media": { RelatedMediaBars: () => null },
  "@/lib/lead/contracts": {
    decodeHtmlText: (text) => text,
    isSafeQuickLinkUrl: (raw) => {
      try {
        const url = new URL(raw);
        return url.protocol === "http:" || url.protocol === "https:";
      } catch {
        return false;
      }
    },
  },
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

const { BentoTopVideos } = loadTsx(
  path.join(WEB, "components/live/overview-brief.tsx"),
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

// --- BentoTopVideos: decorative thumbnail, single naturally named link ---

const VIDEO_ITEMS = [
  {
    id: "synthetic-video-thai-title",
    title: "วิดีโอทดสอบยอดนิยมอันดับหนึ่ง",
    url: "https://www.youtube.com/watch?v=testVideo01",
    thumb: "https://i.ytimg.com/vi/testVideo01/mqdefault.jpg",
    source: "youtube",
    author: "Example Channel",
    keyword: "coffee",
    views: 1234567,
    score: 0,
    asset: null,
  },
  {
    id: "synthetic-video-english-title",
    title: "Second synthetic video title",
    url: "https://www.youtube.com/watch?v=testVideo02",
    thumb: "https://i.ytimg.com/vi/testVideo02/mqdefault.jpg",
    source: "youtube",
    author: "",
    keyword: "",
    views: 42000,
    score: 0,
    asset: null,
  },
];

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countOccurrences(text, needle) {
  return text.split(needle).length - 1;
}

function renderTopVideos({ lang, items = VIDEO_ITEMS }) {
  const html = renderToStaticMarkup(
    React.createElement(BentoTopVideos, { items, lang }),
  );
  return html
    .replaceAll("<!-- -->", "")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replaceAll("&#x27;", "'");
}

function assertTopVideoCard(html, video, lang) {
  // One link to the unchanged destination, named naturally by its contents
  // (no aria-label overriding the visible title/metadata).
  assert.equal(countOccurrences(html, `href="${video.url}"`), 1, `single link to ${video.url}`);
  const anchor = html.match(
    new RegExp(`<a\\b[^>]*href="${escapeRegExp(video.url)}"[^>]*>([\\s\\S]*?)</a>`),
  );
  assert.ok(anchor, `card link for ${video.url} renders`);
  const openingTag = anchor[0].slice(0, anchor[0].indexOf(">") + 1);
  assert.doesNotMatch(openingTag, /aria-label/);
  assert.match(openingTag, /target="_blank"/);
  assert.match(openingTag, /rel="noopener noreferrer"/);
  assert.match(openingTag, /class="bento-video-card"/);

  // The title is announced once: the visible span inside the link, never the
  // thumbnail alt. Stripping the tags from the link body leaves it once.
  const linkText = anchor[1].replace(/<[^>]*>/g, "");
  assert.equal(countOccurrences(linkText, video.title), 1);
  assert.equal(countOccurrences(html, video.title), 1);
  assert.ok(html.includes(`<span class="bento-video-title">${video.title}</span>`));

  // Decorative thumbnail: empty alt + aria-hidden, with image, sizing, and
  // lazy loading unchanged.
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
  const img = imgs.find((tag) => tag.includes(`src="${video.thumb}"`));
  assert.ok(img, `thumbnail ${video.thumb} renders`);
  assert.match(img, /\balt=""/);
  assert.match(img, /\baria-hidden="true"/);
  assert.ok(!img.includes(video.title), "thumbnail alt must not repeat the title");
  assert.match(img, /width="96"/);
  assert.match(img, /height="54"/);
  assert.match(img, /loading="lazy"/);
  assert.match(img, /class="bento-video-thumb"/);

  // Adjacent publisher attribution and reach metric stay visible.
  const publisher = video.author || sourceLabel(video.source);
  const sub = video.keyword ? `${publisher} / ${video.keyword}` : publisher;
  assert.ok(html.includes(`<span class="bento-video-sub">${sub}</span>`), `publisher metadata: ${sub}`);
  const reach = new Intl.NumberFormat(lang, {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(video.views);
  assert.ok(html.includes(`<span class="bento-video-reach">${reach}</span>`), `reach metric: ${reach}`);
}

test("top videos thumbnail is decorative and the link is named once in English", () => {
  const html = renderTopVideos({ lang: "en" });
  assert.match(html, /Top videos/);
  assert.match(html, /View all \(2\)/);
  assert.equal([...html.matchAll(/<img\b/g)].length, VIDEO_ITEMS.length);
  for (const video of VIDEO_ITEMS) assertTopVideoCard(html, video, "en");
});

test("top videos thumbnail is decorative and the link is named once in Thai", () => {
  const html = renderTopVideos({ lang: "th" });
  assert.match(html, /วิดีโอเด่น/);
  assert.match(html, /ดูทั้งหมด \(2\)/);
  assert.equal([...html.matchAll(/<img\b/g)].length, VIDEO_ITEMS.length);
  for (const video of VIDEO_ITEMS) assertTopVideoCard(html, video, "th");
});

test("top videos empty behavior is unchanged in Thai and English", () => {
  assert.equal(renderTopVideos({ lang: "en", items: [] }), "");
  assert.equal(renderTopVideos({ lang: "th", items: [] }), "");
  const noThumb = [{ ...VIDEO_ITEMS[0], url: "https://example.com/not-a-video", asset: null }];
  assert.equal(renderTopVideos({ lang: "en", items: noThumb }), "");
});
