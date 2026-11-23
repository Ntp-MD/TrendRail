// Permanent workspace delete: only the owner of the submitted workspace may delete it,
// zero matched rows never report success, and the last active workspace is recreated.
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

function harness({
  accountId = "owner-1",
  isOwner = true,
  memberships = [
    { workspaceId: "ws-1", isOwner: true },
    { workspaceId: "ws-2", isOwner: true },
  ],
  currentWorkspaceId = "ws-1",
} = {}) {
  const calls = [];
  const toasts = [];
  const revalidated = [];
  const cookieSet = [];
  const cookieDeleted = [];
  let mode = null;
  let deleteRows = [{ id: "ws-1" }];
  let deleteError = null;
  let insertRow = { id: "ws-new" };
  let insertError = null;
  const chain = {
    delete: () => {
      mode = "delete";
      calls.push(["delete"]);
      return chain;
    },
    insert: (body) => {
      mode = "insert";
      calls.push(["insert", body]);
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
    single: () => {
      calls.push(["single"]);
      return chain;
    },
    then: (resolve, reject) => {
      const result =
        mode === "insert"
          ? { data: insertRow, error: insertError }
          : { data: deleteRows, error: deleteError };
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  const actions = load({
    "next/cache": {
      revalidatePath: (route, type) => revalidated.push([route, type]),
    },
    "next/headers": {
      cookies: async () => ({
        set: (name, value, options) => cookieSet.push([name, value, options]),
        delete: (name) => cookieDeleted.push(name),
      }),
    },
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
        workspace: { workspaceId: currentWorkspaceId, ownerId: "owner-1", isOwner },
        memberships,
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
    actions,
    calls,
    toasts,
    revalidated,
    cookieSet,
    cookieDeleted,
    setDeleteRows: (rows) => {
      deleteRows = rows;
    },
    setDeleteError: (error) => {
      deleteError = error;
    },
    setInsertError: (error) => {
      insertError = error;
    },
  };
}

function form(id) {
  const f = new FormData();
  f.set("id", id);
  return f;
}

function deleteCalls(calls) {
  return calls.filter(([op]) => op === "delete");
}

function insertCalls(calls) {
  return calls.filter(([op]) => op === "insert");
}

test("owner deletes the submitted active workspace and reports success", async () => {
  const { actions, calls, toasts, revalidated } = harness();
  await assert.rejects(
    () => actions.deleteWorkspace(form("ws-1")),
    /REDIRECT:\/live\/settings\?workspaceDeleted=1/,
  );
  assert.equal(deleteCalls(calls).length, 1);
  assert.ok(calls.some(([op, col, val]) => op === "eq" && col === "id" && val === "ws-1"));
  assert.ok(calls.some(([op, col, val]) => op === "eq" && col === "owner_id" && val === "owner-1"));
  assert.ok(calls.some(([op, col, val]) => op === "is" && col === "deleted_at" && val === null));
  assert.deepEqual(toasts, [["Workspace deleted", undefined]]);
  assert.deepEqual(revalidated, [["/live", "layout"]]);
});

test("member submitting another workspace is blocked with no delete call", async () => {
  const { actions, calls, toasts } = harness({
    accountId: "member-2",
    isOwner: false,
    memberships: [
      { workspaceId: "ws-1", isOwner: false },
      { workspaceId: "ws-9", isOwner: false },
    ],
  });
  await assert.rejects(
    () => actions.deleteWorkspace(form("ws-1")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.equal(deleteCalls(calls).length, 0);
  assert.equal(insertCalls(calls).length, 0);
  assert.deepEqual(toasts, []);
});

test("empty id is rejected before any DB write", async () => {
  const { actions, calls } = harness();
  await assert.rejects(
    () => actions.deleteWorkspace(form("   ")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.equal(deleteCalls(calls).length, 0);
});

test("deleting the last active workspace recreates an empty owned workspace", async () => {
  const { actions, calls, cookieSet, toasts } = harness({
    memberships: [{ workspaceId: "ws-1", isOwner: true }],
  });
  await assert.rejects(() => actions.deleteWorkspace(form("ws-1")), /REDIRECT:\/live$/);
  const insert = insertCalls(calls)[0];
  assert.ok(insert, "expected an insert");
  assert.equal(insert[1].name, "My workspace");
  assert.equal(insert[1].owner_id, "owner-1");
  assert.match(insert[1].slug, /^workspace-/);
  assert.equal(cookieSet.length, 1);
  assert.equal(cookieSet[0][0], "trendrail-workspace");
  assert.equal(cookieSet[0][1], "ws-new");
  assert.deepEqual(toasts, [["Workspace deleted", undefined]]);
});

test("another membership remains: no insert and cookie kept for a non-current workspace", async () => {
  const { actions, calls, cookieSet, cookieDeleted } = harness({
    memberships: [
      { workspaceId: "ws-1", isOwner: true },
      { workspaceId: "ws-2", isOwner: true },
    ],
    currentWorkspaceId: "ws-2",
  });
  await assert.rejects(
    () => actions.deleteWorkspace(form("ws-1")),
    /REDIRECT:\/live\/settings\?workspaceDeleted=1/,
  );
  assert.equal(insertCalls(calls).length, 0);
  assert.deepEqual(cookieDeleted, []);
  assert.deepEqual(cookieSet, []);
});

test("deleting the current workspace clears the cookie when another membership remains", async () => {
  const { actions, cookieDeleted, cookieSet } = harness({
    memberships: [
      { workspaceId: "ws-1", isOwner: true },
      { workspaceId: "ws-2", isOwner: true },
    ],
    currentWorkspaceId: "ws-1",
  });
  await assert.rejects(
    () => actions.deleteWorkspace(form("ws-1")),
    /REDIRECT:\/live\/settings\?workspaceDeleted=1/,
  );
  assert.deepEqual(cookieDeleted, ["trendrail-workspace"]);
  assert.deepEqual(cookieSet, []);
});

test("delete error reports no success and performs no insert", async () => {
  const { actions, calls, toasts, setDeleteError } = harness();
  setDeleteError(new Error("db down"));
  await assert.rejects(
    () => actions.deleteWorkspace(form("ws-1")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.equal(insertCalls(calls).length, 0);
  assert.deepEqual(toasts, []);
});

test("last workspace: failed replacement insert leaves the original workspace intact", async () => {
  const { actions, calls, toasts, cookieSet, setInsertError } = harness({
    memberships: [{ workspaceId: "ws-1", isOwner: true }],
  });
  setInsertError(new Error("insert failed"));
  await assert.rejects(
    () => actions.deleteWorkspace(form("ws-1")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.equal(deleteCalls(calls).length, 0, "the original workspace must not be deleted");
  assert.deepEqual(cookieSet, []);
  assert.deepEqual(toasts, []);
});

test("zero matched rows reports no success and performs no insert", async () => {
  const { actions, calls, toasts, setDeleteRows } = harness();
  setDeleteRows([]);
  await assert.rejects(
    () => actions.deleteWorkspace(form("ws-1")),
    /REDIRECT:\/live\/settings\?workspaceError=workspace/,
  );
  assert.equal(insertCalls(calls).length, 0);
  assert.deepEqual(toasts, []);
});
