const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadAdapter() {
  const filename = path.join(WEB, "lib/ai/adapters/sensenova-server.ts");
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => (id === "server-only" ? {} : require(id));
  loaded._compile(compiled, filename);
  return loaded.exports;
}

async function withFetch(fetchImpl, run) {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.SENSENOVA_API_KEY;
  globalThis.fetch = fetchImpl;
  process.env.SENSENOVA_API_KEY = "test-key";
  try {
    await run();
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.SENSENOVA_API_KEY;
    else process.env.SENSENOVA_API_KEY = previousKey;
  }
}

test("SenseNova non-streaming results include token usage when provided", async () => {
  const adapter = loadAdapter();
  await withFetch(
    async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '{"ok":true}' } }],
        usage: { prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 },
      }),
    }),
    async () => {
      const result = await adapter.callServerSenseNova("hello");
      assert.equal(result.ok, true);
      assert.deepEqual(result.usage, { promptTokens: 10, completionTokens: 4, totalTokens: 14 });
    },
  );
});

test("SenseNova streaming results capture usage from the final SSE payload", async () => {
  const adapter = loadAdapter();
  await withFetch(
    async () => {
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[{"delta":{"content":"hello"}}]}\n\n',
            ),
          );
          controller.enqueue(
            encoder.encode(
              'data: {"choices":[],"usage":{"prompt_tokens":8,"completion_tokens":2,"total_tokens":10}}\n\n',
            ),
          );
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return { ok: true, status: 200, body };
    },
    async () => {
      const result = await adapter.callServerSenseNovaStream([
        { role: "user", content: "hello" },
      ]);
      assert.equal(result.ok, true);
      assert.equal(result.text, "hello");
      assert.deepEqual(result.usage, { promptTokens: 8, completionTokens: 2, totalTokens: 10 });
    },
  );
});
