// Get Started checklist rules: progress derivation and visibility. Pure module only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const core = load("apps/web/lib/get-started-core.ts");

test("three steps, in a fixed order", () => {
  assert.deepEqual([...core.START_STEPS], ["items", "profile", "conclusion"]);
  assert.equal(core.START_STEPS.length, 3);
});

test("nothing done when there are no items and no AI outputs", () => {
  const progress = core.progressFrom(false, []);
  assert.equal(progress.completed, 0);
  assert.equal(progress.total, 3);
  assert.equal(core.showsChecklist(progress), true);
});

test("each AI kind marks exactly its own step", () => {
  for (const kind of ["profile", "conclusion"]) {
    const progress = core.progressFrom(false, [kind]);
    assert.equal(progress.done[kind], true, `${kind} should be done`);
    assert.equal(progress.completed, 1);
  }
});

test("items step comes from collected rows, not an AI kind", () => {
  const progress = core.progressFrom(true, []);
  assert.equal(progress.done.items, true);
  assert.equal(progress.done.profile, false);
});

test("all steps done hides the checklist", () => {
  const progress = core.progressFrom(true, ["profile", "conclusion"]);
  assert.equal(progress.completed, 3);
  assert.equal(core.showsChecklist(progress), false);
});

test("duplicate kinds do not double count", () => {
  const progress = core.progressFrom(false, ["profile", "profile", "profile"]);
  assert.equal(progress.completed, 1);
});

test("unknown kinds are ignored", () => {
  const progress = core.progressFrom(false, ["usage", "swot", "bogus", "content", "plan"]);
  assert.equal(progress.completed, 0);
});

test("every step has a destination inside /live", () => {
  for (const key of core.START_STEPS) {
    assert.match(core.START_HREFS[key], /^\/live/);
  }
});

test("every step has its own action label", () => {
  const labels = core.START_STEPS.map((key) => core.START_ACTIONS[key]);
  assert.equal(new Set(labels).size, labels.length, "action labels must be distinct");
  for (const label of labels) assert.ok(label.length > 0);
});

test("AI kinds list matches the two non-item steps", () => {
  assert.deepEqual([...core.AI_OUTPUT_KINDS], ["profile", "conclusion"]);
});

test("dialog button forwards progress into its step list", () => {
  const src = require("node:fs").readFileSync(
    require("node:path").resolve(__dirname, "..", "..", "apps/web/components/live/get-started.tsx"),
    "utf8",
  );
  // Scope to the dialog function: the Overview card already passes progress, so an
  // unscoped match would pass before the fix. Allow the onNavigate prop added in Task 2.
  const dialog = src.slice(src.indexOf("export function GetStartedButton"));
  assert.match(dialog, /GetStartedButton\(\{\s*progress\s*\}/);
  assert.match(dialog, /<StepList\s+progress=\{progress\}[\s\S]{0,160}\/>/);
});

test("layout resolves computed progress before paint and passes it to the dialog button", () => {
  const src = require("node:fs").readFileSync(
    require("node:path").resolve(__dirname, "..", "..", "apps/web/app/live/(shell)/layout.tsx"),
    "utf8",
  );
  // The shell awaits the optional reads so the topbar keeps its final height on first paint;
  // a separate streamed boundary for the checklist caused a mobile layout shift.
  assert.match(src, /countsPromise = readCountsResult\(\)/);
  assert.match(
    src,
    /getStartProgress\(result\.status === "ok" && result\.value\.items > 0\)/,
  );
  assert.match(src, /<GetStartedButton progress=\{startProgress\} \/>/);
  assert.match(
    src,
    /<Sidebar\s+counts=\{counts\}\s+writable=\{showManagementLinks\}\s+canViewQueue=\{canViewQueue\}\s+\/>/,
  );
  assert.match(src, /const canViewQueue/);
  assert.match(src, /writable && canViewQueue/);
  assert.doesNotMatch(src, /ShellGetStarted/);
});

test("items step deep-links into the Overview Collect sheet, other steps untouched", () => {
  assert.equal(core.START_HREFS.items, "/live?collect=1");
  assert.equal(core.START_HREFS.profile, "/live/settings?section=business");
  assert.equal(core.START_HREFS.conclusion, "/live");
  const url = new URL(core.START_HREFS.items, "https://example.test");
  assert.equal(url.pathname, "/live");
  assert.equal(url.searchParams.get("collect"), "1");
});

test("OverviewControls consumes collect=1 by opening the gated Collect sheet", () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "apps/web/components/live/overview-controls.tsx"),
    "utf8",
  );
  // The intent comes from useSearchParams and is acted on only for collect=1.
  assert.match(src, /useSearchParams\(\)\.get\("collect"\)/);
  assert.match(src, /if \(collectIntent !== "1"\) return;/);
  // Opening stays behind canCollect, and the manual trigger/sheet remain gated too,
  // so read-only viewers neither get the sheet opened nor see collection exposed.
  assert.match(src, /if \(canCollect\) setCollectOpen\(true\);/);
  assert.match(
    src,
    /\{canCollect \? \(\s*<Sheet open=\{collectOpen\} onOpenChange=\{setCollectOpen\}>/,
  );
  // The effect keys on the intent value, never on collectOpen, so Escape/close
  // cannot retrigger it; a fresh collect=1 navigation (value changes null -> "1")
  // runs it again and reopens.
  assert.match(src, /\}, \[collectIntent, canCollect\]\);/);
  assert.doesNotMatch(src, /\[collectIntent,[^\]]*collectOpen/);
});

test("collect intent is consumed via native history replace, preserving params, hash and Back", () => {
  const src = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "apps/web/components/live/overview-controls.tsx"),
    "utf8",
  );
  const clean = src.slice(src.indexOf("function cleanCollectParam"));
  assert.match(clean, /new URLSearchParams\(window\.location\.search\)/);
  assert.match(clean, /current\.delete\("collect"\)/);
  assert.match(clean, /window\.history\.replaceState\(/);
  assert.match(clean, /window\.location\.pathname/);
  assert.match(clean, /window\.location\.hash/);
  // Native replace only (the use-job-progress convention): no router push/replace
  // adds a history entry, so Back leaves the page instead of reopening the sheet.
  assert.doesNotMatch(src, /router\.(push|replace)\(/);
});

test("step links close the dialog on navigation", () => {
  const src = require("node:fs").readFileSync(
    require("node:path").resolve(__dirname, "..", "..", "apps/web/components/live/get-started.tsx"),
    "utf8",
  );
  assert.match(src, /onNavigate\?: \(\) => void/);
  assert.match(src, /onClick=\{onNavigate\}/);
  const dialog = src.slice(src.indexOf("export function GetStartedButton"));
  assert.match(dialog, /<StepList[\s\S]{0,120}onNavigate=\{\(\) => close\(true\)\}/);
});
