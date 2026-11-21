// Desktop asset budget: the logo and Thai webfont must stay small enough that the
// first paint does not fetch ~0.5 MB of branding.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const ASSETS = path.join(ROOT, "apps/web/public/assets");

function pngSize(file) {
  const buffer = fs.readFileSync(file);
  assert.equal(buffer.subarray(1, 4).toString("ascii"), "PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), bytes: buffer.length };
}

test("logo art stays under the per-file budget and keeps its 3:1 ratio", () => {
  for (const name of ["trendrail-logo.png", "trendrail-logo-dark.png"]) {
    const file = path.join(ASSETS, name);
    const { width, height, bytes } = pngSize(file);
    assert.equal(width, 480, `${name} is served at 480px wide (2.4x its largest 200px slot)`);
    assert.equal(height, 160);
    assert.ok(bytes < 80 * 1024, `${name} is ${Math.round(bytes / 1024)}KB, budget is 80KB`);
  }
});

test("Thai webfaces prefer woff2 and keep the ttf fallback", () => {
  const css = fs.readFileSync(path.join(ASSETS, "css/variables.css"), "utf8");
  for (const weight of ["Regular", "Bold", "Heavy"]) {
    const ttf = `LINESeedSansTH-${weight}.ttf`;
    const woff2 = `LINESeedSansTH-${weight}.woff2`;
    assert.ok(fs.existsSync(path.join(ASSETS, "fonts", woff2)), `${woff2} exists`);
    const face = css.slice(css.indexOf(woff2) - 120, css.indexOf(woff2) + 120);
    assert.match(face, /format\("woff2"\)/, `${weight} declares woff2`);
    assert.match(face, /format\("truetype"\)/, `${weight} keeps the ttf fallback`);
    const woff2Bytes = fs.statSync(path.join(ASSETS, "fonts", woff2)).size;
    const ttfBytes = fs.statSync(path.join(ASSETS, "fonts", ttf)).size;
    assert.ok(woff2Bytes < ttfBytes * 0.6, `${weight} woff2 is much smaller than its ttf`);
  }
});
