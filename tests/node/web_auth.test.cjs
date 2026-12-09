// Exercise the real proxy and callback with an in-memory auth provider; no network.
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
    // Run the shared admission rule against fixture membership.
    if (id === "@/lib/auth/app-access") {
      return load("apps/web/lib/auth/app-access.ts", { "server-only": {}, "@/lib/auth/owner": owner, "@/lib/auth/workspace-access": mocks["@/lib/auth/workspace-access"] ?? { isWorkspaceMember: async () => false } });
    }
    if (id === "@/lib/workspaces/invites") {
      return { lookupAccountInvite: async () => null };
    }
    if (id === "@/lib/workspaces/invites-core") {
      return { normalizeEmail: (value) => String(value).trim().toLowerCase() };
    }
    // Stale-session classification has its own fixture test; these proxy fixtures only
    // exercise non-stale identity failures, so the real helper's out-of-scope branch is off.
    if (id === "@/lib/auth/session-error") {
      return { isStaleSessionError: () => false };
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

// Load the real neutral variant parser so proxy fixtures exercise the same source as the app.
function loadVariantCore() {
  const filename = path.resolve(__dirname, "..", "..", "apps/web/lib/variant-core.ts");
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
const variantCore = loadVariantCore();

class Response {
  constructor(body = "", options = {}) {
    this.body = body;
    this.status = options.status ?? 200;
    this.headers = new Headers();
    this.cookies = { set() {} };
  }
  static next() {
    return new Response();
  }
  static redirect(url) {
    const response = new Response("", { status: 307 });
    response.location = String(url);
    return response;
  }
}

const next = load("apps/web/lib/auth/next.ts");
const owner = load("apps/web/lib/auth/owner.ts");
const config = [
  "APP_VARIANT",
  "SUPABASE_USER_ID",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "ALLOW_INVITED_USERS",
  "INVITED_EMAILS",
  "OPEN_ACCESS",
  "VERCEL_ENV",
  "NEXT_PUBLIC_APP_URL",
  "OPEN_ACCESS_ALLOWED_HOSTS",
  "WORKSPACES_ENABLED",
  "GOOGLE_LOGIN_ENABLED",
];
const initial = Object.fromEntries(config.map((key) => [key, process.env[key]]));
test.after(() => {
  for (const key of config) {
    if (initial[key] === undefined) delete process.env[key];
    else process.env[key] = initial[key];
  }
});

function request(url, method = "GET") {
  return {
    nextUrl: new URL(url),
    url,
    method,
    headers: new Headers(),
    cookies: { getAll: () => [], set() {} },
  };
}

test("verified user verifies identity in prod", async () => {
  let openAccess = false;
  let clients = 0;
  let lookups = 0;
  const { getVerifiedUser } = load("apps/web/lib/auth/verified-user.ts", {
    "server-only": {},
    react: { cache: (fn) => fn },
    "@/lib/variant": { appVariant: () => "prod", isOpenAccess: () => openAccess, isOpenAccessForRequest: async () => openAccess },
    "@/lib/supabase/ssr": {
      createSupabaseServerClient: async () => {
        clients += 1;
        return {
          auth: {
            getUser: async () => {
              lookups += 1;
              return {
                data: { user: { id: "owner-id", email: "owner@example.test", user_metadata: {} } },
              };
            },
          },
        };
      },
    },
  });

  assert.deepEqual(await getVerifiedUser(), {
    id: "owner-id",
    email: "owner@example.test",
    name: "owner",
  });
  assert.equal(clients, 1);
  assert.equal(lookups, 1);
});

test("open access serves every visitor as the shared owner without Supabase", async () => {
  process.env.APP_VARIANT = "prod";
  process.env.OPEN_ACCESS = "1";
  process.env.SUPABASE_USER_ID = "owner-id";
  let clients = 0;
  const { getVerifiedUser } = load("apps/web/lib/auth/verified-user.ts", {
    "server-only": {},
    react: { cache: (fn) => fn },
    "@/lib/variant": { appVariant: () => "prod", isOpenAccess: () => true, isOpenAccessForRequest: async () => true },
    "@/lib/supabase/ssr": {
      createSupabaseServerClient: async () => {
        clients += 1;
        return { auth: { getUser: async () => ({ data: { user: null } }) } };
      },
    },
  });
  assert.deepEqual(await getVerifiedUser(), {
    id: "owner-id",
    email: "",
    name: "Open access",
  });
  assert.equal(clients, 0);
  delete process.env.OPEN_ACCESS;
});

test("host-denied open access does not grant the shared owner", async () => {
  process.env.APP_VARIANT = "prod";
  process.env.OPEN_ACCESS = "1";
  process.env.SUPABASE_USER_ID = "owner-id";
  const { getVerifiedUser } = load("apps/web/lib/auth/verified-user.ts", {
    "server-only": {},
    react: { cache: (fn) => fn },
    "@/lib/variant": { appVariant: () => "prod", isOpenAccess: () => true, isOpenAccessForRequest: async () => false },
    "@/lib/supabase/ssr": {
      createSupabaseServerClient: async () => {
        return { auth: { getUser: async () => ({ data: { user: null } }) } };
      },
    },
  });
  assert.deepEqual(await getVerifiedUser(), { id: null, email: "", name: "" });
  delete process.env.OPEN_ACCESS;
});

test("mockup password update stops before creating an auth client", async () => {
  let clients = 0;
  const { updateOwnPassword } = load("apps/web/app/live/(shell)/settings/actions.ts", {
    "next/cache": {},
    "next/navigation": {},
    "@/lib/data/jobs": {},
    "@/lib/log-event": {},
    "@/lib/supabase/server": {},
    "@/lib/supabase/ssr": { createSupabaseServerClient: () => { clients += 1; } },
    "@/lib/toast": {},
    "@/lib/variant": { assertWritable: () => { throw new Error("Read-only deployment"); }, isOpenAccessForRequest: async () => false },
    "@/lib/workspaces/scoped": {},
  });
  const form = new FormData();
  form.set("password", "example-password");
  form.set("confirm", "example-password");
  await assert.rejects(updateOwnPassword(form), /Read-only deployment/);
  assert.equal(clients, 0);
});

test("workspace admin reads workspace data and renders content", async () => {
  let membersCalls = 0;
  const { WorkspaceAdmin } = load("apps/web/components/live/workspace-admin.tsx", {
    "next/link": {},
    "@/app/live/(shell)/workspace-admin-actions": {},
    "@/components/i18n/language-provider": {},
    "@/components/live/confirm-form": {},
    "@/components/submit-button": { SubmitButton: () => null },
    "@/lib/i18n": { tr: (_lang, value) => value, trTemplate: (_lang, value) => value },
    "@/lib/i18n-server": { getLang: async () => "en" },
    "@/lib/variant": { isOpenAccessForRequest: async () => false },
    "@/lib/workspaces/invites": { listAccountInvites: async () => [] },
    "@/lib/workspaces/limits": { workspaceSlotState: () => ({ canCreateOwned: true, owned: 1, ownedRemaining: 2, summary: "sample" }) },
    "@/lib/workspaces/members": {
      listAccountWorkspaces: async () => [],
      listPendingWorkspaceInvites: async () => [],
      listWorkspaceMembers: async () => { membersCalls += 1; return []; },
      listWorkspaceRoles: async () => [],
    },
    "@/lib/workspaces/permissions": { OWNER_ONLY_PERMISSIONS: [], WORKSPACE_PERMISSIONS: [] },
    "@/lib/workspaces/share": { SHARE_EXPIRY_DAYS: [] },
    "@/lib/workspaces/shares": { listWorkspaceShares: async () => [] },
    "@/lib/workspaces/shares-core": {},
  });
  const workspace = { workspaceId: "sample", name: "Sample", isOwner: true, permissions: [] };
  const view = await WorkspaceAdmin({ workspace, memberships: [workspace], accountId: "sample", platformOwner: true });
  assert.notEqual(view.type, "fieldset");
  assert.equal(membersCalls, 1);
});

test("prod allows the configured owner only; live stays read-only", async () => {
  process.env.APP_VARIANT = "prod";
  process.env.SUPABASE_USER_ID = "owner-id";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";
  let user = { id: "owner-id" };
  const { proxy } = load("apps/web/proxy.ts", {
    "next/server": { NextResponse: Response },
    "@supabase/ssr": {
      createServerClient: () => ({
        auth: { getUser: async () => ({ data: { user }, error: null }) },
      }),
    },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
  });
  assert.equal((await proxy(request("https://example.test/live"))).status, 200);
  assert.equal((await proxy(request("https://example.test/join/token"))).status, 200);
  assert.equal((await proxy(request("https://example.test/share/token"))).status, 200);
  user = { id: "other-id" };
  assert.equal((await proxy(request("https://example.test/live"))).status, 403);
  assert.equal((await proxy(request("https://example.test/api/export", "POST"))).status, 403);
  user = null;
  assert.equal((await proxy(request("https://example.test/live"))).status, 307);
  assert.equal((await proxy(request("https://example.test/live/items", "POST"))).status, 401);
  delete process.env.SUPABASE_USER_ID;
  assert.equal((await proxy(request("https://example.test/live"))).status, 503);
  process.env.APP_VARIANT = "live";
  assert.equal((await proxy(request("https://example.test/live"))).status, 200);
  assert.equal((await proxy(request("https://example.test/join/token"))).status, 307);
  assert.equal((await proxy(request("https://example.test/share/token"))).status, 307);
  assert.equal((await proxy(request("https://example.test/live/items", "POST"))).status, 403);
  assert.equal((await proxy(request("https://example.test/api/export/analysis"))).status, 200);
});

test("open access lets anonymous visitors through in prod", async () => {
  process.env.APP_VARIANT = "prod";
  process.env.OPEN_ACCESS = "1";
  process.env.SUPABASE_USER_ID = "owner-id";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";
  const user = null;
  const { proxy } = load("apps/web/proxy.ts", {
    "next/server": { NextResponse: Response },
    "@supabase/ssr": {
      createServerClient: () => ({
        auth: { getUser: async () => ({ data: { user }, error: null }) },
      }),
    },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
  });
  assert.equal((await proxy(request("https://example.test/live"))).status, 200);
  assert.equal((await proxy(request("https://example.test/live/items", "POST"))).status, 200);
  assert.equal((await proxy(request("https://example.test/api/export", "POST"))).status, 200);
  assert.equal((await proxy(request("https://example.test/login"))).status, 200);
  delete process.env.OPEN_ACCESS;
  assert.equal((await proxy(request("https://example.test/live"))).status, 307);
  assert.equal((await proxy(request("https://example.test/live/items", "POST"))).status, 401);
});

test("workspace members pass the gate when workspaces are enabled", async () => {
  process.env.APP_VARIANT = "prod";
  process.env.SUPABASE_USER_ID = "owner-id";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";
  process.env.WORKSPACES_ENABLED = "1";
  let member = true;
  let user = { id: "member-id", email: "member@example.test" };
  const { proxy } = load("apps/web/proxy.ts", {
    "next/server": { NextResponse: Response },
    "@supabase/ssr": {
      createServerClient: () => ({
        auth: { getUser: async () => ({ data: { user }, error: null }) },
      }),
    },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
    "@/lib/auth/workspace-access": { isWorkspaceMember: async () => member },
  });

  assert.equal((await proxy(request("https://example.test/live"))).status, 200);
  member = false;
  assert.equal((await proxy(request("https://example.test/live"))).status, 403);
  user = { id: "owner-id", email: "owner@example.test" };
  assert.equal((await proxy(request("https://example.test/live"))).status, 200);
  delete process.env.WORKSPACES_ENABLED;
});

test("allowlisted email alone cannot open a workspace", async () => {
  process.env.APP_VARIANT = "prod";
  process.env.SUPABASE_USER_ID = "owner-id";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-key";
  process.env.ALLOW_INVITED_USERS = "1";
  process.env.INVITED_EMAILS = "invited@example.test, second@example.test";
  let user = { id: "invited-id", email: "invited@example.test" };
  const { proxy } = load("apps/web/proxy.ts", {
    "next/server": { NextResponse: Response },
    "@supabase/ssr": {
      createServerClient: () => ({
        auth: { getUser: async () => ({ data: { user }, error: null }) },
      }),
    },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
  });
  assert.equal((await proxy(request("https://example.test/live"))).status, 403);
  user = { id: "unlisted-id", email: "other@example.test" };
  assert.equal((await proxy(request("https://example.test/live"))).status, 403);
  user = { id: "no-email-id" };
  assert.equal((await proxy(request("https://example.test/live"))).status, 403);
  delete process.env.ALLOW_INVITED_USERS;
  delete process.env.INVITED_EMAILS;
});

test("callback keeps owner sessions and signs out other accounts", async () => {
  process.env.SUPABASE_USER_ID = "owner-id";
  let user = { id: "owner-id" };
  let signedOut = 0;
  let signOutScope;
  const auth = {
    exchangeCodeForSession: async () => ({ data: { user }, error: null }),
    verifyOtp: async () => ({ data: { user }, error: null }),
    signOut: async (options) => {
      signedOut += 1;
      signOutScope = options.scope;
    },
  };
  const { GET } = load("apps/web/app/auth/callback/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
    "@/lib/supabase/ssr": { createSupabaseServerClient: async () => ({ auth }) },
  });
  const good = await GET(
    request("https://example.test/auth/callback?code=valid&next=%2Flive%2Fitems"),
  );
  assert.equal(good.location, "https://example.test/live/items");
  assert.equal(signedOut, 0);
  user = { id: "other-id" };
  const denied = await GET(request("https://example.test/auth/callback?code=valid"));
  assert.equal(new URL(denied.location).pathname, "/login");
  assert.match(new URL(denied.location).searchParams.get("error"), /does not have access/);
  assert.equal(signedOut, 1);
  assert.equal(signOutScope, "local");
  const otp = await GET(
    request("https://example.test/auth/callback?token_hash=valid&type=magiclink"),
  );
  assert.equal(new URL(otp.location).pathname, "/login");
  assert.equal(signedOut, 2);
});

test("ordinary callback denies allowlisted nonmembers", async () => {
  process.env.SUPABASE_USER_ID = "owner-id";
  process.env.ALLOW_INVITED_USERS = "1";
  process.env.INVITED_EMAILS = "invited@example.test";
  const user = { id: "invited-id", email: "invited@example.test" };
  const auth = {
    exchangeCodeForSession: async () => ({ data: { user }, error: null }),
    verifyOtp: async () => ({ data: { user }, error: null }),
    signOut: async () => {},
  };
  const { GET } = load("apps/web/app/auth/callback/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
    "@/lib/supabase/ssr": { createSupabaseServerClient: async () => ({ auth }) },
  });
  const response = await GET(request("https://example.test/auth/callback?code=valid"));
  assert.equal(new URL(response.location).pathname, "/login");
  delete process.env.ALLOW_INVITED_USERS;
  delete process.env.INVITED_EMAILS;
});

test("invite callback only skips membership for the bound verified email", async () => {
  process.env.SUPABASE_USER_ID = "owner-id";
  let user = { id: "invite-id", email: "invitee@example.test" };
  let signedOut = 0;
  const auth = {
    exchangeCodeForSession: async () => ({ data: { user }, error: null }),
    verifyOtp: async () => ({ data: { user }, error: null }),
    signOut: async () => {
      signedOut += 1;
    },
  };
  let boundEmail = "invitee@example.test";
  const { GET } = load("apps/web/app/auth/callback/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
    "@/lib/supabase/ssr": { createSupabaseServerClient: async () => ({ auth }) },
    "@/lib/workspaces/invites": {
      lookupAccountInvite: async () => ({
        state: "valid",
        email: boundEmail,
        claimedBy: null,
      }),
    },
  });
  const nextPath = encodeURIComponent("/join/token123/complete");
  const ok = await GET(
    request(`https://example.test/auth/callback?code=valid&next=${nextPath}`),
  );
  assert.equal(ok.location, "https://example.test/join/token123/complete");
  assert.equal(signedOut, 0);

  boundEmail = "other@example.test";
  const mismatch = await GET(
    request(`https://example.test/auth/callback?code=valid&next=${nextPath}`),
  );
  assert.equal(new URL(mismatch.location).searchParams.get("error"), "bound");
  assert.equal(signedOut, 1);
});

test("Google sign-in is disabled unless explicitly enabled", async () => {
  process.env.SUPABASE_USER_ID = "owner-id";
  const { signInWithGoogle } = load("apps/web/app/login/actions.ts", {
    "next/headers": { headers: async () => new Headers() },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
    "@/lib/supabase/ssr": { createSupabaseServerClient: async () => ({ auth: {} }) },
    "@/lib/variant": { appVariant: () => "prod", isOpenAccessForRequest: async () => false },
  });
  delete process.env.GOOGLE_LOGIN_ENABLED;
  const form = new FormData();
  await assert.rejects(signInWithGoogle(form), (error) => {
    const url = String(error.message).replace(/^REDIRECT:/, "");
    return (
      new URL(url, "https://example.test").searchParams.get("error") ===
      "การเข้าสู่ระบบด้วย Google ไม่พร้อมใช้งาน ใช้รหัสผ่านแทน"
    );
  });
});

test("Google sign-in starts the PKCE flow with a safe callback", async () => {
  process.env.SUPABASE_USER_ID = "owner-id";
  process.env.GOOGLE_LOGIN_ENABLED = "1";
  process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";
  let options;
  const auth = {
    signInWithOAuth: async (value) => {
      options = value;
      return { data: { url: "https://provider.example/authorize" }, error: null };
    },
  };
  const { signInWithGoogle } = load("apps/web/app/login/actions.ts", {
    "next/headers": { headers: async () => new Headers() },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
    "@/lib/supabase/ssr": { createSupabaseServerClient: async () => ({ auth }) },
    "@/lib/variant": { appVariant: () => "prod", isOpenAccessForRequest: async () => false },
  });
  const form = new FormData();
  form.set("next", "/live/items?q=test");
  await assert.rejects(signInWithGoogle(form), /REDIRECT:https:\/\/provider\.example\/authorize/);
  assert.equal(options.provider, "google");
  const callback = new URL(options.options.redirectTo);
  assert.equal(callback.origin + callback.pathname, "https://example.test/auth/callback");
  assert.equal(callback.searchParams.get("next"), "/live/items?q=test");
  for (const unsafe of ["//evil.test", "/\\evil.test", "/\nevil.test"]) {
    assert.equal(next.safeNext(unsafe), "/live");
  }
});

test("password sign-in rejects non-owner accounts and clears the session", async () => {
  process.env.SUPABASE_USER_ID = "owner-id";
  let user = { id: "other-id" };
  let signedOut = 0;
  let signOutScope;
  const auth = {
    signInWithPassword: async () => ({ data: { user }, error: null }),
    signOut: async (options) => {
      signedOut += 1;
      signOutScope = options.scope;
    },
  };
  const { signInWithPassword } = load("apps/web/app/login/actions.ts", {
    "next/headers": { headers: async () => new Headers() },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "@/lib/auth/next": next,
    "@/lib/auth/owner": owner,
    "@/lib/variant-core": variantCore,
    "@/lib/supabase/ssr": { createSupabaseServerClient: async () => ({ auth }) },
    "@/lib/variant": { appVariant: () => "prod", isOpenAccessForRequest: async () => false },
  });
  const form = new FormData();
  form.set("email", "owner@example.test");
  form.set("password", "test-password");
  await assert.rejects(signInWithPassword(form), /REDIRECT:\/login\?error=/);
  assert.equal(signedOut, 1);
  assert.equal(signOutScope, "local");
  user = { id: "owner-id" };
  await assert.rejects(signInWithPassword(form), /REDIRECT:\/live/);
  assert.equal(signedOut, 1);
});

test("cancelJob requests cancellation for the owner's active job", async () => {
  process.env.SUPABASE_USER_ID = "owner-id";
  const calls = [];
  const chain = {
    update: (body) => {
      calls.push(["update", body]);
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
  const { cancelJob } = load("apps/web/app/live/(shell)/settings/actions.ts", {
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
    "@/lib/toast": { flashToast: async () => {} },
    "@/lib/workspaces/scoped": {
      writeScope: async () => ({ workspaceId: null, ownerId: "owner-id" }),
      requireWorkspacePermission: async () => {},
    },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: (table) => {
          calls.push(["from", table]);
          return chain;
        },
      }),
    },
    "@/lib/variant": { assertWritable: () => {}, isOpenAccessForRequest: async () => false },
  });
  const form = new FormData();
  form.set("id", "12");
  await assert.rejects(cancelJob(form), /REDIRECT:\/live\/settings\?section=jobs&cancel=12/);
  assert.deepEqual(calls, [
    ["from", "jobs"],
    ["update", { cancel_requested: true }],
    ["eq", "id", 12],
    ["eq", "user_id", "owner-id"],
    ["in", "status", ["queued", "running"]],
  ]);
});

test("cancelJob rejects invalid ids before touching the database", async () => {
  const calls = [];
  const { cancelJob } = load("apps/web/app/live/(shell)/settings/actions.ts", {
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
    "@/lib/toast": { flashToast: async () => {} },
    "@/lib/workspaces/scoped": {
      writeScope: async () => ({ workspaceId: null, ownerId: "owner-id" }),
      requireWorkspacePermission: async () => {},
    },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: (table) => {
          calls.push(table);
          return {};
        },
      }),
    },
    "@/lib/variant": { assertWritable: () => {}, isOpenAccessForRequest: async () => false },
  });
  const form = new FormData();
  form.set("id", "not-a-number");
  await assert.rejects(cancelJob(form), /REDIRECT:\/live\/settings\?section=jobs&error=job/);
  assert.deepEqual(calls, []);
});

test("cancelJob is blocked on read-only deployments", async () => {
  const { cancelJob } = load("apps/web/app/live/(shell)/settings/actions.ts", {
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
    "@/lib/toast": { flashToast: async () => {} },
    "@/lib/workspaces/scoped": {
      writeScope: async () => ({ workspaceId: null, ownerId: "owner-id" }),
      requireWorkspacePermission: async () => {},
    },
    "@/lib/supabase/server": {
      supabaseAdmin: () => {
        throw new Error("should not touch the database");
      },
    },
    "@/lib/variant": {
      assertWritable: () => {
        throw new Error("Read-only deployment: writes are disabled");
      },
      isOpenAccessForRequest: async () => false,
    },
  });
  const form = new FormData();
  form.set("id", "12");
  await assert.rejects(cancelJob(form), /Read-only deployment/);
});

test("open access env guards disable production and public deployments", () => {
  const keys = ["OPEN_ACCESS", "VERCEL_ENV", "NEXT_PUBLIC_APP_URL"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    delete process.env.VERCEL_ENV;
    delete process.env.NEXT_PUBLIC_APP_URL;
    process.env.OPEN_ACCESS = "1";
    assert.equal(variantCore.isOpenAccess(), true, "unset NEXT_PUBLIC_APP_URL keeps enabled");

    process.env.NEXT_PUBLIC_APP_URL = "   ";
    assert.equal(variantCore.isOpenAccess(), true, "blank NEXT_PUBLIC_APP_URL keeps enabled");

    process.env.VERCEL_ENV = "production";
    delete process.env.NEXT_PUBLIC_APP_URL;
    assert.equal(variantCore.isOpenAccess(), false, "VERCEL_ENV=production disables");

    delete process.env.VERCEL_ENV;
    process.env.NEXT_PUBLIC_APP_URL = "https://example.com";
    assert.equal(variantCore.isOpenAccess(), false, "public NEXT_PUBLIC_APP_URL disables");

    process.env.NEXT_PUBLIC_APP_URL = "not a url";
    assert.equal(variantCore.isOpenAccess(), false, "unparseable NEXT_PUBLIC_APP_URL disables");

    for (const url of ["http://localhost:3000", "http://127.0.0.1:3000", "http://[::1]:3000"]) {
      process.env.NEXT_PUBLIC_APP_URL = url;
      assert.equal(variantCore.isOpenAccess(), true, url);
    }

    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.OPEN_ACCESS;
    assert.equal(variantCore.isOpenAccess(), false, "without OPEN_ACCESS=1 stays disabled");
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});

test("openAccessHostAllowed fails closed outside the allowlist", () => {
  const keys = ["OPEN_ACCESS_ALLOWED_HOSTS"];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    delete process.env.OPEN_ACCESS_ALLOWED_HOSTS;
    assert.equal(variantCore.openAccessHostAllowed(null), false);
    assert.equal(variantCore.openAccessHostAllowed(undefined), false);
    assert.equal(variantCore.openAccessHostAllowed(""), false);
    assert.equal(variantCore.openAccessHostAllowed("   "), false);
    assert.equal(variantCore.openAccessHostAllowed("example.com"), false);
    assert.equal(variantCore.openAccessHostAllowed("example.com:3000"), false);
    assert.equal(variantCore.openAccessHostAllowed("localhost:3000"), true);
    assert.equal(variantCore.openAccessHostAllowed("LOCALHOST:3000"), true);
    assert.equal(variantCore.openAccessHostAllowed("127.0.0.1:3000"), true);
    assert.equal(variantCore.openAccessHostAllowed("[::1]:3000"), true);
    assert.equal(variantCore.openAccessHostAllowed("[::1]"), true);

    assert.equal(
      variantCore.openAccessHostAllowed("Dev.Example.Test:3000", "dev.example.test:8443"),
      true,
      "listed host matches with port and mixed case",
    );
    assert.equal(
      variantCore.openAccessHostAllowed("dev.example.test:3000", "DEV.EXAMPLE.TEST"),
      true,
      "listed host matches regardless of case",
    );
    assert.equal(variantCore.openAccessHostAllowed("other.example.test:3000", "dev.example.test"), false);
    assert.equal(variantCore.openAccessHostAllowed("example.com", " , ,"), false);

    process.env.OPEN_ACCESS_ALLOWED_HOSTS = "Listed.Example.Test:8080";
    assert.equal(variantCore.openAccessHostAllowed("listed.example.test:3000"), true);
    assert.equal(variantCore.openAccessHostAllowed("unlisted.example.test:3000"), false);
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});
