const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const CSS = path.join(ROOT, "apps/web/public/assets/css");

function read(name) {
  return fs.readFileSync(path.join(CSS, name), "utf8");
}

test("shared cards and pages use parent flex gap and flat panels", () => {
  const layout = read("layout.css");
  const component = read("component.css");
  assert.match(layout, /\.page\.active\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*gap:\s*var\(--gap-page\);/);
  assert.match(layout, /\.card\s*\{[^}]*padding:\s*(?:16px|var\(--space-4\));[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*gap:\s*var\(--gap-card\);/);
  assert.match(component, /\.card\s*\{[^}]*box-shadow:\s*var\(--shadow-card\);/);
  assert.doesNotMatch(component, /\.card\s*\{[^}]*border:/);
  assert.match(layout, /\.card-head[\s\S]*?padding-block:\s*(?:(?:10|12)px|var\(--space-2h\)|var\(--space-3\));/);
  assert.match(layout, /\.card-head[\s\S]*?margin:\s*0;/);
});

test("card content keeps one rhythm and no trailing child margin", () => {
  const layout = read("layout.css");
  const component = read("component.css");
  assert.match(component, /\.card\s*>\s*:last-child\s*\{\s*margin-bottom:\s*0;/);
  assert.doesNotMatch(layout, /#page-settings\s*>\s*\.card\s*\{\s*margin-bottom:/);
});

test("shared records and disclosures have compact responsive contracts", () => {
  const css = read("layout.css");
  assert.match(css, /\.record\s*\{/);
  assert.match(css, /\.record-main\s*\{/);
  assert.match(css, /\.record-meta\s*\{/);
  assert.match(css, /\.record-actions\s*\{/);
  assert.match(css, /\.compact-disclosure\s*\{/);
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.record\s*\{/);
});

test("dense table panels retain readable rows and contained scrolling", () => {
  const css = read("layout.css");
  assert.match(css, /\.table-panel\s*\{/);
  assert.match(css, /\.table-panel\s+\.tbl-scroll\s*\{/);
  assert.match(css, /\.table-panel\s+th\s*\{/);
  assert.match(css, /\.table-panel\s+td\s*\{/);
  assert.match(css, /font-variant-numeric:\s*tabular-nums/);
});

test("overview keeps primary metrics visible and moves long AI detail into disclosures", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/page.tsx"),
    "utf8",
  );
  assert.match(source, /className="overview-analysis"/);
  assert.match(source, /<details/);
  assert.match(source, /<summary/);
  assert.match(source, /ai\.conclusion\.issues/);
  assert.match(source, /swot\.strengths/);
});

test("get started checklist stays available as compact detail", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/get-started.tsx"),
    "utf8",
  );
  assert.match(source, /<details/);
  assert.match(source, /<summary/);
  assert.match(source, /<StepList/);
});

test("bulk menus use the shared table panel", () => {
  for (const route of ["items", "ads", "archive", "trash"]) {
    const source = fs.readFileSync(
      path.join(ROOT, `apps/web/app/live/(shell)/${route}/page.tsx`),
      "utf8",
    );
    assert.match(source, /className="card table-panel"/, route);
    assert.match(source, /<ItemRows/, route);
  }
});

test("terms and keywords share one panel", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/terms/page.tsx"),
    "utf8",
  );
  assert.equal((source.match(/<div className="card"/g) ?? []).length, 1);
  assert.match(source, /<T th="คีย์เวิร์ด" \/>/);
});

test("integration controls identify their source", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/integration-setup.tsx"),
    "utf8",
  );
  assert.match(source, /aria-label=\{`\$\{t\("เปิดใช้งาน"\)\} \$\{sourceId\}`\}/);
  assert.match(source, /disabled=\{simulate \|\| !canConfigure \|\| !operational \|\| busy\}/);
});

test("planned and retired sources cannot be toggled", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/sources/page.tsx"),
    "utf8",
  );
  assert.match(source, /operational=\{source\.wired\}/);
});

test("settings uses compact panel gaps and readable prose", () => {
  const css = fs.readFileSync(
    path.join(ROOT, "apps/web/public/assets/css/layout-workspace.css"),
    "utf8",
  );
  assert.match(css, /#page-settings\s*\{[^}]*display:\s*flex;[^}]*gap:\s*var\(--gap-page\);/);
  assert.match(css, /\.settings-prose/);
  assert.match(css, /max-width:\s*75ch/);
});

test("mobile language and disclosure controls keep 44px targets", () => {
  const layout = read("layout.css");
  const overview = read("layout-overview.css");
  assert.match(layout, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.lang-toggle\s*\{[^}]*min-width:\s*44px;/);
  assert.match(layout, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.compact-disclosure\s*>\s*summary\s*\{[^}]*min-height:\s*44px;/);
  assert.match(overview, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.overview-exports\s*>\s*\.btn\s*\{[^}]*min-height:\s*44px;/);
});

test("mobile item filters and detail disclosures keep 44px targets", () => {
  const css = fs.readFileSync(
    path.join(ROOT, "apps/web/public/assets/css/layout-items.css"),
    "utf8",
  );
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?#page-items\s+\.item-details\s+summary\s*\{[^}]*min-height:\s*44px;/);
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?#page-items\s+\.items-filters\s+\.quick-dates-chips\s+\.chip\s*\{[^}]*min-height:\s*44px;/);
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?#page-items\s+\.items-filters\s+\.filter-buttons\s+\.btn\s*\{[^}]*min-height:\s*44px;/);
});

test("mobile settings fields and theme switch focus remain accessible", () => {
  const layout = read("layout.css");
  const component = read("component.css");
  assert.match(layout, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.workspace-form\s+input,[\s\S]*?\.workspace-form\s+select,[\s\S]*?\.workspace-form\s+textarea\s*\{[^}]*min-height:\s*44px;/);
  assert.match(component, /\.switch:focus-visible\s*\{[^}]*box-shadow:\s*var\(--ring\);/);
});

test("settings exposes a sticky section navigator", () => {
  const page = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/settings/page.tsx"),
    "utf8",
  );
  const nav = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/settings-nav.tsx"),
    "utf8",
  );
  // Component styles live in the shared stylesheet so the nav is styled on first paint.
  const css = fs.readFileSync(
    path.join(ROOT, "apps/web/public/assets/css/component.css"),
    "utf8",
  );
  assert.match(page, /<SettingsNav/);
  assert.match(nav, /SETTINGS_SECTIONS/);
  assert.match(nav, /settingsSectionHref/);
  assert.match(nav, /aria-current/);
  assert.match(css, /\.settings-nav\s*\{[^}]*position:\s*sticky;/);
  assert.match(css, /\.settings-nav-link\s*\{[^}]*min-height:\s*44px;/);
});

test("privacy prose keeps a readable measure and avoids orphaned last words", () => {
  const css = fs.readFileSync(
    path.join(ROOT, "apps/web/public/assets/css/legal.css"),
    "utf8",
  );
  assert.match(css, /\.legal-card p,[\s\S]*?\.legal-card li\s*\{[^}]*max-width:\s*70ch;/);
  assert.match(css, /text-wrap:\s*pretty/);
  assert.doesNotMatch(css, /\.legal-note\s*\{[^}]*background:\s*var\(--panel-2\)/);
});

test("mobile cookie notice uses a compact two-row grid", () => {
  const css = fs.readFileSync(
    path.join(ROOT, "apps/web/public/assets/css/cookie.css"),
    "utf8",
  );
  assert.match(css, /@media\s*\(max-width:\s*600px\)[\s\S]*?\.cookie-notice\s*\{[^}]*display:\s*grid;/);
  assert.match(css, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto/);
  assert.match(css, /\.cookie-copy\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;[^}]*grid-row:\s*2;/);
  assert.match(css, /\.cookie-actions\s*\{[^}]*grid-row:\s*1;/);
});
