// Global job feedback helpers; pure module, fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

// job-feedback.ts imports the i18n helpers through the "@/lib/..." alias, which the bare
// CommonJS require cannot resolve; map it to the real module so tr/trTemplate run for real.
const i18n = load("apps/web/lib/i18n.ts");
const { canCancel, isTerminal, jobHref, jobStatusLabel, jobToast } = load(
  "apps/web/lib/job-feedback.ts",
  { "@/lib/i18n": i18n },
);

// Thai is the source copy, so tr(..., "th") returns the source string verbatim.
const TH = "th";

function job(over = {}) {
  return {
    id: 12,
    kind: "fetch",
    status: "running",
    progress: 3,
    total: 10,
    error: null,
    payload: { q: "Nvidia" },
    ...over,
  };
}

test("only collect jobs can be cancelled from the indicator", () => {
  assert.equal(canCancel(job({ kind: "collect", status: "queued" })), true);
  assert.equal(canCancel(job({ kind: "collect", status: "running" })), true);
  assert.equal(canCancel(job({ kind: "fetch", status: "running" })), false);
  assert.equal(canCancel(job({ kind: "collect", status: "done" })), false);
});

test("terminal statuses are recognised once", () => {
  assert.equal(isTerminal("running"), false);
  assert.equal(isTerminal("done"), true);
  assert.equal(isTerminal("error"), true);
  assert.equal(isTerminal("cancelled"), true);
});

test("toast copy reports completion, cancellation and errors", () => {
  assert.equal(
    jobToast(job({ kind: "collect", status: "done", progress: 4, total: 4 }), TH),
    "เก็บข้อมูลเสร็จแล้ว",
  );
  assert.equal(jobToast(job({ status: "done" }), "en"), "Search finished");
  assert.equal(
    jobToast(job({ kind: "refresh_views", status: "done" }), "en"),
    "View refresh finished",
  );
  assert.equal(jobToast(job({ status: "cancelled" }), TH), "ยกเลิกงานแล้ว");
  assert.match(jobToast(job({ status: "error", error: "boom" }), TH), /ผิดพลาด · boom/);
  assert.equal(jobStatusLabel("queued", TH), "รอคิว");
});

test("toast links back to the affected scope", () => {
  assert.equal(jobHref(job()), "/live?keyword=Nvidia");
  assert.equal(jobHref(job({ kind: "refresh_views" })), "/live/items?keyword=Nvidia");
  assert.equal(jobHref(job({ kind: "collect", payload: { keyword: "Nvidia" } })), "/live/settings");
  assert.equal(jobHref(job({ kind: "fetch", payload: null })), "/live");
});
