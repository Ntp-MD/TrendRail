// Static contract checks for the expandable per-source queue detail UI.
// The component is a client component with ticking timers, so its rendered output is
// exercised in the headless browser check; these tests lock the source-level contract.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

const COMPONENT = "apps/web/components/live/queue-jobs.tsx";
const PAGE = "apps/web/app/live/(shell)/settings/page.tsx";

test("queue rows have a keyboard toggle wired to a detail region", () => {
  const source = read(COMPONENT);
  assert.match(source, /aria-expanded/);
  assert.match(source, /aria-controls/);
  assert.match(source, /useId\(\)/, "detail ids must be stable across renders");
  assert.match(source, /type="button"/);
  assert.match(source, /hidden=\{!expanded\./, "the controlled region must exist in the DOM");
});

test("per-source data is read as the keyed object the backend writes", () => {
  const source = read(COMPONENT);
  assert.match(source, /perSource/);
  assert.match(source, /Object\.values\(job\.payload\?\.perSource \?\? \{\}\)/);
  assert.doesNotMatch(source, /perSource\s*\.\s*map/);
  assert.doesNotMatch(source, /perSource\s*\.\s*length/);
});

test("each source renders a label, status, elapsed time and a bar", () => {
  const source = read(COMPONENT);
  assert.match(source, /sourceLabel\(/);
  assert.match(source, /role="progressbar"/);
  assert.match(source, /aria-valuenow/);
  assert.match(source, /setInterval/);
  assert.match(source, /clearInterval/);
  assert.match(source, /finishedAt/);
  assert.match(source, /startedAt/);
  assert.match(source, /done \/ total/, "bar prefers reported done/total counts");
});

test("running elapsed time starts from an SSR-stable clock", () => {
  const source = read(COMPONENT);
  assert.match(source, /useState\(0\)/, "server and first client render must agree on now");
  assert.doesNotMatch(source, /useState\(\(\) => Date\.now\(\)\)/);
  const effect = source.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[hasRunningSource\]\)/);
  assert.ok(effect, "expected the existing ticking effect");
  assert.match(
    effect[0],
    /useEffect\(\(\) => \{\s*setNow\(Date\.now\(\)\);/,
    "the real clock is set after mount, before the ticking guard",
  );
});

test("jobs without per-source data show the honest empty state", () => {
  const source = read(COMPONENT);
  assert.match(source, /ไม่มีข้อมูลแยกตามแหล่งข่าว/);
});

test("cancel and discard forms keep their id and permission gating", () => {
  const source = read(COMPONENT);
  assert.match(source, /canCancel\(job\)/);
  assert.match(source, /canDiscard\(job, workerOnline\)/);
  assert.match(source, /name="id"/);
  assert.match(source, /action=\{preview \? undefined : cancelAction\}/);
  assert.match(source, /action=\{preview \? undefined : discardAction\}/);
  assert.match(source, /hidden=\{!canManage && !preview\}/);
  assert.match(source, /disabled=\{preview\}/);
});

test("settings page renders QueueJobs with the existing actions and language", () => {
  const source = read(PAGE);
  assert.match(source, /<QueueJobs/);
  assert.match(source, /cancelAction=\{cancelJob\}/);
  assert.match(source, /discardAction=\{discardJob\}/);
  assert.match(source, /lang=\{lang\}/);
  assert.match(source, /getLang\(\)/);
});

test("queued device jobs render a waiting state with a next action", () => {
  const source = read(COMPONENT);
  assert.match(source, /device_wait/);
  assert.match(source, /DEVICE_WAIT_LABEL/);
  assert.match(source, /DEVICE_WAIT_NEXT/);
  assert.match(source, /statusLabelOf/);
  assert.match(source, /nextActionOf/);
  assert.match(source, /error_reason/);
  assert.match(source, /รออุปกรณ์ออนไลน์/);
  assert.match(source, /รออุปกรณ์ที่หยุดชั่วคราว/);
  // Waiting copy never claims the job is running.
  assert.doesNotMatch(source, /status === "queued"[\s\S]{0,40}Running/);
});

test("device jobs are attributed to the assigned device for running and completed states", () => {
  const source = read(COMPONENT);
  assert.match(source, /กำลังทำงานบนอุปกรณ์/);
  assert.match(source, /เสร็จแล้วบนอุปกรณ์/);
  assert.match(source, /data-target=/);
  assert.match(source, /execution_target === "device"/);
});

test("settings attaches the assigned device heartbeat and wait reason to device jobs", () => {
  const source = read(PAGE);
  assert.match(source, /deviceWaitReason/);
  assert.match(source, /execution_target === "device"/);
  assert.match(source, /device_wait/);
  assert.match(source, /lastSeenAt/);
});

// Rendered fixture cases: load the real component (same transpile-and-render
// pattern as the other UI suites) and assert on output semantics only.
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const WEB_ROOT = path.resolve(__dirname, "..", "..", "apps/web");
const QUEUE_COMPONENT_PATH = path.resolve(WEB_ROOT, "components/live/queue-jobs.tsx");

function loadModule(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      const base = path.resolve(WEB_ROOT, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return loadModule(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return loadModule(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const LinkMock = ({ href, className, children }) =>
  React.createElement("a", { href, className }, children);
LinkMock.default = LinkMock;
const SubmitButtonMock = ({ children, className, disabled }) =>
  React.createElement(
    "button",
    { type: "submit", className, disabled: disabled || undefined },
    children,
  );

const { QueueJobs } = loadModule(QUEUE_COMPONENT_PATH, {
  "next/link": LinkMock,
  "@/components/submit-button": { SubmitButton: SubmitButtonMock },
  "@/lib/job-feedback": {
    canCancel: () => false,
    canDiscard: () => false,
    dailyJobNumbers: () => new Map(),
    jobHref: (job) => `/jobs/${job.id}`,
  },
});

const STARTED_AT = "2026-01-01T00:00:00.000Z";
const FINISHED_AT = "2026-01-01T00:01:00.000Z";

function sourceEntry(overrides = {}) {
  return {
    source: "youtube",
    status: "running",
    startedAt: STARTED_AT,
    finishedAt: FINISHED_AT,
    ...overrides,
  };
}

function renderQueue(perSource, lang = "th") {
  const job = {
    id: 901,
    kind: "fetch",
    status: "running",
    progress: 0,
    total: 0,
    error: null,
    created_at: STARTED_AT,
    cancel_requested: false,
    lease_until: null,
    payload: { perSource },
  };
  return renderToStaticMarkup(
    React.createElement(QueueJobs, {
      jobs: [job],
      lang,
      canManage: true,
      workerOnline: true,
      cancelAction: async () => {},
      discardAction: async () => {},
    }),
  );
}

function progressbarTags(html) {
  return [...html.matchAll(/<[^>]*role="progressbar"[^>]*>/g)].map((match) => match[0]);
}

function ariaLabelOf(tag) {
  return tag.match(/aria-label="([^"]*)"/)?.[1] ?? "";
}

test("missing counters render a localized unknown label instead of a bar", () => {
  const th = renderQueue({ youtube: sourceEntry() }, "th");
  assert.ok(th.includes("ไม่ทราบความคืบหน้า"), "th shows the unknown-progress label");
  assert.equal(progressbarTags(th).length, 0, "th renders no determinate progressbar");
  assert.doesNotMatch(th, /aria-valuenow/, "th claims no numeric progress value");
  assert.ok(th.includes("กำลังดำเนินการ"), "th keeps the source status visible");
  assert.ok(th.includes("01:00"), "th keeps the elapsed time visible");

  const en = renderQueue({ youtube: sourceEntry() }, "en");
  assert.ok(en.includes("Progress unknown"), "en shows the unknown-progress label");
  assert.equal(progressbarTags(en).length, 0, "en renders no determinate progressbar");
  assert.doesNotMatch(en, /aria-valuenow/, "en claims no numeric progress value");
  assert.ok(en.includes("In progress"), "en keeps the source status visible");
  assert.ok(en.includes("01:00"), "en keeps the elapsed time visible");
});

test("unusable counters render unknown progress, not a measured value", () => {
  const cases = [
    { done: undefined, total: 10 },
    { done: 5 },
    { done: NaN, total: 10 },
    { done: 5, total: NaN },
    { done: 5, total: 0 },
    { done: 5, total: -1 },
    { done: Infinity, total: 10 },
    { done: 5, total: Infinity },
  ];
  cases.forEach((counters, index) => {
    const html = renderQueue({ youtube: sourceEntry(counters) }, "th");
    assert.ok(
      html.includes("ไม่ทราบความคืบหน้า"),
      `case ${index} shows the unknown label`,
    );
    assert.equal(
      progressbarTags(html).length,
      0,
      `case ${index} renders no determinate progressbar`,
    );
    assert.doesNotMatch(html, /aria-valuenow/, `case ${index} claims no numeric value`);
  });
});

test("measured zero keeps a real 0 progressbar named for its source", () => {
  const th = renderQueue({ youtube: sourceEntry({ done: 0, total: 10 }) }, "th");
  const bars = progressbarTags(th);
  assert.equal(bars.length, 1, "th renders one progressbar");
  assert.match(bars[0], /aria-valuenow="0"/, "th reports the measured zero");
  assert.ok(ariaLabelOf(bars[0]).includes("YouTube"), "th name includes the displayed source");
  assert.ok(ariaLabelOf(bars[0]).includes("ความคืบหน้า"), "th name is localized");
  assert.doesNotMatch(th, /ไม่ทราบความคืบหน้า|Progress unknown/, "th shows no unknown label");

  const en = renderQueue({ youtube: sourceEntry({ done: 0, total: 10 }) }, "en");
  const enBars = progressbarTags(en);
  assert.equal(enBars.length, 1, "en renders one progressbar");
  assert.match(enBars[0], /aria-valuenow="0"/, "en reports the measured zero");
  assert.ok(ariaLabelOf(enBars[0]).includes("YouTube"), "en name includes the displayed source");
  assert.ok(ariaLabelOf(enBars[0]).includes("Progress"), "en name is localized");
});

test("finite counters keep the existing bounded partial ratio", () => {
  const partial = renderQueue({ youtube: sourceEntry({ done: 1, total: 4 }) }, "th");
  const bars = progressbarTags(partial);
  assert.equal(bars.length, 1);
  assert.match(bars[0], /aria-valuenow="25"/);

  const overComplete = renderQueue({ youtube: sourceEntry({ done: 15, total: 10 }) }, "th");
  assert.match(progressbarTags(overComplete)[0], /aria-valuenow="100"/, "ratio stays bounded");
});

test("done and skipped sources keep the completion fallback without counters", () => {
  for (const status of ["done", "skipped"]) {
    const html = renderQueue({ youtube: sourceEntry({ status }) }, "th");
    const bars = progressbarTags(html);
    assert.equal(bars.length, 1, `${status} renders a progressbar`);
    assert.match(bars[0], /aria-valuenow="100"/, `${status} falls back to complete`);
    assert.ok(ariaLabelOf(bars[0]).includes("YouTube"), `${status} name includes the source`);
    assert.doesNotMatch(html, /ไม่ทราบความคืบหน้า/, `${status} shows no unknown label`);
  }
});

test("each measured bar has a distinct accessible name for its source", () => {
  const perSource = {
    youtube: sourceEntry({ done: 1, total: 4 }),
    gnews: sourceEntry({ source: "gnews", done: 0, total: 10 }),
  };
  for (const [lang, progressWord] of [
    ["th", "ความคืบหน้า"],
    ["en", "Progress"],
  ]) {
    const bars = progressbarTags(renderQueue(perSource, lang));
    assert.equal(bars.length, 2, `${lang} renders one bar per source`);
    const labels = bars.map(ariaLabelOf);
    assert.equal(new Set(labels).size, 2, `${lang} accessible names are distinct`);
    assert.ok(labels.some((label) => label.includes("YouTube")), `${lang} names YouTube`);
    assert.ok(
      labels.some((label) => label.includes("Google News")),
      `${lang} names Google News`,
    );
    assert.ok(
      labels.every((label) => label.includes(progressWord)),
      `${lang} names include the localized progress word`,
    );
  }
});
