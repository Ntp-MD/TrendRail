const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const css = fs.readFileSync(path.join(__dirname, "../../apps/web/public/assets/css/layout.css"), "utf8");

test("desktop navigation does not introduce a nested scrolling region", () => {
  for (const match of css.matchAll(/(?:^|\n)\s*[^{}\n]*\.sidebar(?:\s+\.nav)?\s*\{([^}]*)\}/g)) {
    assert.doesNotMatch(match[1], /overflow(?:-y)?:\s*(?:auto|scroll)\b/);
  }
  assert.match(css, /(?:^|\n)\.sidebar\s*\{[^}]*position:\s*sticky/);
});

test("short viewports expose the compact navigation", () => {
  assert.match(css, /@media [^{]*max-height: 719px[^{}]*\{\s*\.sidebar\s*\{\s*display:\s*none;\s*\}\s*\.mobile-nav\s*\{[^}]*display:\s*grid;/);
});
