// Overview renovation contract: customer-first sections, shadcn primitives,
// copy hygiene, LeadStudio order, and Kyoto Indigo layout anchors.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

const PAGE = "app/live/(shell)/page.tsx";
const BRIEF = "components/live/overview-brief.tsx";
const CONTROLS = "components/live/overview-controls.tsx";
const WORKBENCH = "components/live/overview-workbench.tsx";
const LEAD_STUDIO = "components/live/lead-studio.tsx";
const SCOPED_CSS = path.join(WEB, "public/assets/css/scoped.css");

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function cssBlock(css, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  return match ? match[1] : "";
}

test("overview page mounts the renovated customer-first sections", () => {
  const page = readWeb(PAGE);

  for (const component of [
    "OverviewBrief",
    "OverviewControls",
    "OverviewMetricStrip",
    "OverviewPulseTabs",
    "OverviewDeepDiveTabs",
  ]) {
    assert.match(
      page,
      new RegExp(`<${component}\\b`),
      `page.tsx must mount <${component}>`,
    );
  }

  const order = [
    "<OverviewBrief",
    "<LeadStudio",
    "<OverviewMetricStrip",
    "<OverviewPulseTabs",
    "<OverviewDeepDiveTabs",
  ].map((marker) => page.indexOf(marker));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "OverviewBrief, LeadStudio, metrics, pulse, and deep dive must render in customer-first order",
  );
  assert.doesNotMatch(
    page,
    /overview-evidence-drawer/,
    "page.tsx must not use the retired overview evidence drawer",
  );
});

test("overview controls and workbench use shadcn sheet and tabs primitives", () => {
  const controls = readWeb(CONTROLS);
  const workbench = readWeb(WORKBENCH);

  assert.match(controls, /from\s+["']@\/components\/ui\/sheet["']/);
  assert.match(controls, /\bSheetTrigger\b/);
  assert.match(controls, /\bSheetContent\b/);

  assert.match(workbench, /from\s+["']@\/components\/ui\/tabs["']/);
  assert.match(workbench, /\bTabsList\b/);
  assert.match(workbench, /\bTabsTrigger\b/);
  assert.match(workbench, /\bTabsContent\b/);
});

test("overview copy has zero em dashes and zero glued text arrows", () => {
  for (const rel of [PAGE, BRIEF, CONTROLS, WORKBENCH]) {
    const source = readWeb(rel);
    assert.doesNotMatch(source, /\u2014/, `${rel} contains an em dash`);
    assert.doesNotMatch(source, /\u2192/, `${rel} contains a glued text arrow`);
  }
});

test("lead studio keeps the decision desk before the intel band", () => {
  const source = readWeb(LEAD_STUDIO);
  const decisionDesk = source.indexOf("lead-decision-desk");
  const intelBand = source.indexOf("lead-intel-band");

  assert.ok(decisionDesk >= 0, "lead-studio.tsx must use .lead-decision-desk");
  assert.ok(intelBand >= 0, "lead-studio.tsx must use .lead-intel-band");
  assert.ok(
    decisionDesk < intelBand,
    ".lead-decision-desk must render before .lead-intel-band",
  );
  assert.match(source, /lead-scan-details/);
  assert.match(source, /lead-status-footer/);
});

test("scoped css defines the renovated overview and lead layout anchors", () => {
  const css = fs.readFileSync(SCOPED_CSS, "utf8");
  assert.match(css, /@layer\s+scoped\b/);

  for (const selector of [
    ".lead-decision-desk",
    ".lead-intel-band",
    ".overview-header",
    ".overview-tabs-list",
  ]) {
    assert.notEqual(
      cssBlock(css, selector),
      "",
      `scoped.css must define ${selector}`,
    );
  }

  assert.match(
    cssBlock(css, ".lead-decision-desk"),
    /grid-template-columns:\s*minmax\(0,\s*1\.4fr\)\s+minmax\(0,\s*1fr\)/,
  );
  assert.match(
    cssBlock(css, ".lead-intel-band"),
    /grid-template-columns:\s*minmax\(0,\s*1\.35fr\)\s+minmax\(0,\s*1fr\)/,
  );
  assert.match(
    cssBlock(css, ".overview-sheet-content"),
    /width:\s*min\(100%,\s*440px\);/,
  );
  assert.match(cssBlock(css, ".overview-sheet-content"), /max-width:\s*100%;/);
  assert.match(
    cssBlock(css, ".overview-tabs-list"),
    /overscroll-behavior-inline:\s*contain;/,
  );
  assert.match(
    cssBlock(css, ".overview-workbench-section .overview-desk"),
    /grid-template-columns:\s*minmax\(0,\s*1\.55fr\)\s+minmax\(0,\s*1fr\)/,
  );
  assert.match(
    cssBlock(css, ".overview-workbench-section .overview-highlights"),
    /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/,
  );
  assert.match(
    css,
    /\.brief-metrics dd:not\(\.brief-metric-link\):not\(\.brief-metric-note\)/,
  );
  assert.match(cssBlock(css, ".brief-metric-note"), /font-size:\s*var\(--fs-xs\)/);

  assert.doesNotMatch(css, /!important/);
  assert.doesNotMatch(css, /100vw/);
  assert.doesNotMatch(css, /transition:\s*all\b/);
});
