// Sources table responsive contract: real column widths on desktop and labelled cards below
// the table breakpoint. Guards the regression where the Connection column clipped and the
// mobile page required a horizontal scroll to reach Setup.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const PAGE = path.join(ROOT, "apps/web/app/live/(shell)/sources/page.tsx");
const CSS = path.join(ROOT, "apps/web/public/assets/css/layout-workspace.css");

test("every source cell carries the label used by the mobile card layout", () => {
  const source = fs.readFileSync(PAGE, "utf8");
  const labels = source.match(/data-label=\{tr\(lang,/g) ?? [];
  assert.equal(labels.length, 7, "seven labelled cells per operational source row");
});

test("the sources table sizes real content instead of equal columns", () => {
  const css = fs.readFileSync(CSS, "utf8");
  assert.match(css, /\.src-group th:nth-child\(3\) \{ width: 140px; \}/);
  assert.match(css, /\.src-group th:nth-child\(7\) \{ width: 176px; \}/);
  assert.match(css, /\.src-group \.src-note \{ font-size: var\(--fs-meta\); \}/);
});

test("below the table breakpoint sources render as labelled cards without page scroll", () => {
  const css = fs.readFileSync(CSS, "utf8");
  assert.match(css, /@media \(max-width: 1280px\)/);
  assert.match(css, /\.src-group tbody td::before \{/);
  assert.match(css, /content: attr\(data-label\)/);
  assert.match(css, /\.src-group tbody td:nth-child\(7\) \{\s*grid-column: 1 \/ -1;/);
});
