// Analysis stays reachable in the mockup, but prod/live lock the menu row.
// Both navigation surfaces must keep the real /live/analysis destination.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const web = path.resolve(__dirname, "..", "..", "apps", "web");
const sidebar = fs.readFileSync(path.join(web, "components", "live", "sidebar.tsx"), "utf8");
const mobileNav = fs.readFileSync(path.join(web, "components", "live", "mobile-nav.tsx"), "utf8");
const i18n = fs.readFileSync(path.join(web, "lib", "i18n.ts"), "utf8");

const ROUTE = "/live/analysis";
const LABEL = "พื้นที่ทำงานวิเคราะห์";

for (const [name, source] of [
  ["sidebar", sidebar],
  ["mobile nav", mobileNav],
]) {
  test(`${name} exposes a real Analysis link in the Research group`, () => {
    assert.match(source, new RegExp(`href:\\s*"${ROUTE}"`));
    assert.match(source, new RegExp(`label:\\s*"${LABEL}"`));
    assert.match(source, /lockAnalysis && item\.href === "\/live\/analysis"/);
    assert.match(source, /<LockedAnalysisLink/);
    assert.match(source, /<NavLink|<Link/);
  });
}

test("the Analysis label has an English mapping", () => {
  assert.match(i18n, new RegExp(`${LABEL}:\\s*"Analysis workbench"`));
});

test("the Analysis route still renders the workbench", () => {
  const page = fs.readFileSync(
    path.join(web, "app", "live", "(shell)", "analysis", "page.tsx"),
    "utf8",
  );
  assert.match(page, /<Workbench/);
});
