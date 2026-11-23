// Global job feedback helpers; pure module, fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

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
    if (id === "@/lib/data/sources") return load("apps/web/lib/data/sources.ts");
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

// job-feedback.ts imports the i18n helpers through the "@/lib/..." alias, which the bare
// CommonJS require cannot resolve; map it to the real module so tr/trTemplate run for real.
const i18n = load("apps/web/lib/i18n.ts");
const feedback = load("apps/web/lib/job-feedback.ts", { "@/lib/i18n": i18n });
const { canCancel, canDiscard, isTerminal, jobHref, jobStatusLabel, jobToast } = feedback;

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

test("active collect jobs can still be cancelled", () => {
  assert.equal(canCancel(job({ kind: "collect", status: "queued" })), true);
  assert.equal(canCancel(job({ kind: "collect", status: "running" })), true);
  assert.equal(canCancel(job({ kind: "collect", status: "done" })), false);
});

test("queued fetch job is cancellable", () => {
  assert.equal(canCancel({ kind: "fetch", status: "queued" }), true);
});

test("running refresh_views job is cancellable", () => {
  assert.equal(canCancel({ kind: "refresh_views", status: "running" }), true);
});

test("done job is not actionable", () => {
  assert.equal(canCancel({ kind: "fetch", status: "done" }), false);
  assert.equal(canDiscard({ status: "done" }, false), false);
});

test("queued job with offline worker is discardable", () => {
  assert.equal(canDiscard({ kind: "collect", status: "queued" }, false), true);
  assert.equal(canDiscard(job({ status: "queued", payload: { q: "AI", sources: ["gnews"] }}), false), false);
  assert.equal(canDiscard(job({ status: "queued", execution_target: "device" }), false), false);
});

test("queued job with online worker is not discardable", () => {
  assert.equal(canDiscard({ status: "queued" }, true), false);
});

test("running job with expired lease is discardable", () => {
  const past = "2020-01-01T00:00:00.000Z";
  assert.equal(canDiscard({ status: "running", lease_until: past }, true), true);
});

test("running job without a valid lease is not discardable", () => {
  const future = "2999-01-01T00:00:00.000Z";
  assert.equal(canDiscard({ status: "running" }, true), false);
  assert.equal(canDiscard({ status: "running", lease_until: null }, true), false);
  assert.equal(canDiscard({ status: "running", lease_until: "not-a-date" }, true), false);
  assert.equal(canDiscard({ status: "running", lease_until: future }, true), false);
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
  assert.equal(jobToast(job({ status: "done" }), "en"), "Search finished 'Nvidia'");
  assert.equal(
    jobToast(job({ kind: "refresh_views", status: "done" }), "en"),
    "View refresh finished 'Nvidia'",
  );
  assert.equal(
    jobToast(job({ kind: "fetch", status: "done" }), TH),
    "ค้นหาเสร็จแล้ว 'Nvidia'",
  );
  assert.equal(
    jobToast(job({ kind: "refresh_views", status: "done" }), TH),
    "รีเฟรชยอดวิวเสร็จแล้ว 'Nvidia'",
  );
  assert.equal(jobToast(job({ status: "cancelled" }), TH), "ยกเลิกงานแล้ว");
  assert.match(jobToast(job({ status: "error", error: "boom" }), TH), /ผิดพลาด · boom/);
  assert.match(
    jobToast(job({ status: "done", error: "partial write failed" }), TH),
    /ผิดพลาด · partial write failed/,
  );
  assert.equal(jobStatusLabel("queued", TH), "รอคิว");
});

test("toast links back to the affected scope", () => {
  assert.equal(jobHref(job()), "/live/items?keyword=Nvidia");
  assert.equal(jobHref(job({ kind: "refresh_views" })), "/live/items?keyword=Nvidia");
  assert.equal(jobHref(job({ kind: "collect", payload: { keyword: "Nvidia" } })), "/live/settings");
  assert.equal(jobHref(job({ kind: "fetch", payload: null })), "/live/items");
});

test("polling endpoints project jobs to the fields the chip and toast read", async () => {
  const hugePayload = {
    q: "Nvidia",
    keyword: "Nvidia",
    perSource: Object.fromEntries(
      Array.from({ length: 40 }, (_, index) => [
        `source-${index}`,
        { status: "done", items: index, note: "x".repeat(200) },
      ]),
    ),
  };
  const fullJob = {
    id: 77,
    kind: "fetch",
    status: "running",
    progress: 2,
    total: 5,
    error: null,
    payload: hugePayload,
    execution_target: "device",
    lease_until: "2026-11-21T10:00:00Z",
    created_at: "2026-11-21T09:00:00Z",
  };
  const activeModule = load("apps/web/app/api/jobs/active/route.ts", {
    "@/lib/data/jobs": { getActiveJob: async () => fullJob, getQueueActivity: async () => ({ count: 3, running: true }) },
    "@/lib/variant": { isWritable: () => true },
    "@/lib/job-feedback": feedback,
  });
  const response = await activeModule.GET();
  const body = await response.json();
  assert.deepEqual(body.activity, { count: 3, running: true });
  assert.deepEqual(body.job, {
    id: 77,
    kind: "fetch",
    status: "running",
    progress: 2,
    total: 5,
    error: null,
    execution_target: "device",
    payload: { q: "Nvidia", keyword: "Nvidia" },
    lease_until: "2026-11-21T10:00:00Z",
    created_at: "2026-11-21T09:00:00Z",
  });
  assert.ok(JSON.stringify(body).length < 500, "poll body stays small");
  assert.doesNotMatch(JSON.stringify(body), /perSource/);
});

test("both polling routes slim the job payload", () => {
  for (const route of [
    "apps/web/app/api/jobs/active/route.ts",
    "apps/web/app/api/jobs/[id]/route.ts",
  ]) {
    assert.match(fs.readFileSync(path.join(ROOT, route), "utf8"), /slimFeedbackJob/);
  }
});

test("collection guidance follows the sources remaining at each stage", () => {
  const fetch = (sources) => job({ payload: { q: "AI", sources } });
  assert.equal(feedback.jobRunner(fetch(["gnews"])), "inline-capable");
  assert.equal(feedback.jobRunner(fetch(["youtube", "tiktok"])), "inline-capable");
  assert.equal(feedback.jobRunner(fetch(["tiktok"])), "worker");
  assert.equal(feedback.jobRunner({ ...fetch(["tiktok"]), execution_target: "device" }), "device");
  assert.equal(feedback.jobRunner(job({ payload: null })), "unknown");
  assert.equal(feedback.jobRunner(job({ payload: { profile_id: "client" } })), "worker");
  const projected = feedback.slimFeedbackJob(fetch(["youtube"]));
  assert.equal(feedback.jobRunner(projected), "inline-capable");
});

test("result links preserve a profile or an explicit keyword, including reserved characters", () => {
  const profile = job({ payload: { profile_id: "client & B" } });
  assert.equal(jobHref(feedback.slimFeedbackJob(profile)), "/live/items?profile=client%20%26%20B");
  assert.equal(jobHref(job({payload: {q: "C++", profile_id: "client"}})), "/live/items?keyword=C%2B%2B");
});
