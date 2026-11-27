// All Items freshness: published-desc default, shared seen timestamp, NEW badges, and the
// Archive delete form regression. Sources are transpiled in-process; no browser or network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const { loadTsModule } = require("./load-ts.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const FRESHNESS = path.join(WEB, "components/live/items-freshness.tsx");
const NEW_SINCE = path.join(WEB, "components/live/new-since.tsx");
const ITEMS_PAGE = path.join(WEB, "app/live/(shell)/items/page.tsx");
const OVERVIEW_PAGE = path.join(WEB, "app/live/(shell)/page.tsx");
const ARCHIVE_PAGE = path.join(WEB, "app/live/(shell)/archive/page.tsx");
const CONFIRM_FORM = path.join(WEB, "components/live/confirm-form.tsx");
const COMPONENT_CSS = path.join(WEB, "public/assets/css/component.css");

/** Transpile a TSX module with alias imports resolved; client hooks come from the mocks. */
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
      return loadTsx(fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const freshness = loadTsx(FRESHNESS, {
  "@/components/i18n/language-provider": {
    useLang: () => "en",
    useT: () => (thai) => thai,
  },
});
const i18n = loadTsModule(path.join(WEB, "lib/i18n.ts"));

test("seen key is the Overview localStorage key for the shared scope", () => {
  assert.equal(freshness.SEEN_PREFIX, "trendrail-seen:");
  // scopeKey = <profile|all>|<keyword>|<days>
  assert.equal(freshness.seenStorageKey("all||0"), "trendrail-seen:all||0");
  assert.equal(freshness.seenStorageKey("7|AI agent|30"), "trendrail-seen:7|AI agent|30");
});

test("stored timestamps parse only to a positive number", () => {
  assert.equal(freshness.parseSeenAt(null), null);
  assert.equal(freshness.parseSeenAt(""), null);
  assert.equal(freshness.parseSeenAt("0"), null);
  assert.equal(freshness.parseSeenAt("garbage"), null);
  assert.equal(freshness.parseSeenAt("NaN"), null);
  assert.equal(freshness.parseSeenAt("1700000000000"), 1700000000000);
});

test("first visit treats every visible row as new", () => {
  assert.equal(freshness.isNewSince("2026-11-18T00:00:00Z", null), true);
  assert.equal(freshness.isNewSince(undefined, null), true);
});

test("rows survive the seen timestamp; older and unparseable rows do not", () => {
  const seenAt = Date.parse("2026-11-18T00:00:00Z");
  assert.equal(freshness.isNewSince("2026-11-18T00:00:01Z", seenAt), true);
  assert.equal(freshness.isNewSince("2026-11-18T00:00:00Z", seenAt), false);
  assert.equal(freshness.isNewSince("2026-11-17T23:59:59Z", seenAt), false);
  assert.equal(freshness.isNewSince("", seenAt), false);
  assert.equal(freshness.isNewSince(null, seenAt), false);
});

test("count line counts only the visible rows that are new", () => {
  const seenAt = Date.parse("2026-11-18T00:00:00Z");
  const rows = [
    { created_at: "2026-11-19T00:00:00Z" },
    { created_at: "2026-11-18T00:00:00Z" },
    { created_at: "2026-11-18T12:00:00Z" },
    { created_at: null },
  ];
  assert.equal(freshness.countNewSince(rows, seenAt), 2);
  assert.equal(freshness.countNewSince(rows, null), 4);
  assert.equal(freshness.countNewSince([], seenAt), 0);
});

test("mark-as-read stores the timestamp and broadcasts to row badges", () => {
  const source = fs.readFileSync(FRESHNESS, "utf8");
  assert.match(source, /localStorage\.setItem\(key, String\(now\)\)/);
  assert.match(source, /window\.dispatchEvent\(new Event\(SEEN_EVENT\)\)/);
  assert.match(source, /window\.addEventListener\(SEEN_EVENT, sync\)/);
  assert.match(source, /window\.removeEventListener\(SEEN_EVENT, sync\)/);
  // Badges read the same key, so Overview and All Items share one seen state.
  assert.match(source, /const key = seenStorageKey\(scopeKey\)/);
});

test("Overview and All Items build the same scope fingerprint", () => {
  const items = fs.readFileSync(ITEMS_PAGE, "utf8");
  const overview = fs.readFileSync(OVERVIEW_PAGE, "utf8");
  assert.match(items, /\$\{scope\.profile\?\.id \?\? "all"\}\|\$\{keyword\}\|\$\{days\}/);
  assert.match(overview, /\$\{scope\.profile\?\.id \?\? "all"\}\|\$\{q\}\|\$\{days\}/);
  // Overview sources its key from the shared helper, not a second literal prefix.
  const newSince = fs.readFileSync(NEW_SINCE, "utf8");
  assert.match(newSince, /import \{ parseSeenAt, SEEN_EVENT, seenStorageKey \}/);
  assert.match(newSince, /const key = seenStorageKey\(scopeKey\)/);
  assert.doesNotMatch(newSince, /const prefix = "trendrail-seen:"/);
});

test("All Items defaults to published desc and omits the default from links and exports", () => {
  const page = fs.readFileSync(ITEMS_PAGE, "utf8");
  assert.match(page, /SORTS\.find\(\(s\) => s\.key === sp\.sort\)\?\.key \?\? "published"/);
  // Both the in-page links and the export params omit the default sort.
  assert.equal((page.match(/key === "sort" && value === "published"/g) ?? []).length, 2);
  assert.equal((page.match(/key === "sort" && value === "score"/g) ?? []).length, 0);
  // Score stays selectable through the existing SORTS list.
  assert.match(page, /\{ key: "score", label: "Reach" \}/);
  assert.match(page, /\{ key: "published", label: "วันที่" \}/);
});

test("All Items wires the count line and passes a badge renderer into ItemRows", () => {
  const page = fs.readFileSync(ITEMS_PAGE, "utf8");
  assert.match(page, /<ItemsFreshness[\s\S]{0,160}scopeKey=\{freshnessScopeKey\}/);
  assert.match(page, /rows=\{data\.items\.map\(\(item\) => \(\{ created_at: item\.created_at \}\)\)\}/);
  assert.match(
    page,
    /badge=\{\(item\) => \(\s*<FreshBadge scopeKey=\{freshnessScopeKey\} createdAt=\{item\.created_at\} \/>\s*\)\}/,
  );
  const rows = fs.readFileSync(path.join(WEB, "components/live/item-rows.tsx"), "utf8");
  assert.match(rows, /badge\?: \(item: Item\) => ReactNode/);
  assert.match(rows, /className="row-title-line"[\s\S]{0,120}\{badge\?\.\(item\)\}/);
});

test("new count copy has a Thai source and an English mapping", () => {
  const source = "{count} รายการใหม่ในช่วงที่แสดง";
  assert.match(source, /\p{Script=Thai}/u);
  assert.ok(Object.hasOwn(i18n.EN, source), "EN mapping must exist for the count line");
  assert.equal(i18n.tr("en", source), "{count} new items in this view");
  assert.equal(i18n.trTemplate("en", source, { count: "3" }), "3 new items in this view");
  assert.equal(i18n.tr("th", source), source);
  // The read button reuses Overview's existing copy, so no second label was added.
  assert.equal(i18n.tr("en", "อัปเดตว่าอ่านแล้ว"), "Mark as read");
  const component = fs.readFileSync(FRESHNESS, "utf8");
  assert.match(component, /t\("อัปเดตว่าอ่านแล้ว"\)/);
  assert.match(component, /"\{count\} รายการใหม่ในช่วงที่แสดง"/);
});

test("pill-new is styled from existing tokens in the shared component stylesheet", () => {
  const css = fs.readFileSync(COMPONENT_CSS, "utf8");
  // brand-ink keeps the NEW label above 4.5:1 on brand-soft; brand-dark was 4.25:1.
  assert.match(css, /\.pill-new\s*\{[\s\S]{0,200}var\(--brand-soft\)[\s\S]{0,200}var\(--brand-ink\)/);
  assert.match(css, /\[data-theme="dark"\] \.pill-new\s*\{[\s\S]{0,160}var\(--row-green\)/);
});

test("Archive Delete submits through its own form, not a bare confirmation button", () => {
  const archive = fs.readFileSync(ARCHIVE_PAGE, "utf8");
  assert.match(archive, /import \{ ConfirmForm \} from "@\/components\/live\/confirm-form"/);
  assert.doesNotMatch(archive, /ConfirmButton/, "the archive delete must not rely on formAction");
  const deleteForm = archive.slice(archive.indexOf("<ConfirmForm"), archive.indexOf("</ConfirmForm>"));
  assert.match(deleteForm, /action=\{deleteItem\.bind\(null, item\.id!\)\}/);
  assert.match(deleteForm, /<button className="mini-btn danger" type="submit">/);
  // Restore keeps its own separate form.
  assert.match(archive, /<form action=\{preview \? undefined : restoreItem\.bind\(null, item\.id!\)\}>/);
});

test("confirmation gates the submit and cancellation never submits", () => {
  const source = fs.readFileSync(CONFIRM_FORM, "utf8").replace(/\r\n/g, "\n");
  // First submit is intercepted; only the dialog's confirm action submits the real form.
  assert.match(source, /if \(confirmedRef\.current\) \{[\s\S]{0,120}event\.preventDefault\(\);/);
  assert.match(source, /formRef\.current\?\.requestSubmit\(\)/);
  assert.match(
    source,
    /<button[\s\S]{0,160}className="btn btn-ghost"[\s\S]{0,160}onClick=\{close\}[\s\S]{0,160}disabled=\{pending\}/,
  );
});
