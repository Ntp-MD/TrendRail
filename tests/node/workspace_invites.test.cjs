// Invite state/email rules, invitation assignment authority, atomic claim, and the
// workspace authz migration; pure modules and local database doubles only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const { loadTsModule } = require("./load-ts.cjs");

const root = path.resolve(__dirname, "..", "..");

function load(relativePath) {
  return loadTsModule(path.resolve(root, relativePath));
}

/**
 * Load one real TypeScript module with alias/external mocks; relative imports are loaded
 * through the same transpiler so fixture doubles see the actual source.
 */
function loadWithMocks(relativePath, mocks) {
  const filename = path.resolve(root, relativePath);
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
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      return loadWithMocks(path.relative(root, base.endsWith(".ts") ? base : `${base}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const invitesCore = loadWithMocks("apps/web/lib/workspaces/invites-core.ts", {});
const tokens = loadWithMocks("apps/web/lib/workspaces/tokens.ts", {});
const permissions = load("apps/web/lib/workspaces/permissions.ts");

/** Load the real invite helper against a local database double. */
function invitesModule(admin) {
  return loadWithMocks("apps/web/lib/workspaces/invites.ts", {
    "@/lib/supabase/server": { supabaseAdmin: () => admin },
    "@/lib/workspaces/invites-core": invitesCore,
    "@/lib/workspaces/tokens": tokens,
  });
}

const NOW = Date.parse("2026-11-15T00:00:00Z");
function invite(over = {}) {
  return {
    email: null,
    expires_at: new Date(NOW + 7 * 86_400_000).toISOString(),
    used_at: null,
    revoked_at: null,
    ...over,
  };
}

test("invite state covers valid, expired, used and revoked", () => {
  assert.equal(invitesCore.inviteState(invite(), NOW), "valid");
  assert.equal(
    invitesCore.inviteState(invite({ expires_at: new Date(NOW - 1).toISOString() }), NOW),
    "expired",
  );
  assert.equal(invitesCore.inviteState(invite({ used_at: new Date(NOW).toISOString() }), NOW), "used");
  assert.equal(
    invitesCore.inviteState(invite({ revoked_at: new Date(NOW).toISOString() }), NOW),
    "revoked",
  );
});

test("email lock works for both open and locked invites", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  assert.equal(invitesCore.inviteMatchesEmail(invite(), "member@example.test"), true);
  assert.equal(
    invitesCore.inviteMatchesEmail(invite({ email: "Member@Example.Test" }), "member@example.test"),
    true,
  );
  assert.equal(
    invitesCore.inviteMatchesEmail(invite({ email: "other@example.test" }), "member@example.test"),
    false,
  );
  assert.equal(
    invitesCore.inviteMatchesEmail(
      invite({ used_at: new Date(NOW).toISOString() }),
      "member@example.test",
    ),
    false,
  );
});

test("open invites bind one email; bound invites accept only that email", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const open = invite();
  assert.equal(invitesCore.canBindInviteEmail(open, "member@example.test"), true);
  assert.equal(invitesCore.canBindInviteEmail(open, "not-email"), false);
  assert.equal(invitesCore.canClaimInvite(open, "member@example.test"), true);

  const bound = invite({ email: "Bound@Example.Test" });
  assert.equal(invitesCore.canBindInviteEmail(bound, "bound@example.test"), true);
  assert.equal(invitesCore.canBindInviteEmail(bound, "other@example.test"), false);
  assert.equal(invitesCore.canClaimInvite(bound, "BOUND@example.test"), true);
  assert.equal(invitesCore.canClaimInvite(bound, "other@example.test"), false);

  assert.equal(
    invitesCore.canClaimInvite(invite({ used_at: new Date(NOW).toISOString() }), "a@b.co"),
    false,
  );
});

test("invite expiry accepts only the approved day windows", () => {
  assert.equal(invitesCore.inviteExpiryAt(7, NOW), "2026-11-22T00:00:00.000Z");
  assert.equal(invitesCore.inviteExpiryAt(14, NOW), null);
  assert.equal(invitesCore.isValidEmail("member@example.test"), true);
  assert.equal(invitesCore.isValidEmail("not-an-email"), false);
  assert.equal(invitesCore.normalizeEmail(" Member@Example.Test "), "member@example.test");
});

// ───────────────────────── finding 02: admin invitations ─────────────────────────

function roleDb(roleName) {
  const inserts = [];
  const admin = {
    from(table) {
      if (table === "workspace_roles") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: { id: "role-admin", name: roleName }, error: null }),
        };
        return chain;
      }
      if (table === "workspace_invites") {
        return {
          insert: async (row) => {
            inserts.push(row);
            return { error: null };
          },
        };
      }
      throw new Error(`unexpected table: ${table}`);
    },
  };
  return { admin, inserts };
}

test("only the workspace owner can invite to the admin role", async () => {
  const { admin, inserts } = roleDb("admin");
  const { createWorkspaceInvite } = invitesModule(admin);

  await assert.rejects(
    createWorkspaceInvite({
      workspaceId: "ws-1",
      roleId: "role-admin",
      days: 7,
      createdBy: "member-2",
      isOwner: false,
    }),
    /owner required/,
  );
  assert.equal(inserts.length, 0, "a rejected invitation must not be stored");

  const token = await createWorkspaceInvite({
    workspaceId: "ws-1",
    roleId: "role-admin",
    days: 7,
    createdBy: "owner-1",
    isOwner: true,
  });
  assert.equal(typeof token, "string");
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].workspace_id, "ws-1");
});

test("member managers can still invite to non-admin roles", async () => {
  const { admin, inserts } = roleDb("editor");
  const { createWorkspaceInvite } = invitesModule(admin);
  await createWorkspaceInvite({
    workspaceId: "ws-1",
    roleId: "role-editor",
    days: 7,
    createdBy: "member-2",
    isOwner: false,
  });
  assert.equal(inserts.length, 1);
});

// ───────────────────────── finding 03: atomic invitation claim ─────────────────────────

function claimDb() {
  const rpcCalls = [];
  const memberInserts = [];
  let claimed = false;
  const inviteRow = {
    id: "invite-1",
    workspace_id: "ws-1",
    role_id: "role-editor",
    email: null,
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    used_at: null,
    revoked_at: null,
    workspaces: { name: "Sample", deleted_at: null },
    workspace_roles: { name: "editor" },
  };
  const admin = {
    from(table) {
      if (table === "workspace_invites") {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: inviteRow, error: null }),
        };
        return chain;
      }
      if (table === "workspace_members") {
        return {
          insert: async (row) => {
            memberInserts.push(row);
            return { error: null };
          },
        };
      }
      throw new Error(`unexpected table: ${table}`);
    },
    async rpc(name, params) {
      rpcCalls.push([name, params]);
      assert.equal(name, "claim_workspace_invite");
      if (claimed) return { data: null, error: { message: "workspace_invite_not_claimable" } };
      claimed = true;
      return { data: "ws-1", error: null };
    },
  };
  return { admin, rpcCalls, memberInserts };
}

test("a second claim of the same invite admits nobody", async () => {
  const { admin, rpcCalls, memberInserts } = claimDb();
  const { acceptWorkspaceInvite } = invitesModule(admin);
  const token = "A".repeat(24);

  const workspaceId = await acceptWorkspaceInvite({
    token,
    userId: "user-1",
    email: "one@example.test",
  });
  assert.equal(workspaceId, "ws-1");

  await assert.rejects(
    acceptWorkspaceInvite({ token, userId: "user-2", email: "two@example.test" }),
    /invite expired or used/,
  );

  assert.equal(rpcCalls.length, 2);
  assert.match(rpcCalls[0][1].p_token_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(rpcCalls[0][1].p_token_hash, token);
  assert.deepEqual(
    { userId: rpcCalls[0][1].p_user_id, email: rpcCalls[0][1].p_email },
    { userId: "user-1", email: "one@example.test" },
  );
  // The membership insert belongs to the SQL transaction; the web helper never writes it.
  assert.deepEqual(memberInserts, []);
});

// ───────────────────────── finding 04: admin removal ─────────────────────────

function memberRemoveDb(member) {
  const calls = [];
  const chain = {
    select: (columns) => {
      calls.push(["select", columns]);
      return chain;
    },
    eq: (column, value) => {
      calls.push(["eq", column, value]);
      return chain;
    },
    maybeSingle: async () => ({ data: member, error: null }),
    delete: () => {
      calls.push(["delete"]);
      return chain;
    },
    then: (resolve, reject) => Promise.resolve({ error: null }).then(resolve, reject),
  };
  return {
    calls,
    admin: {
      from: (table) => {
        calls.push(["from", table]);
        return chain;
      },
    },
  };
}

function workspaceContext(isOwner) {
  return {
    enabled: true,
    accountId: "member-2",
    workspace: {
      workspaceId: "ws-1",
      ownerId: "owner-1",
      isOwner,
      role: { permissions: ["members.manage"] },
    },
    memberships: [],
  };
}

function loadActions({ context, admin, invites }) {
  return loadWithMocks("apps/web/app/live/(shell)/workspace-admin-actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/headers": { cookies: async () => ({ set() {}, delete() {} }) },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "@/lib/auth/platform": { requirePlatformOwner: async () => ({ id: "owner-1" }) },
    "@/lib/supabase/server": { supabaseAdmin: () => admin },
    "@/lib/toast": { flashToast: async () => {} },
    "@/lib/variant": { assertWritable: () => {} },
    "@/lib/workspaces/context": { getWorkspaceContext: async () => context },
    "@/lib/workspaces/invites": invites,
    "@/lib/workspaces/limits": { workspaceSlotState: () => ({ canCreateOwned: true }) },
    "@/lib/workspaces/permissions": permissions,
    "@/lib/workspaces/selection": { WORKSPACE_COOKIE: "trendrail-workspace" },
    "@/lib/workspaces/shares": {
      createWorkspaceShare: async () => "token",
      revokeWorkspaceShare: async () => {},
    },
    "@/lib/workspaces/shares-core": { normalizeKeywordScope: (value) => value },
  });
}

function memberForm(userId) {
  const form = new FormData();
  form.set("userId", userId);
  return form;
}

test("non-owner cannot remove an admin member", async () => {
  const { admin, calls } = memberRemoveDb({
    is_owner: false,
    role_id: "role-admin",
    workspace_roles: { name: "admin" },
  });
  const { removeWorkspaceMember } = loadActions({
    context: workspaceContext(false),
    admin,
    invites: {},
  });
  await assert.rejects(removeWorkspaceMember(memberForm("member-3")), /owner required/);
  assert.equal(calls.filter(([op]) => op === "delete").length, 0);
});

test("owner can remove an admin member", async () => {
  const { admin, calls } = memberRemoveDb({
    is_owner: false,
    role_id: "role-admin",
    workspace_roles: { name: "admin" },
  });
  const { removeWorkspaceMember } = loadActions({
    context: { ...workspaceContext(true), accountId: "owner-1" },
    admin,
    invites: {},
  });
  await removeWorkspaceMember(memberForm("member-3"));
  assert.ok(calls.some(([op]) => op === "delete"));
  assert.ok(calls.some(([op, column, value]) => op === "eq" && column === "user_id" && value === "member-3"));
});

test("non-owner can still remove a non-admin member", async () => {
  const { admin, calls } = memberRemoveDb({
    is_owner: false,
    role_id: "role-editor",
    workspace_roles: { name: "editor" },
  });
  const { removeWorkspaceMember } = loadActions({
    context: workspaceContext(false),
    admin,
    invites: {},
  });
  await removeWorkspaceMember(memberForm("member-3"));
  assert.ok(calls.some(([op]) => op === "delete"));
});

test("invite action forwards the caller's owner authority to the helper", async () => {
  const received = [];
  const invites = {
    acceptWorkspaceInvite: async () => {},
    createAccountInvite: async () => "account-token",
    createWorkspaceInvite: async (input) => {
      received.push(input);
      return "workspace-token";
    },
    revokeAccountInvite: async () => {},
  };
  const { inviteWorkspaceMember } = loadActions({
    context: workspaceContext(false),
    admin: {},
    invites,
  });
  const form = new FormData();
  form.set("roleId", "role-admin");
  await assert.rejects(
    inviteWorkspaceMember(form),
    /REDIRECT:\/live\/settings\?workspaceInvite=workspace-token/,
  );
  assert.equal(received.length, 1);
  assert.equal(received[0].isOwner, false);

  const ownerActions = loadActions({
    context: { ...workspaceContext(true), accountId: "owner-1" },
    admin: {},
    invites,
  });
  await assert.rejects(ownerActions.inviteWorkspaceMember(form), /REDIRECT:/);
  assert.equal(received[1].isOwner, true);
});

// ───────────────────────── migration statements ─────────────────────────

const authzSql = fs.readFileSync(
  path.join(root, "supabase/migrations/20261119020000_workspace_authz.sql"),
  "utf8",
);

test("workspace provisioning requires a consumed account invitation", () => {
  assert.match(authzSql, /create or replace function public\.is_admitted_account/i);
  assert.match(
    authzSql,
    /where claimed_by = p_user and used_at is not null/i,
  );
  assert.match(authzSql, /drop policy if exists "workspaces_insert_own" on public\.workspaces/i);
  const policy = authzSql.match(/create policy "workspaces_insert_own"[\s\S]*?;/i);
  assert.ok(policy, "replacement insert policy must exist");
  assert.match(policy[0], /public\.is_admitted_account\(\(select auth\.uid\(\)\)\)/i);
  assert.match(authzSql, /create or replace function public\.workspaces_guard/i);
  assert.match(authzSql, /workspace_provisioning_invite_required/i);
});

test("invitation claim is one conditional update before membership", () => {
  assert.match(authzSql, /create or replace function public\.claim_workspace_invite/i);
  const claim = authzSql.slice(authzSql.indexOf("function public.claim_workspace_invite"));
  const update = claim.match(/update public\.workspace_invites[\s\S]*?;/i);
  assert.ok(update, "conditional invite update must exist");
  assert.match(update[0], /used_at is null/i);
  assert.match(update[0], /revoked_at is null/i);
  assert.match(update[0], /expires_at > now\(\)/i);
  assert.match(update[0], /returning/i);
  const nullCheck = claim.indexOf("if claimed_invite is null");
  const memberInsert = claim.indexOf("insert into public.workspace_members");
  assert.ok(nullCheck > -1 && memberInsert > nullCheck, "membership is inserted only after a claim");
  assert.match(
    authzSql,
    /revoke all on function public\.claim_workspace_invite\(text, uuid, text\) from public/i,
  );
  assert.match(
    authzSql,
    /grant execute on function public\.claim_workspace_invite\(text, uuid, text\) to service_role/i,
  );
});

test("workspace slot checks take a per-account transaction lock", () => {
  assert.equal(authzSql.split("pg_advisory_xact_lock").length - 1, 2);
  assert.equal(
    authzSql.split("hashtextextended('trendrail.workspace-limits:' || p_user::text, 0)").length - 1,
    2,
  );
  for (const name of ["assert_owned_workspace_limit", "assert_shared_workspace_limit"]) {
    const body = authzSql.slice(authzSql.indexOf(`function public.${name}`));
    const lock = body.indexOf("pg_advisory_xact_lock");
    const count = body.indexOf("select count(*) into used");
    assert.ok(lock > -1 && count > lock, `${name} must lock before counting`);
  }
  assert.match(authzSql, /order by user_id/i);
});
