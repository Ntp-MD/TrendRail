// Global job feedback helpers; pure module, fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath) {
  const filename = path.resolve(__dirname, "..", relativePath);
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

const { canCancel, isTerminal, jobHref, jobStatusLabel, jobToast } = load(
  "apps/web/lib/job-feedback.ts",
);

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
    jobToast(job({ status: "done", progress: 10, total: 10 })),
    "เก็บข้อมูลเสร็จแล้ว · 10/10 รายการ",
  );
  assert.equal(jobToast(job({ status: "cancelled" })), "ยกเลิกงานแล้ว");
  assert.match(jobToast(job({ status: "error", error: "boom" })), /ผิดพลาด · boom/);
  assert.equal(jobStatusLabel("queued"), "รอคิว");
});

test("toast links back to the affected scope", () => {
  assert.equal(jobHref(job()), "/live?keyword=Nvidia");
  assert.equal(jobHref(job({ kind: "refresh_views" })), "/live/items?keyword=Nvidia");
  assert.equal(jobHref(job({ kind: "collect", payload: { keyword: "Nvidia" } })), "/live/settings");
  assert.equal(jobHref(job({ kind: "fetch", payload: null })), "/live");
});
