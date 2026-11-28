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
  assert.match(layout, /\.card\s*\{[^}]*padding:\s*16px;[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*gap:\s*var\(--gap-card\);/);
  assert.match(component, /\.card\s*\{[^}]*box-shadow:\s*var\(--shadow-card\);/);
  assert.doesNotMatch(component, /\.card\s*\{[^}]*border:/);
  assert.match(layout, /\.card-head[\s\S]*?padding-block:\s*(10|12)px;/);
  assert.match(layout, /\.card-head[\s\S]*?margin:\s*0;/);
});

test("card content keeps one rhythm and no trailing child margin", () => {
  const layout = read("layout.css");
  const workspace = read("layout-workspace.css");
  const component = read("component.css");
  assert.match(component, /\.card\s*>\s*:last-child\s*\{\s*margin-bottom:\s*0;/);
  assert.doesNotMatch(layout, /#page-settings\s*>\s*\.card\s*\{\s*margin-bottom:/);
  assert.match(workspace, /\.plan-pillars-form\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*gap:\s*var\(--gap-card\);/);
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

test("analysis inputs have explicit accessible names", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/workbench.tsx"),
    "utf8",
  );
  assert.match(source, /aria-label=\{t\("เลือกไฟล์ CSV", "Choose a CSV file"\)\}/);
  assert.match(source, /aria-label=\{t\("เลือกไฟล์การวิเคราะห์", "Choose an analysis file"\)\}/);
  assert.match(source, /aria-label=\{t\("ช่องว่างของข้อมูล", "Coverage gaps"\)\}/);
});

test("analysis library uses compact records and source labels", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/workbench.tsx"),
    "utf8",
  );
  assert.match(source, /className="record analysis-pick"/);
  assert.match(source, /sourceLabel\(candidate\.channel\)/);
  assert.match(source, /type="search"/);
});

test("analysis uses a three-column daily workspace", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/workbench.tsx"),
    "utf8",
  );
  const css = read("layout-analysis.css");
  assert.match(source, /className="analysis-workspace"/);
  assert.match(source, /className="analysis-layout"/);
  assert.match(source, /className="analysis-library"/);
  assert.match(source, /className="analysis-canvas"/);
  assert.match(source, /className="analysis-output"/);
  assert.match(css, /\.analysis-layout\s*\{[^}]*grid-template-columns:/);
});

test("analysis canvas exposes Findings and Compare tabs", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/workbench.tsx"),
    "utf8",
  );
  assert.match(source, /role="tablist"/);
  assert.match(source, /role="tab"/);
  assert.match(source, /aria-selected=\{activeTab === "findings"\}/);
  assert.match(source, /aria-selected=\{activeTab === "compare"\}/);
  assert.match(source, /className=\{`compare-record/);
});

test("analysis keeps selected evidence visible and labels it for people", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/workbench.tsx"),
    "utf8",
  );
  assert.match(source, /className="selected-evidence-tray"/);
  assert.match(source, /candidateLimit/);
  assert.match(source, /evidenceLabel\(row\)/);
  assert.doesNotMatch(source, />\s*\{row\.snapshotId\}\s*</);
});

test("mockup analysis displays fixed data with editing and exports disabled", () => {
  const source = fs.readFileSync(path.join(ROOT, "apps/web/components/live/workbench.tsx"), "utf8");
  assert.match(source, /const editable = writable && !fixturePreview/);
  assert.match(source, /disabled=\{fixturePreview \|\| isBusy\}/);
});

test("mobile Analysis stages fit four equal columns", () => {
  const css = read("layout-analysis.css");
  assert.match(css, /@media\s*\(max-width:\s*520px\)[\s\S]*?\.analysis-stagebar\s*\{[^}]*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(css, /@media\s*\(max-width:\s*520px\)[\s\S]*?\.analysis-stagebar a\s*\{[^}]*flex-direction:\s*column;/);
});

test("Analysis workbench menu tracks current stage and keeps touch targets", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/components/live/workbench.tsx"),
    "utf8",
  );
  const css = read("layout-analysis.css");
  assert.match(source, /className="analysis-stagebar"/);
  assert.match(source, /aria-current=\{activeStage === stage\.id \? "location" : undefined\}/);
  assert.match(source, /new IntersectionObserver/);
  assert.match(css, /\.analysis-stagebar a\s*\{[^}]*min-height:\s*44px;/);
  assert.match(css, /\.analysis-stagebar a\[aria-current="location"\]/);
  assert.match(css, /#analysis-question,\s*#analysis-library,\s*#analysis-canvas,\s*#analysis-output\s*\{[^}]*scroll-margin-top:\s*112px;/);
});

test("analysis grid columns narrow in order from desktop to tablet to mobile", () => {
  const css = read("layout-analysis.css");
  const columns = [...css.matchAll(/\.analysis-layout\s*\{[^}]*?grid-template-columns:\s*([^;]+);/g)];
  assert.deepEqual(columns.map((match) => match[1].match(/minmax\(/g).length), [3, 2, 1]);
  assert.match(css, /@media\s*\(max-width:\s*820px\)\s*\{[\s\S]*?\.analysis-layout\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
});

test("ideas use compact records and two-line titles", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/ideas/page.tsx"),
    "utf8",
  );
  assert.match(source, /className="record idea-record"/);
  assert.match(source, /className="record-main"/);
  assert.match(source, /className="record-actions idea-actions"/);
});

test("terms and keywords share one panel", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/terms/page.tsx"),
    "utf8",
  );
  assert.equal((source.match(/<div className="card"/g) ?? []).length, 1);
  assert.match(source, /<T th="คีย์เวิร์ด" \/>/);
});

test("plan results do not nest full cards", () => {
  const source = fs.readFileSync(
    path.join(ROOT, "apps/web/app/live/(shell)/plan/page.tsx"),
    "utf8",
  );
  assert.doesNotMatch(source, /<div className="card" style=\{\{ marginTop: 10 \}\}>/);
  assert.match(source, /className="card-section plan-result"/);
  assert.match(source, /<details/);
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
