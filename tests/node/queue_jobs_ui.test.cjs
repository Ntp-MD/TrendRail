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
  assert.match(source, /className="queue-source-bar"/);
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
  assert.match(source, /queue-empty/);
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
  assert.match(source, /queue-device-name/);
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
