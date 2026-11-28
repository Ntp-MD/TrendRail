// Locked Analysis workbench menu: locked in prod/live, open in mockup, icon in badge slot.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function read(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

test("the shell locks Analysis outside the mockup", () => {
  const layout = read("app/live/(shell)/layout.tsx");
  const sidebar = read("components/live/sidebar.tsx");
  const mobile = read("components/live/mobile-nav.tsx");

  assert.match(layout, /<Sidebar[^>]*lockAnalysis=\{variant !== "mockup"\}/);
  assert.match(layout, /<MobileNav[^>]*lockAnalysis=\{variant !== "mockup"\}/);
  assert.match(sidebar, /lockAnalysis = false/);
  assert.match(mobile, /lockAnalysis = false/);
  assert.match(sidebar, /item\.href === "\/live\/analysis"[\s\S]*?<LockedAnalysisLink/);
  assert.match(mobile, /item\.href === "\/live\/analysis"[\s\S]*?<LockedAnalysisLink/);
});

test("the locked row is disabled and puts the lock icon in the count slot", () => {
  const component = read("components/live/locked-analysis-link.tsx");
  assert.match(component, /<button className="locked" type="button" disabled/);
  assert.match(component, /className="lock-ico"/);
  assert.doesNotMatch(component, /<Link/);

  const componentCss = read("public/assets/css/component.css");
  const layoutCss = read("public/assets/css/layout.css");
  assert.match(componentCss, /\.nav \.locked, \.mobile-nav \.locked \{[^}]*background: transparent/);
  assert.match(layoutCss, /\.nav \.locked \.lock-ico \{[^}]*margin-left: auto/);
  assert.match(componentCss, /\.mobile-nav \.locked \.lock-ico \{[^}]*margin-left: auto/);
});
