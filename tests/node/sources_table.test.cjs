// Sources connector grid responsive contract: semantic table rows rendered as a responsive
// bento card grid with labelled fields on every viewport. Guards the regression where the
// Connection column clipped or mobile required horizontal scroll to reach Setup.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const PAGE = path.join(ROOT, "apps/web/app/live/(shell)/sources/page.tsx");
const CSS = path.join(ROOT, "apps/web/public/assets/css/layout-workspace.css");

test("every source cell carries the label used by the connector card layout", () => {
  const source = fs.readFileSync(PAGE, "utf8");
  const labels = source.match(/data-label=\{tr\(lang,/g) ?? [];
  assert.equal(labels.length, 7, "seven labelled cells per operational source row");
});

test("the sources directory renders a responsive card grid instead of clipped equal columns", () => {
  const css = fs.readFileSync(CSS, "utf8");
  assert.match(css, /\.src-group tbody \{ display: grid; grid-template-columns: repeat\(auto-fill, minmax\(\d+px, 1fr\)\);/);
  assert.match(css, /\.src-group \.src-dim, \.src-group \.src-note \{ white-space: normal; font-size: var\(--fs-meta\); \}/);
});

test("sources cards render labelled fields and full-width setup without horizontal scroll", () => {
  const css = fs.readFileSync(CSS, "utf8");
  assert.match(css, /\.src-group \.tbl-scroll table \{ display: block; width: 100%; min-width: 0;/);
  assert.match(css, /\.src-group tbody td::before \{ content: attr\(data-label\);/);
  assert.match(css, /\.src-group tbody td:nth-child\(6\), \.src-group tbody td:nth-child\(7\) \{ grid-column: 1 \/ -1; \}/);
});
