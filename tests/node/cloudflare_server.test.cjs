// Cloudflare Workers AI (Gemma 4) server adapter, unified SenseNova->Cloudflare
// fallback in server.ts, and server-reported model surfacing. Fully offline:
// global fetch is stubbed per test and env is restored afterwards.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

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
      return loadTs(path.join(WEB, `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const ENV_KEYS = [
  "AI_PROVIDER",
  "SENSENOVA_API_KEY",
  "SENSENOVA_BACKUP_API_KEY",
  "SENSENOVA_MODEL",
  "SENSENOVA_BASE_URL",
  "SENSENOVA_MAX_TOKENS",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_AI_MODEL",
];

function withEnv(overrides, run) {
  const saved = {};
  for (const key of ENV_KEYS) saved[key] = process.env[key];
  for (const key of Object.keys(overrides)) {
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  const savedFetch = globalThis.fetch;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      for (const key of ENV_KEYS) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
      globalThis.fetch = savedFetch;
    });
}

const CLOUDFLARE_ENV = {
  CLOUDFLARE_ACCOUNT_ID: "acct/45 6",
  CLOUDFLARE_API_TOKEN: "cf-token-secret-0123456789abcdef",
  CLOUDFLARE_AI_MODEL: undefined,
};
const CLOUDFLARE_URL =
  "https://api.cloudflare.com/client/v4/accounts/acct%2F45%206/ai/v1/chat/completions";

const cloudflare = loadTs(path.join(WEB, "lib/ai/adapters/cloudflare-server.ts"));
const serverRouter = loadTs(path.join(WEB, "lib/ai/adapters/server.ts"));

test("Cloudflare defaults: Gemma 4 model, key detection, missing credentials fail fast without fetch", () =>
  withEnv(
    { CLOUDFLARE_ACCOUNT_ID: undefined, CLOUDFLARE_API_TOKEN: undefined, CLOUDFLARE_AI_MODEL: undefined },
    async () => {
      assert.equal(cloudflare.DEFAULT_CLOUDFLARE_AI_MODEL, "@cf/google/gemma-4-26b-a4b-it");
      assert.equal(cloudflare.serverCloudflareModel(), "@cf/google/gemma-4-26b-a4b-it");
      assert.equal(cloudflare.hasServerCloudflareKey(), false);

      let fetched = false;
      globalThis.fetch = async () => {
        fetched = true;
        throw new Error("should not call fetch");
      };
      const res = await cloudflare.callServerCloudflare("hello");
      assert.equal(fetched, false);
      assert.equal(res.ok, false);
      assert.equal(res.code, "missing_key");
      assert.equal(res.model, "@cf/google/gemma-4-26b-a4b-it");

      // Account without token (and vice versa) is not a usable key.
      process.env.CLOUDFLARE_ACCOUNT_ID = "acct-only";
      assert.equal(cloudflare.hasServerCloudflareKey(), false);
      delete process.env.CLOUDFLARE_ACCOUNT_ID;
      process.env.CLOUDFLARE_API_TOKEN = "token-only";
      assert.equal(cloudflare.hasServerCloudflareKey(), false);

      const source = fs.readFileSync(path.join(WEB, "lib/ai/adapters/cloudflare-server.ts"), "utf8");
      assert.ok(source.startsWith('import "server-only";'), "adapter must be server-only");
      assert.match(source, /35_000/, "default timeout budget is 35s");
      assert.ok(source.includes("encodeURIComponent(accountId)"), "account id is URL-encoded");
    },
  ));

test("callServerCloudflare posts to the Workers AI endpoint, budgets max_tokens, extracts only content, reports server model", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    assert.equal(cloudflare.hasServerCloudflareKey(), true);
    const seen = [];
    globalThis.fetch = async (url, init) => {
      seen.push({ url, init });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: "gemma-4-server-reported",
          choices: [
            {
              message: {
                role: "assistant",
                content: "  คำตอบจาก Cloudflare  ",
                reasoning_content: "internal reasoning must never surface",
              },
            },
          ],
        }),
      };
    };

    const res = await cloudflare.callServerCloudflare("สวัสดี", { maxOutputTokens: 700 });
    assert.equal(res.ok, true);
    assert.equal(res.text, "คำตอบจาก Cloudflare");
    assert.equal(res.model, "gemma-4-server-reported");
    assert.ok(!res.text.includes("internal reasoning"));
    assert.equal(seen[0].url, CLOUDFLARE_URL);
    assert.equal(seen[0].init.method, "POST");
    assert.equal(seen[0].init.headers.Authorization, "Bearer cf-token-secret-0123456789abcdef");
    const body = JSON.parse(seen[0].init.body);
    assert.equal(body.model, "@cf/google/gemma-4-26b-a4b-it");
    assert.deepEqual(body.messages, [{ role: "user", content: "สวัสดี" }]);
    assert.equal(body.max_tokens, 2800, "max(2048, 700*4)");

    // Floor: small budgets still get at least 2048 tokens; default budget is 1024*4.
    await cloudflare.callServerCloudflare("hi", { maxOutputTokens: 100 });
    assert.equal(JSON.parse(seen[1].init.body).max_tokens, 2048);
    await cloudflare.callServerCloudflare("hi");
    assert.equal(JSON.parse(seen[2].init.body).max_tokens, 4096);

    // Custom env model wins when no per-call model is given.
    process.env.CLOUDFLARE_AI_MODEL = "@cf/meta/custom-model";
    assert.equal(cloudflare.serverCloudflareModel(), "@cf/meta/custom-model");
    await cloudflare.callServerCloudflare("hi");
    assert.equal(JSON.parse(seen[3].init.body).model, "@cf/meta/custom-model");
  }));

test("callServerCloudflare falls back to the requested model and abstains on reasoning-only payloads", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: "plain answer" } }] }),
    });
    const res = await cloudflare.callServerCloudflare("hi", { model: "requested-model" });
    assert.equal(res.ok, true);
    assert.equal(res.model, "requested-model");

    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        model: "gemma-4-server-reported",
        choices: [{ message: { content: "", reasoning_content: "thinking only" } }],
      }),
    });
    const empty = await cloudflare.callServerCloudflare("hi");
    assert.equal(empty.ok, false);
    assert.equal(empty.code, "empty_response");
  }));

test("callServerCloudflare redacts the API token from network errors", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    globalThis.fetch = async () => {
      throw new Error("dial failed with cf-token-secret-0123456789abcdef in header");
    };
    const res = await cloudflare.callServerCloudflare("hi");
    assert.equal(res.ok, false);
    assert.equal(res.code, "network_error");
    assert.ok(!res.message.includes("cf-token-secret"), "token must never leak into errors");
    assert.ok(res.message.includes("[redacted]"));
  }));

test("callServerCloudflare respects an aborted external signal without fetching", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    const controller = new AbortController();
    controller.abort();
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("should not call fetch");
    };
    const res = await cloudflare.callServerCloudflare("hi", { signal: controller.signal });
    assert.equal(fetched, false);
    assert.equal(res.ok, false);
  }));

test("callServerCloudflareStream forwards only delta content and reports the server model", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    const encoder = new TextEncoder();
    const seen = [];
    globalThis.fetch = async (url, init) => {
      seen.push({ url, init });
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'data: {"model":"gemma-stream-reported","choices":[{"delta":{"content":"สวัสดี ","reasoning_content":"hidden"}}]}\n\n',
            ),
          );
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"content":"ชาวโลก"}}]}\n\n'),
          );
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return { ok: true, status: 200, body };
    };
    const deltas = [];
    const res = await cloudflare.callServerCloudflareStream(
      [{ role: "user", content: "hi" }],
      { maxOutputTokens: 100, onDelta: (d) => deltas.push(d) },
    );
    assert.equal(res.ok, true);
    assert.equal(res.text, "สวัสดี ชาวโลก");
    assert.equal(res.model, "gemma-stream-reported");
    assert.deepEqual(deltas, ["สวัสดี ", "ชาวโลก"]);
    const body = JSON.parse(seen[0].init.body);
    assert.equal(body.stream, true);
    assert.equal(body.max_tokens, 2048);
    assert.equal(seen[0].url, CLOUDFLARE_URL);
  }));

test("callServerCloudflareStream abstains when chunks carry only reasoning content", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    const encoder = new TextEncoder();
    globalThis.fetch = async () => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"reasoning_content":"thinking"}}]}\n\n'),
          );
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return { ok: true, status: 200, body };
    };
    let deltaCount = 0;
    const res = await cloudflare.callServerCloudflareStream([{ role: "user", content: "hi" }], {
      onDelta: () => {
        deltaCount += 1;
      },
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, "empty_response");
    assert.equal(deltaCount, 0);
  }));

function sseBody(chunks) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

test("callServerLlm falls back from SenseNova to Cloudflare and reports provider + server model", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const urls = [];
      globalThis.fetch = async (url) => {
        urls.push(url);
        if (url.startsWith("https://token.sensenova.ai/")) return { ok: false, status: 500 };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            model: "gemma-4-server-reported",
            choices: [{ message: { content: "fallback answer" } }],
          }),
        };
      };
      const res = await serverRouter.callServerLlm("hi", { timeoutMs: 55_000 });
      assert.equal(res.ok, true);
      assert.equal(res.text, "fallback answer");
      assert.equal(res.provider, "cloudflare");
      assert.equal(res.model, "gemma-4-server-reported");
      assert.equal(urls.length, 2);
      assert.ok(urls[0].startsWith("https://token.sensenova.ai/v1/chat/completions"));
      assert.equal(urls[1], CLOUDFLARE_URL);
    },
  ));

test("callServerLlmStream falls back from SenseNova to Cloudflare streaming", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const urls = [];
      globalThis.fetch = async (url) => {
        urls.push(url);
        if (url.startsWith("https://token.sensenova.ai/")) return { ok: false, status: 500 };
        return {
          ok: true,
          status: 200,
          body: sseBody([
            'data: {"model":"gemma-stream-reported","choices":[{"delta":{"content":"stream "}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"fallback"}}]}\n\ndata: [DONE]\n\n',
          ]),
        };
      };
      const deltas = [];
      const res = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        timeoutMs: 55_000,
        onDelta: (d) => deltas.push(d),
      });
      assert.equal(res.ok, true);
      assert.equal(res.text, "stream fallback");
      assert.equal(res.provider, "cloudflare");
      assert.equal(res.model, "gemma-stream-reported");
      assert.deepEqual(deltas, ["stream ", "fallback"]);
      assert.equal(urls.length, 2);
    },
  ));

test("callServerLlm never falls back after the caller aborts (non-stream and stream)", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      // Non-stream: abort during the SenseNova attempt blocks the fallback.
      const controller = new AbortController();
      const urls = [];
      globalThis.fetch = async (url) => {
        urls.push(url);
        if (url.startsWith("https://token.sensenova.ai/")) {
          controller.abort();
          return { ok: false, status: 500 };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: "must not be used" } }] }),
        };
      };
      const res = await serverRouter.callServerLlm("hi", { signal: controller.signal });
      assert.equal(res.ok, false);
      assert.equal(res.provider, "sensenova");
      assert.equal(urls.length, 1, "no Cloudflare fetch after abort");

      // Stream: same guard.
      const streamController = new AbortController();
      const streamUrls = [];
      globalThis.fetch = async (url) => {
        streamUrls.push(url);
        if (url.startsWith("https://token.sensenova.ai/")) {
          streamController.abort();
          return { ok: false, status: 500 };
        }
        return {
          ok: true,
          status: 200,
          body: sseBody(['data: {"choices":[{"delta":{"content":"must not be used"}}]}\n\n']),
        };
      };
      const streamRes = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        signal: streamController.signal,
      });
      assert.equal(streamRes.ok, false);
      assert.equal(streamRes.provider, "sensenova");
      assert.equal(streamUrls.length, 1, "no Cloudflare stream after abort");
    },
  ));

test("AI_PROVIDER=gemini is unchanged: Gemini failure never falls back to Cloudflare", () =>
  withEnv(
    {
      AI_PROVIDER: "gemini",
      GEMINI_API_KEY: "AIzaTestGeminiKey1234567890123456",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const urls = [];
      globalThis.fetch = async (url) => {
        urls.push(url);
        return { ok: false, status: 500 };
      };
      const res = await serverRouter.callServerLlm("hi");
      assert.equal(res.ok, false);
      assert.equal(res.provider, "gemini");
      assert.equal(urls.length, 1);
      assert.ok(urls[0].startsWith("https://generativelanguage.googleapis.com/"));

      const streamRes = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }]);
      assert.equal(streamRes.ok, false);
      assert.equal(streamRes.provider, "gemini");
      assert.ok(urls.every((url) => !url.includes("cloudflare.com")), "Cloudflare must not be called for Gemini");
    },
  ));

test("when both SenseNova and Cloudflare fail, the SenseNova failure is returned", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const urls = [];
      globalThis.fetch = async (url) => {
        urls.push(url);
        return { ok: false, status: 500 };
      };
      const res = await serverRouter.callServerLlm("hi");
      assert.equal(res.ok, false);
      assert.equal(res.provider, "sensenova");
      assert.equal(res.code, "provider_error");
      assert.equal(urls.length, 2, "Cloudflare was attempted before giving up");

      // Without Cloudflare credentials there is no fallback attempt.
      delete process.env.CLOUDFLARE_API_TOKEN;
      urls.length = 0;
      const noFallback = await serverRouter.callServerLlm("hi");
      assert.equal(noFallback.ok, false);
      assert.equal(noFallback.provider, "sensenova");
      assert.equal(urls.length, 1);
    },
  ));

test("server router caps the Cloudflare fallback timeout at 35s and supports explicit AI_PROVIDER=cloudflare", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    const source = fs.readFileSync(path.join(WEB, "lib/ai/adapters/server.ts"), "utf8");
    assert.ok(
      source.includes("Math.min(options.timeoutMs ?? 35_000, 35_000)"),
      "fallback timeout is capped at 35s",
    );
    assert.ok(source.includes('provider: "cloudflare"'), "fallback reports the cloudflare provider");

    process.env.AI_PROVIDER = "cloudflare";
    assert.deepEqual(serverRouter.describeServerLlm(), {
      provider: "cloudflare",
      model: "@cf/google/gemma-4-26b-a4b-it",
      configured: true,
    });
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: "direct cloudflare" } }] }),
    });
    const res = await serverRouter.callServerLlm("hi");
    assert.equal(res.ok, true);
    assert.equal(res.provider, "cloudflare");
    assert.equal(res.model, "@cf/google/gemma-4-26b-a4b-it");
  }));
