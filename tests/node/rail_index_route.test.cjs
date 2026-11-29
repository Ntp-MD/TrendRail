const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadRoute(variant, calls) {
  const filename = path.join(WEB, "app/api/rail/index/route.ts");
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (id === "@/lib/variant-core") return { appVariant: () => variant };
    if (id === "@/lib/rail/index-worker") {
      return {
        RAIL_INDEX_BATCH_LIMIT: 10,
        processRailIndexBatch: async (limit) => {
          calls.push(limit);
          return { processed: 2, failed: 0, remaining: 3 };
        },
      };
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

async function withSecret(secret, run) {
  const previous = process.env.RAIL_INDEX_SECRET;
  process.env.RAIL_INDEX_SECRET = secret;
  try {
    await run();
  } finally {
    if (previous === undefined) delete process.env.RAIL_INDEX_SECRET;
    else process.env.RAIL_INDEX_SECRET = previous;
  }
}

test("maintenance route authorizes prod and returns batch counts", async () => {
  const calls = [];
  const route = loadRoute("prod", calls);
  await withSecret("test-index-secret", async () => {
    const response = await route.GET(
      new Request("http://localhost/api/rail/index", {
        headers: { Authorization: "Bearer test-index-secret" },
      }),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { processed: 2, failed: 0, remaining: 3 });
    assert.deepEqual(calls, [10]);
  });
});

test("maintenance route denies wrong secrets and non-prod variants", async () => {
  const calls = [];
  const prod = loadRoute("prod", calls);
  await withSecret("test-index-secret", async () => {
    const missing = await prod.GET(new Request("http://localhost/api/rail/index"));
    const wrong = await prod.GET(
      new Request("http://localhost/api/rail/index", {
        headers: { Authorization: "Bearer wrong" },
      }),
    );
    assert.equal(missing.status, 403);
    assert.equal(wrong.status, 403);
  });
  for (const variant of ["mockup", "live"]) {
    const route = loadRoute(variant, calls);
    await withSecret("test-index-secret", async () => {
      const response = await route.GET(
        new Request("http://localhost/api/rail/index", {
          headers: { Authorization: "Bearer test-index-secret" },
        }),
      );
      assert.equal(response.status, 403);
    });
  }
  assert.deepEqual(calls, []);
});
