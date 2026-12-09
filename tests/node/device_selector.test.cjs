// Device selector: the form offers server or a named device; the server enforces the scope.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

function load(relativePath, mocks = {}) {
  const filename = path.join(ROOT, relativePath);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  const moduleRequire = Module.createRequire(filename);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "@/lib/data/sources") return load("apps/web/lib/data/sources.ts");
    if (id === "server-only") return {};
    return moduleRequire(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function actionMocks(calls) {
  return {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: () => { throw new Error("redirect"); } },
    "next/server": { after: (fn) => calls.after.push(fn) },
    "@/lib/collect/run-fetch": { runInlineFetch: async () => calls.inline++ },
    "@/lib/data/live": { listProfiles: async () => [] },
    "@/lib/data/search-sources": { getSearchSources: async () => ({ pickerList: [{ key: "tiktok" }, { key: "youtube" }] }) },
    "@/lib/data/jobs": {
      createFetchJob: async (payload) => {
        calls.payloads.push(payload);
        return 9;
      },
    },
    "@/lib/log-event": { logEvent: () => {} },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => null }) }) }),
      }),
    },
    "@/lib/toast": { flashToast: async () => {} },
    "@/lib/variant": { assertWritable: () => {} },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async () => {},
      writeScope: async () => ({ workspaceId: "w1", ownerId: "u1" }),
    },
    "@/lib/agent/scope": {
      validateDeviceScope: (input) => {
        calls.scopes.push(input);
        if (input.executionTarget !== "device") return { ok: true };
        if (input.sources.length !== 1) return { ok: false, reason: "single_source" };
        return { ok: true };
      },
    },
    "@/lib/agent/config": { isDeviceAgentEnabled: () => true },
    "@/lib/agent/devices": {
      assertDeviceForSession: async (id) => {
        calls.devices.push(id);
        if (id !== "d1") throw new Error("device not allowed");
      },
    },
  };
}

function form(fields) {
  return { get: (key) => fields[key] ?? null, getAll: (key) => fields[key] ?? [] };
}

test("device selection stamps target, device and requester on the job", async () => {
  const calls = { after: [], inline: 0, payloads: [], scopes: [], devices: [] };
  const { enqueueFetch } = load("apps/web/app/live/actions.ts", actionMocks(calls));
  await assert.rejects(
    enqueueFetch(null,
      form({
        q: "AI",
        src: ["tiktok"],
        mode: "public",
        fresh: "30",
        executionTarget: "device",
        deviceId: "d1",
      }),
    ),
    /redirect/,
  );
  assert.deepEqual(calls.devices, ["d1"]);
  assert.equal(calls.payloads[0].execution_target, "device");
  assert.equal(calls.payloads[0].device_id, "d1");
  assert.equal(calls.inline, 0, "device jobs must not run inline");
});

test("an invalid device scope is rejected before creating a job", async () => {
  const calls = { after: [], inline: 0, payloads: [], scopes: [], devices: [] };
  const { enqueueFetch } = load("apps/web/app/live/actions.ts", actionMocks(calls));
  const error = await enqueueFetch(null,
      form({
        q: "AI",
        src: ["tiktok", "youtube"],
        executionTarget: "device",
        deviceId: "d1",
      }),
  );
  assert.equal(error.field, "sources");
  assert.equal(calls.payloads.length, 0);
  assert.equal(calls.devices.length, 0);
});

test("the fetch strip gates the device target behind the feature flag", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/components/live/fetch-strip.tsx"), "utf8");
  assert.match(src, /executionTarget/);
  assert.match(src, /deviceAgentEnabled/);
  assert.match(src, /deviceAgentEnabled \? \(/);
  assert.match(src, /deviceId/);
  assert.match(src, /<T th=/);
});

test("invalid searches return a localized field error without queuing a job", async () => {
  const calls = { after: [], inline: 0, payloads: [], devices: [], scopes: [] };
  const { enqueueFetch } = load("apps/web/app/live/actions.ts", actionMocks(calls));
  const { tr } = load("apps/web/lib/i18n.ts");
  for (const [input, field] of [
    [{}, "q"],
    [{ q: "AI" }, "sources"],
    [{ q: "AI", src: ["tiktok"], executionTarget: "device" }, "deviceId"],
    [{ q: "AI", src: ["tiktok"], executionTarget: "device", deviceId: "unavailable" }, "deviceId"],
  ]) {
    const error = await enqueueFetch(null, form(input));
    assert.equal(error.field, field);
    assert.ok(error.message.includes(" · "), error.message);
    const thai = error.message.split(" · ")[0];
    assert.notEqual(tr("en", thai), tr("th", thai));
  }
  assert.equal(calls.payloads.length, 0);
  assert.equal(calls.after.length, 0);
});

test("disabled device collection rejects a crafted device target before creating a job", async () => {
  const calls = { after: [], inline: 0, payloads: [], scopes: [], devices: [] };
  const mocks = actionMocks(calls);
  mocks["@/lib/agent/config"] = { isDeviceAgentEnabled: () => false };
  const { enqueueFetch } = load("apps/web/app/live/actions.ts", mocks);
  const error = await enqueueFetch(null,
      form({
        q: "AI",
        src: ["tiktok"],
        executionTarget: "device",
        deviceId: "d1",
      }),
  );
  assert.equal(error.field, "executionTarget");
  assert.equal(calls.payloads.length, 0);
  assert.equal(calls.devices.length, 0);
});

test("device mode shows the selected device state and the stay-awake hint", () => {
  const src = fs.readFileSync(path.join(ROOT, "apps/web/components/live/fetch-strip.tsx"), "utf8");
  // State copy for online/offline/paused/revoked comes from the device's own row.
  assert.match(src, /deviceStateLabel/);
  assert.match(src, /deviceModeHint/);
  assert.match(src, /เพิกถอนแล้ว/);
  assert.match(src, /หยุดชั่วคราว/);
  assert.match(src, /คอมพิวเตอร์ต้องเปิดอยู่และเชื่อมต่ออินเทอร์เน็ตจนกว่าค้นหาจะเสร็จ/);
  // The device dropdown is only enabled in device mode.
  assert.match(src, /target !== "device"/);
  // Scope limits stay server-enforced: no duplicated client-side source count logic.
  assert.doesNotMatch(src, /sources\.length\s*!==\s*1/);
  assert.doesNotMatch(src, /sources\.length\s*>\s*1/);
});

test("local Ads jobs refuse a mismatched WORKER_WORKSPACE_ID with a bilingual message", async () => {
  const calls = { after: [], inline: 0, payloads: [], scopes: [], devices: [] };
  const mocks = actionMocks(calls);
  mocks["@/lib/data/search-sources"] = {
    getSearchSources: async () => ({
      pickerList: [{ key: "fbads" }],
      localBrowserSources: ["fbads"],
    }),
  };
  const { enqueueFetch } = load("apps/web/app/live/actions.ts", mocks);
  const previousWorkerWorkspaceId = process.env.WORKER_WORKSPACE_ID;
  delete process.env.WORKER_WORKSPACE_ID;
  try {
    const error = await enqueueFetch(null,
      form({
        q: "AI",
        src: ["fbads"],
        mode: "public",
        fresh: "30",
      }),
    );
    assert.equal(error.field, "submit");
    assert.ok(
      error.message.startsWith(
        "งาน Ads local ต้องตั้งค่า WORKER_WORKSPACE_ID ให้ตรงกับพื้นที่ทำงานนี้ก่อนค้นหา · ",
      ),
      error.message,
    );
    assert.ok(
      error.message.includes(
        "Local Ads jobs require WORKER_WORKSPACE_ID to match this workspace before searching",
      ),
      error.message,
    );
    assert.equal(calls.payloads.length, 0);

    const other = await enqueueFetch(null, form({}));
    assert.ok(other.message.includes(" · "), other.message);
  } finally {
    if (previousWorkerWorkspaceId === undefined) delete process.env.WORKER_WORKSPACE_ID;
    else process.env.WORKER_WORKSPACE_ID = previousWorkerWorkspaceId;
  }
});
