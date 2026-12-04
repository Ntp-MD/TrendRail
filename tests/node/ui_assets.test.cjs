// Asset budget and brand mark contract: BrandLogo stays pure typographic text using
// theme CSS tokens (no img/svg requests), and Kanit webfaces stay woff2 with no TTF.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const ASSETS = path.join(WEB, "public/assets");

test("BrandLogo renders typographic TrendRail text themed by CSS tokens with no img or svg", () => {
  const brand = fs.readFileSync(path.join(WEB, "components/brand-logo.tsx"), "utf8");
  const componentCss = fs.readFileSync(path.join(ASSETS, "css/component.css"), "utf8");
  const loginCss = fs.readFileSync(path.join(ASSETS, "css/login.css"), "utf8");

  assert.doesNotMatch(brand, /<(img|svg)\b/i, "BrandLogo must not render image or SVG tags");
  assert.match(brand, /className="brand-wordmark"/);
  assert.match(brand, /Trend[\s\S]*Rail/);

  assert.match(componentCss, /\.brand-wordmark\s*\{[^}]*color:\s*var\(--text\);/);
  assert.match(componentCss, /\.brand-wordmark-accent\s*\{[^}]*color:\s*var\(--brand\);/);
  assert.match(loginCss, /\.login-wordmark\s+\.brand-wordmark\s*\{[^}]*color:\s*var\(--brand-panel-ink\);/);
  assert.match(loginCss, /\.login-wordmark\s+\.brand-wordmark-accent\s*\{[^}]*color:\s*var\(--brand-bright\);/);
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
