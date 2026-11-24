// Integration server actions + connection testing: fixtures and a mocked module graph only.
// No Supabase, no real network, no secrets on disk. Identity/workspace come from scripted mocks.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");

/** Transpile a local TS module (and its local imports) with alias/mock hooks. */
function loadTs(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      return loadTs(path.resolve(WEB, `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

/** Script the authenticated context + the Task 3 data layer and capture every call. */
function harness({ userId = "user-1", workspaceId = "ws-1" } = {}) {
  const calls = {
    revalidated: [],
    verifiedUser: 0,
    workspace: 0,
    createSetupRequest: [],
    saveCredential: [],
    setSourceEnabled: [],
    testProviderConnection: [],
  };
  const mocks = {
    "next/cache": { revalidatePath: (path) => calls.revalidated.push(path) },
    "@/lib/variant": { assertWritable() {} },
    "@/lib/auth/verified-user": {
      getVerifiedUser: async () => {
        calls.verifiedUser += 1;
        return { id: userId, email: "owner@example.com", name: "Owner" };
      },
    },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async (permission) => assert.equal(permission, "sources.manage"),
      activeWorkspaceId: async () => {
        calls.workspace += 1;
        return workspaceId;
      },
    },
    "@/lib/integrations/settings": {
      createSetupRequest: async (input) => {
        calls.createSetupRequest.push(input);
        return "req-1";
      },
      saveCredential: async (input) => {
        calls.saveCredential.push(input);
      },
      setSourceEnabled: async (input) => {
        calls.setSourceEnabled.push(input);
      },
    },
    "@/lib/integrations/test-connection": {
      testProviderConnection: async (...args) => {
        calls.testProviderConnection.push(args);
        return { ok: true, message: "Connection successful" };
      },
    },
  };
  const actions = loadTs(path.resolve(WEB, "app/live/(shell)/sources/actions.ts"), mocks);
  return { actions, calls };
}

function loadConnection() {
  return loadTs(path.resolve(WEB, "lib/integrations/test-connection.ts"), {});
}

/** Swap in a fetch stub for one test, always restoring the global. */
async function withFetch(stub, fn) {
  const original = global.fetch;
  global.fetch = stub;
  try {
    return await fn();
  } finally {
    global.fetch = original;
  }
}

/* ---------------------------------- actions --------------------------------- */

test("requestOpenBrowser stamps verified user and active workspace from the session", async () => {
  const { actions, calls } = harness();

  assert.equal(await actions.requestOpenBrowser("tiktok"), "req-1");
  assert.equal(calls.verifiedUser, 1);
  assert.equal(calls.workspace, 1);
  assert.deepEqual(calls.createSetupRequest, [
    { workspaceId: "ws-1", userId: "user-1", sourceId: "tiktok" },
  ]);
});

test("saveIntegrationKey stamps workspace and passes the key to saveCredential", async () => {
  const { actions, calls } = harness();

  await actions.saveIntegrationKey("S01", "sk-test-1234567890");
  assert.equal(calls.verifiedUser, 1);
  assert.equal(calls.workspace, 1);
  assert.deepEqual(calls.saveCredential, [
    { workspaceId: "ws-1", sourceId: "S01", key: "sk-test-1234567890" },
  ]);
});

test("toggleSource stamps workspace and passes only the enable flag", async () => {
  const { actions, calls } = harness();

  await actions.toggleSource("youtube", false);
  assert.deepEqual(calls.revalidated, ["/live", "/live/sources"]);
  assert.equal(calls.verifiedUser, 1);
  assert.equal(calls.workspace, 1);
  assert.deepEqual(calls.setSourceEnabled, [
    { workspaceId: "ws-1", sourceId: "youtube", enabled: false },
  ]);
});

test("requestTestConnection returns the in-process result and writes no request row", async () => {
  const { actions, calls } = harness();

  const result = await actions.requestTestConnection("S01", "sk-test-1234567890");
  assert.deepEqual(result, { ok: true, message: "Connection successful" });
  assert.equal(calls.verifiedUser, 1);
  assert.equal(calls.workspace, 1);
  assert.deepEqual(calls.testProviderConnection, [["S01", "sk-test-1234567890", "api"]]);
  assert.equal(calls.createSetupRequest.length, 0, "test connection must not poll/queue a request");
});

test("every action fails closed without a workspace membership", async () => {
  const invokes = [
    ["requestOpenBrowser", ["tiktok"]],
    ["requestTestConnection", ["S01", "sk-test-1234567890"]],
    ["saveIntegrationKey", ["S01", "sk-test-1234567890"]],
    ["toggleSource", ["youtube", false]],
  ];
  for (const [name, args] of invokes) {
    const { actions, calls } = harness({ workspaceId: null });
    await assert.rejects(() => actions[name](...args), /workspace membership/);
    assert.equal(calls.createSetupRequest.length, 0, `${name} wrote a request`);
    assert.equal(calls.saveCredential.length, 0, `${name} saved a credential`);
    assert.equal(calls.setSourceEnabled.length, 0, `${name} toggled a source`);
    assert.equal(calls.testProviderConnection.length, 0, `${name} tested a connection`);
  }
});

test("every action fails closed without a verified user", async () => {
  const invokes = [
    ["requestOpenBrowser", ["tiktok"]],
    ["requestTestConnection", ["S01", "sk-test-1234567890"]],
    ["saveIntegrationKey", ["S01", "sk-test-1234567890"]],
    ["toggleSource", ["youtube", false]],
  ];
  for (const [name, args] of invokes) {
    const { actions, calls } = harness({ userId: null });
    await assert.rejects(() => actions[name](...args), /workspace membership/);
    assert.equal(calls.createSetupRequest.length, 0, `${name} wrote a request`);
    assert.equal(calls.saveCredential.length, 0, `${name} saved a credential`);
    assert.equal(calls.setSourceEnabled.length, 0, `${name} toggled a source`);
    assert.equal(calls.testProviderConnection.length, 0, `${name} tested a connection`);
  }
});

/* ---------------------------- testProviderConnection -------------------------- */

test("format mode validates key shape offline and never claims a real connection", async () => {
  const { testProviderConnection } = loadConnection();
  let fetched = 0;

  await withFetch(
    async () => {
      fetched += 1;
      throw new Error("no network call expected in format mode");
    },
    async () => {
      const short = await testProviderConnection("S01b", "xyz789", "format");
      assert.equal(short.ok, false);
      assert.match(short.message, /16/);
      assert.ok(!short.message.includes("xyz789"), "the key was echoed in the message");

      const valid = await testProviderConnection("S01b", "abcdefghijklmnop", "format");
      assert.equal(valid.ok, false, "a key-shape pass is not a connection success");
      assert.match(valid.message, /awaiting collector/i);
      assert.ok(!valid.message.includes("abcdefghijklmnop"), "the key was echoed in the message");
    },
  );
  assert.equal(fetched, 0, "format mode made a network call");
});

test("api mode calls the source endpoint with the key as a header and returns a short result", async () => {
  const { testProviderConnection } = loadConnection();
  const key = "sk-live-secret-1234567890";
  let call;

  await withFetch(
    async (url, options) => {
      call = { url, options };
      return { ok: true, status: 200 };
    },
    async () => {
      const result = await testProviderConnection("S01", key, "api");
      assert.deepEqual(result, { ok: true, message: "Connection successful" });
      assert.ok(!result.message.includes(key), "the key was echoed in the result");
    },
  );

  assert.equal(call.url, "https://api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=bsky.app");
  assert.equal(call.options.method, "GET");
  assert.equal(call.options.headers.Authorization, `Bearer ${key}`);
});

test("api mode reports a rejected key and has no endpoint for an unknown source", async () => {
  const { testProviderConnection } = loadConnection();
  let fetched = 0;

  await withFetch(
    async () => {
      fetched += 1;
      return { ok: false, status: 401 };
    },
    async () => {
      const rejected = await testProviderConnection("S01", "bad-key-1234567890", "api");
      assert.equal(rejected.ok, false);
      assert.match(rejected.message, /401/);
      assert.ok(!rejected.message.includes("bad-key-1234567890"));

      const missing = await testProviderConnection("NOPE", "bad-key-1234567890", "api");
      assert.equal(missing.ok, false);
      assert.match(missing.message, /no test endpoint/i);
    },
  );
  assert.equal(fetched, 1, "an unknown source must not call the network");
});

test("only S01 has a real api test; per-instance and public sources are format-only", async () => {
  const { testProviderConnection } = loadConnection();
  const calls = [];

  await withFetch(
    async (url, options) => {
      calls.push({ url, auth: options.headers.Authorization });
      return { ok: true, status: 200 };
    },
    async () => {
      // S05 needs the user's own instance; S09/S10 are unauthenticated public
      // endpoints. None may report a connection success from any key.
      for (const sourceId of ["S05", "S09", "S10"]) {
        const result = await testProviderConnection(sourceId, "test-key-1234567890", "format");
        assert.equal(result.ok, false, `${sourceId} falsely reported a connection success`);
        assert.match(result.message, /awaiting collector/i);
      }
      const real = await testProviderConnection("S01", "test-key-1234567890", "api");
      assert.equal(real.ok, true);
    },
  );

  assert.equal(calls.length, 1, "only the one real endpoint may call the network");
  assert.match(calls[0].url, /^https:\/\/api\.bsky\.app\//);
  assert.match(calls[0].auth, /test-key-1234567890/, "the key must be sent as a header");
});

test("requestTestConnection uses the descriptor mode so format sources cannot fake success", async () => {
  const { actions, calls } = harness();
  // The harness returns a canned success, so assert the mode handed to the tester
  // comes from SETUP_HELP rather than a client-supplied value.
  await actions.requestTestConnection("S09", "test-key-1234567890");
  assert.deepEqual(calls.testProviderConnection, [["S09", "test-key-1234567890", "format"]]);
});
