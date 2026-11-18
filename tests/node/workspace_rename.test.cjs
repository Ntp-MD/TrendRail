// Owner-scoped workspace rename: the action must update only the owner's active workspace,
// and must never report success when no row was actually changed.
// Loads the real server action with mocked server modules; no network, no Supabase.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ACTIONS = "apps/web/app/live/(shell)/workspace-admin-actions.ts";

function load(mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", ACTIONS);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function harness({ accountId = "owner-1", isOwner = true } = {}) {
  const calls = [];
  const toasts = [];
  const revalidated = [];
  let updateError = null;
  let updateRows = [{ id: "row-1" }];
  const chain = {
    update: (body) => {
      calls.push(["update", body]);
      return chain;
    },
    eq: (column, value) => {
      calls.push(["eq", column, value]);
      return chain;
    },
    is: (column, value) => {
      calls.push(["is", column, value]);
      return chain;
    },
    select: (columns) => {
      calls.push(["select", columns]);
      return chain;
    },
    then: (resolve, reject) => Promise.resolve({ data: updateRows, error: updateError }).then(resolve, reject),
  };
  const actions = load({
    "next/cache": {
      revalidatePath: (path, type) => revalidated.push([path, type]),
    },
    "next/headers": { cookies: async () => ({ set: () => {}, delete: () => {} }) },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "@/lib/auth/platform": { requirePlatformOwner: async () => {} },
    "@/lib/toast": {
      flashToast: async (message, kind) => {
        toasts.push([message, kind]);
      },
    },
    "@/lib/variant": { assertWritable: () => {} },
    "@/lib/workspaces/context": {
      getWorkspaceContext: async () => ({
        enabled: true,
        accountId,
        workspace: { workspaceId: "ws-1", ownerId: "owner-1", isOwner },
      }),
    },
    "@/lib/workspaces/invites": {
      acceptWorkspaceInvite: async () => {},
      createAccountInvite: async () => ({ id: "invite-1" }),
      createWorkspaceInvite: async () => ({ id: "invite-1" }),
      revokeAccountInviteRow: async () => {},
    },
    "@/lib/workspaces/limits": { workspaceSlotState: () => ({ canCreateOwned: true }) },
    "@/lib/workspaces/permissions": {
      can: () => true,
      normalizeRoleName: (x) => x,
      sanitizePermissions: (x) => x,
    },
    "@/lib/workspaces/selection": { WORKSPACE_COOKIE: "trendrail-workspace" },
    "@/lib/workspaces/shares": {
      createWorkspaceShare: async () => ({ token: "tok" }),
      revokeWorkspaceShare: async () => {},
    },
    "@/lib/workspaces/shares-core": { normalizeKeywordScope: (x) => x },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: (table) => {
          calls.push(["from", table]);
          return chain;
        },
      }),
    },
  });
  return {
    actions, calls, toasts, revalidated,
    setUpdateError: (e) => { updateError = e; },
    setUpdateRows: (rows) => { updateRows = rows; },
  };
}

function form(id, name) {
  const f = new FormData();
  f.set("id", id);
  f.set("name", name);
  return f;
}

function updatePayload(calls) {
  const entry = calls.find(([op]) => op === "update");
  return entry && entry[1];
}

test("renames with owner and active-workspace guards", async () => {
  const { actions, calls } = harness();
  await assert.rejects(
    () => actions.renameWorkspace(form("ws-1", "  New Name  ")),
    /REDIRECT:\/live\/settings\?workspaceRenamed=1/,
  );
  assert.equal(updatePayload(calls).name, "New Name");
  assert.ok(calls.some(([op, col, val]) => op === "eq" && col === "id" && val === "ws-1"));
  assert.ok(calls.some(([op, col, val]) => op === "eq" && col === "owner_id" && val === "owner-1"));
  assert.ok(calls.some(([op, col]) => op === "is" && col === "deleted_at"));
  assert.ok(calls.some(([op, col]) => op === "select" && col === "id"));
});

test("empty name redirects without a DB write", async () => {
  const { actions, calls } = harness();
  await assert.rejects(
    () => actions.renameWorkspace(form("ws-1", "   ")),
    /REDIRECT:\/live\/settings\?workspaceError=name/,
  );
  assert.equal(calls.filter(([op]) => op === "update").length, 0);
});

test("long name is truncated to 80 chars", async () => {
  const { actions, calls } = harness();
  await assert.rejects(() => actions.renameWorkspace(form("ws-1", "x".repeat(100))), /REDIRECT/);
  assert.equal(updatePayload(calls).name.length, 80);
});

test("success flashes toast, revalidates layout, and redirects with renamed flag", async () => {
  const { actions, toasts, revalidated } = harness();
  await assert.rejects(() => actions.renameWorkspace(form("ws-1", "Name")), /REDIRECT/);
  assert.deepEqual(toasts, [["Workspace renamed", undefined]]);
  assert.deepEqual(revalidated, [["/live", "layout"]]);
});

test("DB error redirects to workspaceError without a success toast", async () => {
  const { actions, toasts, setUpdateError } = harness();
  setUpdateError(new Error("db down"));
  await assert.rejects(
    () => actions.renameWorkspace(form("ws-1", "Name")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.deepEqual(toasts, []);
});

test("zero matched rows never report success (stale tab or archived workspace)", async () => {
  const { actions, toasts, setUpdateRows } = harness();
  setUpdateRows([]);
  await assert.rejects(
    () => actions.renameWorkspace(form("ws-1", "Name")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.deepEqual(toasts, []);
});

test("member submit is blocked behaviorally when the owner predicate matches no row", async () => {
  const { actions, toasts, calls, setUpdateRows } = harness({ accountId: "member-2", isOwner: false });
  setUpdateRows([]); // the DB returns no row because owner_id <> 'member-2'
  await assert.rejects(
    () => actions.renameWorkspace(form("ws-1", "Name")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.ok(calls.some(([op, col, val]) => op === "eq" && col === "owner_id" && val === "member-2"));
  assert.deepEqual(toasts, []);
});
