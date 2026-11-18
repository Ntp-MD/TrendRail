// Queue actions: permission-scoped discard + kind-agnostic cancellation.
// Loads the real server action with mocked server modules; no network, no Supabase.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ACTIONS = "apps/web/app/live/(shell)/settings/actions.ts";

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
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

function harness(scope = { workspaceId: "ws-1", ownerId: "owner-1" }) {
  const calls = [];
  const toasts = [];
  const permissions = [];
  const chain = {
    update: (body) => {
      calls.push(["update", body]);
      return chain;
    },
    delete: () => {
      calls.push(["delete"]);
      return chain;
    },
    eq: (column, value) => {
      calls.push(["eq", column, value]);
      return chain;
    },
    in: (column, values) => {
      calls.push(["in", column, values]);
      return { error: null };
    },
  };
  const actions = load(ACTIONS, {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "@/lib/data/jobs": { createCollectJob: async () => 1 },
    "@/lib/log-event": { logEvent: () => {} },
    "@/lib/supabase/ssr": {
      createSupabaseServerClient: async () => ({
        auth: { updateUser: async () => ({ error: null }) },
      }),
    },
    "@/lib/toast": {
      flashToast: async (message, kind) => {
        toasts.push([message, kind]);
      },
    },
    "@/lib/workspaces/scoped": {
      writeScope: async () => scope,
      requireWorkspacePermission: async (permission) => {
        permissions.push(permission);
      },
    },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: (table) => {
          calls.push(["from", table]);
          return chain;
        },
      }),
    },
    "@/lib/variant": { assertWritable: () => {} },
  });
  return { actions, calls, toasts, permissions };
}

function formWithId(id) {
  const form = new FormData();
  form.set("id", String(id));
  return form;
}

function updatePayload(calls) {
  const entry = calls.find(([op]) => op === "update");
  return entry && entry[1];
}

test("discard marks a queued job cancelled with a stale note", async () => {
  const { actions, calls, toasts, permissions } = harness();
  await assert.rejects(
    actions.discardJob(formWithId(12)),
    /REDIRECT:\/live\/settings\?section=jobs/,
  );

  const payload = updatePayload(calls);
  assert.ok(payload, "expected an update payload");
  assert.equal(payload.status, "cancelled");
  assert.equal(typeof payload.error, "string");
  assert.ok(payload.error.length > 0);
  assert.equal(payload.error, "stale: no worker heartbeat; discarded by owner");
  assert.ok(payload.finished_at, "expected a finished_at timestamp");
  assert.ok(!Number.isNaN(Date.parse(payload.finished_at)), "finished_at must be a date");
  assert.equal(payload.lease_owner, null, "discard must clear the lease owner");
  assert.equal(payload.lease_until, null, "discard must clear the lease");
  assert.equal(calls.some(([op]) => op === "delete"), false, "discard must never delete a row");
  assert.equal(toasts[0]?.[0], "Job discarded");
  assert.deepEqual(permissions, ["collect.run"]);
});

test("discard is scoped to the active workspace", async () => {
  const { actions, calls } = harness({ workspaceId: "ws-77", ownerId: "owner-9" });
  await assert.rejects(actions.discardJob(formWithId(5)), /REDIRECT:/);

  assert.ok(
    calls.some(([op, col, value]) => op === "eq" && col === "workspace_id" && value === "ws-77"),
    "expected an eq(workspace_id, ws-77) scope filter",
  );
  assert.ok(calls.some(([op, col, value]) => op === "eq" && col === "id" && value === 5));
  assert.ok(
    calls.some(
      ([op, col, values]) =>
        op === "in" && col === "status" && values.includes("queued") && values.includes("running"),
    ),
    "expected an in(status, [queued, running]) filter",
  );
});

test("cancel no longer filters by kind", async () => {
  const first = harness();
  await assert.rejects(
    first.actions.cancelJob(formWithId(12)),
    /REDIRECT:\/live\/settings\?section=jobs&cancel=12/,
  );
  assert.equal(
    first.calls.some(([op, col]) => op === "eq" && col === "kind"),
    false,
    "cancelJob must not filter by kind",
  );

  const second = harness();
  await second.actions.cancelActiveJob(formWithId(12));
  assert.equal(
    second.calls.some(([op, col]) => op === "eq" && col === "kind"),
    false,
    "cancelActiveJob must not filter by kind",
  );
});
