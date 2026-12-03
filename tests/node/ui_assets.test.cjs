// Desktop asset budget: the logo must stay small enough that first paint does not
// fetch ~0.5 MB of branding, and the Kanit webfaces stay in woff2 with no TTF fallback.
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

test("Kanit webfaces ship as woff2 per weight and script, with no TTF fallback", () => {
  const css = fs.readFileSync(path.join(ASSETS, "css/variables.css"), "utf8");
  for (const weight of ["400", "500", "600", "700"]) {
    for (const script of ["latin", "thai"]) {
      const file = `kanit-${script}-${weight}.woff2`;
      const full = path.join(ASSETS, "fonts", file);
      assert.ok(fs.existsSync(full), `${file} exists`);
      const face = css.slice(css.indexOf(file) - 160, css.indexOf(file) + 200);
      assert.match(face, /font-family:\s*"Kanit"/, `${file} declares Kanit`);
      assert.match(face, new RegExp(`font-weight:\\s*${weight}`), `${file} declares weight ${weight}`);
      assert.match(face, /format\("woff2"\)/, `${file} declares woff2`);
      assert.doesNotMatch(face, /format\("truetype"\)/, `${file} keeps no TTF fallback`);
      const bytes = fs.statSync(full).size;
      assert.ok(bytes < 40 * 1024, `${file} is ${Math.round(bytes / 1024)}KB, budget is 40KB`);
    }
  }
});
