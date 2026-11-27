// Shared stylesheets must be mounted once in the root layout, never in route components.
// Regression: route-local <link> tags were unmounted on client navigation from /privacy back
// to /live, leaving a frame with browser-default body margin and no flex rules (CLS > 2).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const APP = path.resolve(__dirname, "..", "..", "apps", "web", "app");
const SHARED = [
  "variables.css",
  "base.css",
  "component.css",
  "layout.css",
  "cookie.css",
];

function tsxFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

const rootLayout = fs.readFileSync(path.join(APP, "layout.tsx"), "utf8");

test("root layout mounts every shared stylesheet", () => {
  for (const name of SHARED) {
    assert.match(
      rootLayout,
      new RegExp(`<link rel="stylesheet" href="/assets/css/${name}"\\s*/>`),
      `${name} must be in the root layout`,
    );
  }
});

test("no route component re-declares a shared stylesheet link", () => {
  for (const file of tsxFiles(APP)) {
    if (path.resolve(file) === path.resolve(APP, "layout.tsx")) continue;
    const source = fs.readFileSync(file, "utf8");
    for (const name of SHARED) {
      assert.doesNotMatch(
        source,
        new RegExp(`rel="stylesheet"[^>]*${name}\\.css`),
        `${path.relative(APP, file)} must not mount shared ${name}`,
      );
    }
  }
});

test("route-specific stylesheets stay with their route or route group", () => {
  const specific = {
    "privacy/page.tsx": ["legal.css"],
    "login/page.tsx": ["demo.css", "login.css"],
    "join/device/page.tsx": ["login.css"],
    "join/[token]/page.tsx": ["login.css"],
    "share/[token]/page.tsx": ["summary.css"],
    // The live shell mounts route-group styles so they are parsed before page content;
    // page-owned links restyled the page after first paint (measured CLS).
    "live/(shell)/layout.tsx": [
      "user-menu.css",
      "layout-items.css",
      "layout-analysis.css",
      "layout-overview.css",
      "layout-workspace.css",
    ],
  };
  for (const [relative, names] of Object.entries(specific)) {
    const source = fs.readFileSync(path.join(APP, relative), "utf8");
    for (const name of names) {
      assert.match(source, new RegExp(name.replace(".", "\\.")), `${relative} should keep ${name}`);
    }
  }
});
