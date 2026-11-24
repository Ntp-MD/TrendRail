// The sticky sidebar owns an internal scroll container. Live counts, queue badges and
// async data can change its content while the page is scrolling; opt that scroller out of
// scroll anchoring and reserve its gutter so the nav icons do not jump vertically.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const CSS = path.resolve(__dirname, "..", "..", "apps", "web", "public", "assets", "css", "layout.css");
const css = fs.readFileSync(CSS, "utf8");

function rule(selector) {
  const match = css.match(new RegExp(`${selector}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `${selector} rule is missing`);
  return match[1];
}

test("sidebar opts out of scroll anchoring for its internal scroller", () => {
  assert.match(rule("\\.sidebar"), /overflow-anchor:\s*none;/);
});

test("sidebar reserves its scrollbar gutter", () => {
  assert.match(rule("\\.sidebar"), /scrollbar-gutter:\s*stable;/);
});
