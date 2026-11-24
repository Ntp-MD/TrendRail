const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const LIVE = path.join(ROOT, "legacy/live/index.html");
const PROTOTYPE = path.join(ROOT, "legacy/index.html");
const CSS = path.join(ROOT, "apps/web/public/assets/css/layout.css");

test("legacy live hides unsupported navigation entries", () => {
  const css = fs.readFileSync(CSS, "utf8");
  assert.match(css, /\.legacy \.nav a\.locked,[\s\S]*?\.legacy \.mobile-nav a\.locked\s*\{\s*display:\s*none;/);
});

test("legacy prototype groups secondary modules under More", () => {
  const source = fs.readFileSync(PROTOTYPE, "utf8");
  assert.match(source, /<details class="legacy-more">/);
  assert.match(source, /<summary>More modules<\/summary>/);
  assert.match(source, /data-page="crm"/);
  assert.match(source, /data-page="goals"/);
  assert.match(source, /<details class="mobile-legacy-more">/);
});

test("legacy More navigation keeps native disclosure styling", () => {
  const css = fs.readFileSync(CSS, "utf8");
  assert.match(css, /\.legacy-more > summary\s*\{/);
  assert.match(css, /\.legacy-more\[open\] > summary/);
  assert.match(css, /\.mobile-legacy-more > summary\s*\{/);
  assert.match(css, /\.mobile-legacy-more\[open\] > \.mobile-nav-panel/);
});
