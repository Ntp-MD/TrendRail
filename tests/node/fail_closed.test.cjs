// Fail-closed boundaries: live must never use the service role, prod must always scope.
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
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const ENV_KEYS = [
  "LIVE_READ_ANON",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "WORKSPACES_ENABLED",
];

function withEnv(values, fn) {
  const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
  try {
    return fn();
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

function withSupabase(variant, env, fn) {
  let created = null;
  return withEnv(env, () => {
    const exports = load("apps/web/lib/supabase/server.ts", {
      "@supabase/supabase-js": {
        createClient: (...args) => {
          created = args;
          return {};
        },
      },
      "@/lib/variant": { appVariant: () => variant, isOpenAccessForRequest: async () => false },
    });
    return fn(exports, () => created);
  });
}

test("live refuses to create a service-role client when anon reads are off", () => {
  withSupabase(
    "live",
    {
      LIVE_READ_ANON: "0",
      SUPABASE_URL: "https://prod.example",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-value",
      NEXT_PUBLIC_SUPABASE_URL: "https://public.example",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-value",
    },
    (supabase, created) => {
      assert.throws(() => supabase.supabaseAdmin(), /live/i);
      assert.equal(created(), null);
    },
  );
});

test("live uses the anon key when anon reads are enabled", () => {
  withSupabase(
    "live",
    {
      LIVE_READ_ANON: "1",
      SUPABASE_URL: "https://prod.example",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-value",
      NEXT_PUBLIC_SUPABASE_URL: "https://public.example",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-value",
    },
    (supabase, created) => {
      supabase.supabaseAdmin();
      assert.equal(created()[0], "https://public.example");
      assert.equal(created()[1], "anon-value");
    },
  );
});

test("prod uses the service-role key", () => {
  withSupabase(
    "prod",
    {
      SUPABASE_URL: "https://prod.example",
      SUPABASE_SERVICE_ROLE_KEY: "service-role-value",
    },
    (supabase, created) => {
      supabase.supabaseAdmin();
      assert.equal(created()[0], "https://prod.example");
      assert.equal(created()[1], "service-role-value");
    },
  );
});

test("prod cannot disable workspaces with the env flag", () => {
  const context = withEnv({ WORKSPACES_ENABLED: "0" }, () =>
    load("apps/web/lib/workspaces/context.ts", {
      "@/lib/variant": { appVariant: () => "prod", isOpenAccess: () => false, isOpenAccessForRequest: async () => false },
      "next/headers": { cookies: async () => ({ get: () => undefined }) },
      react: { cache: (fn) => fn },
      "@/lib/auth/verified-user": { getVerifiedUser: async () => ({ id: null }) },
      "@/lib/workspaces/selection": { WORKSPACE_COOKIE: "workspace", selectMembership: () => null },
    }),
  );
  assert.equal(context.workspacesEnabled(), true);
});

test("open access disables workspaces in prod", () => {
  const context = withEnv({ OPEN_ACCESS: "1" }, () =>
    load("apps/web/lib/workspaces/context.ts", {
      "@/lib/variant": { appVariant: () => "prod", isOpenAccess: () => true, isOpenAccessForRequest: async () => true },
      "next/headers": { cookies: async () => ({ get: () => undefined }) },
      react: { cache: (fn) => fn },
      "@/lib/auth/verified-user": { getVerifiedUser: async () => ({ id: "owner-id" }) },
      "@/lib/workspaces/selection": { WORKSPACE_COOKIE: "workspace", selectMembership: () => null },
    }),
  );
  assert.equal(context.workspacesEnabled(), false);
});

test("activeWorkspaceId throws in prod when no workspace is available", async () => {
  const scoped = load("apps/web/lib/workspaces/scoped.ts", {
    "@/lib/workspaces/context": {
      getWorkspaceContext: async () => ({ enabled: true, accountId: null, workspace: null }),
      getOpenWorkspace: async () => null,
      requireWorkspaceId: async () => {
        throw new Error("workspace context missing");
      },
    },
    "@/lib/workspaces/permissions": { can: () => true },
  });
  await assert.rejects(() => scoped.activeWorkspaceId(), /workspace context missing/);
});

test("live health stays green without touching Supabase", async () => {
  let countCalled = false;
  const route = load("apps/web/app/api/health/route.ts", {
    "@/lib/data/jobs": { deriveQueueHealth: () => ({}), getWorkerProgress: async () => ({}) },
    "@/lib/data/items": {
      countItems: async () => {
        countCalled = true;
        throw new Error("service role forbidden in live");
      },
    },
    "@/lib/supabase/server": {
      supabaseAdmin: () => {
        throw new Error("service role forbidden in live");
      },
    },
    "@/lib/variant": { appVariant: () => "live", isOpenAccessForRequest: async () => false },
  });
  const response = await route.GET();
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(countCalled, false);
});

test("activeWorkspaceId stays null outside prod", async () => {
  const scoped = load("apps/web/lib/workspaces/scoped.ts", {
    "@/lib/workspaces/context": {
      getWorkspaceContext: async () => ({ enabled: false, workspace: null }),
      getOpenWorkspace: async () => null,
      requireWorkspaceId: async () => {
        throw new Error("should not be called");
      },
    },
    "@/lib/workspaces/permissions": { can: () => true },
  });
  assert.equal(await scoped.activeWorkspaceId(), null);
});

test("activeWorkspaceId shares the owner workspace in open access", async () => {
  const scoped = load("apps/web/lib/workspaces/scoped.ts", {
    "@/lib/workspaces/context": {
      getWorkspaceContext: async () => ({ enabled: false, workspace: null }),
      getOpenWorkspace: async () => ({ workspaceId: "ws-shared", ownerId: "owner-id" }),
      requireWorkspaceId: async () => {
        throw new Error("should not be called");
      },
    },
    "@/lib/workspaces/permissions": { can: () => true },
  });
  assert.equal(await scoped.activeWorkspaceId(), "ws-shared");
  assert.deepEqual(await scoped.writeScope(), { workspaceId: "ws-shared", ownerId: "owner-id" });
});
