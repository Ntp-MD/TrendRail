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
  "CLOUDFLARE_FAST_AI_MODEL",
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
  CLOUDFLARE_FAST_AI_MODEL: undefined,
};
const FAST_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const GEMMA_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const CLOUDFLARE_URL =
  "https://api.cloudflare.com/client/v4/accounts/acct%2F45%206/ai/v1/chat/completions";

const cloudflare = loadTs(path.join(WEB, "lib/ai/adapters/cloudflare-server.ts"));
const serverRouter = loadTs(path.join(WEB, "lib/ai/adapters/server.ts"));

test("Cloudflare defaults: Gemma 4 model, key detection, missing credentials fail fast without fetch", () =>
  withEnv(
    {
      CLOUDFLARE_ACCOUNT_ID: undefined,
      CLOUDFLARE_API_TOKEN: undefined,
      CLOUDFLARE_AI_MODEL: undefined,
      CLOUDFLARE_FAST_AI_MODEL: undefined,
    },
    async () => {
      assert.equal(cloudflare.DEFAULT_CLOUDFLARE_AI_MODEL, "@cf/google/gemma-4-26b-a4b-it");
      assert.equal(cloudflare.DEFAULT_CLOUDFLARE_FAST_MODEL, FAST_MODEL);
      assert.equal(cloudflare.serverCloudflareModel(), "@cf/google/gemma-4-26b-a4b-it");
      assert.equal(cloudflare.serverCloudflareFastModel(), FAST_MODEL);
      // Fast model env override is trimmed, and blank falls back to the default.
      process.env.CLOUDFLARE_FAST_AI_MODEL = "  @cf/meta/custom-fast  ";
      assert.equal(cloudflare.serverCloudflareFastModel(), "@cf/meta/custom-fast");
      process.env.CLOUDFLARE_FAST_AI_MODEL = "   ";
      assert.equal(cloudflare.serverCloudflareFastModel(), FAST_MODEL);
      delete process.env.CLOUDFLARE_FAST_AI_MODEL;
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

      const lowRes = await cloudflare.callServerCloudflare("hello", { reasoningEffort: "low" });
      assert.equal(lowRes.ok, false);
      assert.equal(lowRes.model, FAST_MODEL, "low effort resolves to the fast model even when missing keys fail fast");
      assert.equal(fetched, false);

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
      source.includes("Math.min(35_000, Math.max(15_000, budgetMs - elapsed))"),
      "fallback timeout is capped at 35s and floored at 15s of the shared budget",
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

test("fast mode (low) hits Cloudflare fast model first and never calls SenseNova on success; high/omitted keep SenseNova primary", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const originalTimeout = AbortSignal.timeout;
      const timeouts = [];
      const calls = [];
      try {
        AbortSignal.timeout = (ms) => {
          timeouts.push(ms);
          return originalTimeout(ms);
        };
        globalThis.fetch = async (url, init) => {
          calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
          if (url.startsWith("https://token.sensenova.ai/")) return { ok: false, status: 500 };
          return {
            ok: true,
            status: 200,
            json: async () => ({
              model: "gemma-4-server-reported",
              choices: [{ message: { content: "fast fallback" } }],
            }),
          };
        };
        const res = await serverRouter.callServerLlm("hi", {
          reasoningEffort: "low",
          timeoutMs: 25_000,
          maxOutputTokens: 700,
        });
        assert.equal(res.ok, true);
        assert.equal(res.provider, "cloudflare");
        assert.equal(res.text, "fast fallback");
        assert.equal(calls.length, 1, "low mode succeeds on Cloudflare first without calling SenseNova");
        assert.equal(calls[0].url, CLOUDFLARE_URL, "low mode hits Cloudflare first when configured");
        assert.equal(timeouts.length, 1);
        assert.equal(timeouts[0], 15_000, "low mode caps the Cloudflare-first attempt at min(budget, 15s)");
        const cfBody = calls.find((c) => c.url === CLOUDFLARE_URL).body;
        assert.equal(cfBody.max_tokens, 1400, "low effort is forwarded to Cloudflare (700*2)");
        assert.equal(cfBody.model, FAST_MODEL, "low mode uses the fast model, not Gemma 4");
        timeouts.length = 0;
        calls.length = 0;
        const res2 = await serverRouter.callServerLlm("hi", {
          reasoningEffort: "low",
          timeoutMs: 55_000,
          maxOutputTokens: 700,
        });
        assert.equal(res2.ok, true);
        assert.equal(res2.provider, "cloudflare");
        assert.equal(calls.length, 1, "low mode still hits Cloudflare first at a 55s budget");
        assert.equal(timeouts.length, 1);
        assert.equal(timeouts[0], 15_000, "Cloudflare-first attempt is capped at 15s even with a 55s budget");
        timeouts.length = 0;
        calls.length = 0;
        const res3 = await serverRouter.callServerLlm("hi", { timeoutMs: 25_000 });
        assert.equal(res3.ok, true);
        assert.equal(res3.provider, "cloudflare");
        assert.equal(calls.length, 2, "omitted effort keeps SenseNova primary -> Cloudflare fallback");
        assert.ok(calls[0].url.startsWith("https://token.sensenova.ai/"), "omitted effort calls SenseNova first");
        assert.equal(calls[1].url, CLOUDFLARE_URL);
        assert.equal(calls[1].body.model, GEMMA_MODEL, "omitted effort fallback uses Gemma 4, not the fast model");
        assert.equal(timeouts[0], 25_000, "non-low primary timeout is unchanged");
        assert.ok(
          timeouts[1] >= 15_000 && timeouts[1] <= 25_000,
          `non-low fallback timeout ${timeouts[1]} shares the 25s budget instead of a fresh 35s`,
        );
        timeouts.length = 0;
        calls.length = 0;
        const resHigh = await serverRouter.callServerLlm("hi", {
          reasoningEffort: "high",
          timeoutMs: 25_000,
          maxOutputTokens: 700,
        });
        assert.equal(resHigh.ok, true);
        assert.equal(resHigh.provider, "cloudflare");
        assert.equal(calls.length, 2, "high effort keeps SenseNova primary -> Cloudflare fallback");
        assert.ok(calls[0].url.startsWith("https://token.sensenova.ai/"), "high effort calls SenseNova first");
        assert.equal(calls[0].body.reasoning_effort, "high");
        assert.equal(calls[1].url, CLOUDFLARE_URL);
        assert.equal(calls[1].body.model, GEMMA_MODEL, "high effort fallback uses Gemma 4, not the fast model");
        assert.equal(timeouts[0], 25_000, "high effort primary timeout is unchanged");
      } finally {
        AbortSignal.timeout = originalTimeout;
      }
      const source = fs.readFileSync(path.join(WEB, "lib/ai/adapters/server.ts"), "utf8");
      assert.ok(source.includes("const startedAt = Date.now();"));
      assert.ok(source.includes("const budgetMs = options.timeoutMs ?? 55_000;"));
      assert.ok(
        source.includes("Math.min(budgetMs, 15_000)"),
        "low mode tries Cloudflare first with timeoutMs min(budgetMs, 15s)",
      );
      assert.ok(
        source.includes("Math.max(10_000, budgetMs - elapsed)"),
        "low mode SenseNova fallback gets max(10s, budgetMs - elapsed)",
      );
      assert.ok(
        source.includes('reasoningEffort: "low"'),
        "low mode forwards reasoningEffort low to the Cloudflare-first attempt",
      );
      assert.ok(
        source.includes("Math.min(35_000, Math.max(15_000, budgetMs - elapsed))"),
        "non-low fallback gets min(35s, max(15s, budgetMs - elapsed))",
      );
      assert.ok(source.includes("reasoningEffort: options.reasoningEffort"));
    },
  ));

test("low effort falls back to SenseNova when Cloudflare fails, and returns the SenseNova failure when both fail", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const originalTimeout = AbortSignal.timeout;
      const timeouts = [];
      const calls = [];
      try {
        AbortSignal.timeout = (ms) => {
          timeouts.push(ms);
          return originalTimeout(ms);
        };
        globalThis.fetch = async (url, init) => {
          calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
          if (url === CLOUDFLARE_URL) return { ok: false, status: 500 };
          return {
            ok: true,
            status: 200,
            json: async () => ({
              model: "sensenova-reported",
              choices: [{ message: { content: "sensenova fallback answer" } }],
            }),
          };
        };
        const res = await serverRouter.callServerLlm("hi", {
          reasoningEffort: "low",
          timeoutMs: 25_000,
          maxOutputTokens: 700,
          responseMimeType: null,
        });
        assert.equal(res.ok, true);
        assert.equal(res.provider, "sensenova", "low falls back to SenseNova when Cloudflare fails");
        assert.equal(res.text, "sensenova fallback answer");
        assert.equal(res.model, "sensenova-reported");
        assert.equal(calls.length, 2);
        assert.equal(calls[0].url, CLOUDFLARE_URL, "Cloudflare is attempted first in low mode");
        assert.equal(calls[0].body.model, FAST_MODEL, "the Cloudflare-first attempt uses the fast model");
        assert.ok(calls[1].url.startsWith("https://token.sensenova.ai/"));
        assert.equal(calls[1].body.reasoning_effort, "low", "SenseNova fallback keeps low effort");
        assert.equal(timeouts[0], 15_000, "Cloudflare-first timeout is min(budget, 15s)");
        assert.ok(
          timeouts[1] >= 20_000 && timeouts[1] <= 25_000,
          `SenseNova fallback timeout ${timeouts[1]} is max(10s, budget - elapsed) within the 25s budget`,
        );

        timeouts.length = 0;
        calls.length = 0;
        globalThis.fetch = async (url, init) => {
          calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
          return { ok: false, status: 500 };
        };
        const bothFail = await serverRouter.callServerLlm("hi", {
          reasoningEffort: "low",
          timeoutMs: 25_000,
        });
        assert.equal(bothFail.ok, false);
        assert.equal(bothFail.provider, "sensenova", "both-fail returns the SenseNova fallback failure");
        assert.equal(bothFail.code, "provider_error");
        assert.equal(calls.length, 2, "Cloudflare first, then SenseNova, attempted");
        assert.equal(calls[0].url, CLOUDFLARE_URL);
        assert.ok(calls[1].url.startsWith("https://token.sensenova.ai/"));
      } finally {
        AbortSignal.timeout = originalTimeout;
      }
    },
  ));

test("low effort never falls back to SenseNova after caller abort (non-stream and stream)", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const controller = new AbortController();
      const urls = [];
      globalThis.fetch = async (url) => {
        urls.push(url);
        if (url === CLOUDFLARE_URL) {
          controller.abort();
          return { ok: false, status: 500 };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: "must not be used" } }] }),
        };
      };
      const res = await serverRouter.callServerLlm("hi", {
        reasoningEffort: "low",
        signal: controller.signal,
      });
      assert.equal(res.ok, false);
      assert.equal(res.provider, "cloudflare", "aborted low attempt returns the Cloudflare failure");
      assert.equal(urls.length, 1, "no SenseNova fetch after abort");
      assert.equal(urls[0], CLOUDFLARE_URL);

      const streamController = new AbortController();
      const streamUrls = [];
      globalThis.fetch = async (url) => {
        streamUrls.push(url);
        if (url === CLOUDFLARE_URL) {
          streamController.abort();
          return { ok: false, status: 500 };
        }
        return {
          ok: true,
          status: 200,
          body: sseBody(['data: {"choices":[{"delta":{"content":"must not be used"}}]}\n\n']),
        };
      };
      const streamDeltas = [];
      const streamRes = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        reasoningEffort: "low",
        signal: streamController.signal,
        onDelta: (d) => streamDeltas.push(d),
      });
      assert.equal(streamRes.ok, false);
      assert.equal(streamRes.provider, "cloudflare", "aborted low stream returns the Cloudflare failure");
      assert.deepEqual(streamDeltas, []);
      assert.equal(streamUrls.length, 1, "no SenseNova stream after abort");
      assert.equal(streamUrls[0], CLOUDFLARE_URL);
    },
  ));

test("callServerLlmStream low tries Cloudflare fast first, falls back at zero deltas, never after a delta", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      // Cloudflare fast stream succeeds first; SenseNova is never called.
      const calls = [];
      globalThis.fetch = async (url, init) => {
        calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
        return {
          ok: true,
          status: 200,
          body: sseBody([
            'data: {"model":"fast-stream-reported","choices":[{"delta":{"content":"fast "}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"stream"}}]}\n\ndata: [DONE]\n\n',
          ]),
        };
      };
      const deltas = [];
      const res = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        reasoningEffort: "low",
        timeoutMs: 25_000,
        maxOutputTokens: 700,
        onDelta: (d) => deltas.push(d),
      });
      assert.equal(res.ok, true);
      assert.equal(res.provider, "cloudflare");
      assert.equal(res.text, "fast stream");
      assert.equal(res.model, "fast-stream-reported");
      assert.deepEqual(deltas, ["fast ", "stream"]);
      assert.equal(calls.length, 1, "low stream succeeds on Cloudflare first without calling SenseNova");
      assert.equal(calls[0].url, CLOUDFLARE_URL);
      assert.equal(calls[0].body.model, FAST_MODEL, "low stream uses the fast model");
      assert.equal(calls[0].body.stream, true);

      // Cloudflare fails at zero deltas -> SenseNova stream fallback.
      const fallbackCalls = [];
      globalThis.fetch = async (url, init) => {
        fallbackCalls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
        if (url === CLOUDFLARE_URL) return { ok: false, status: 500 };
        return {
          ok: true,
          status: 200,
          body: sseBody([
            'data: {"model":"sensenova-stream-reported","choices":[{"delta":{"content":"sense "}}]}\n\n',
            'data: {"choices":[{"delta":{"content":"fallback"}}]}\n\ndata: [DONE]\n\n',
          ]),
        };
      };
      const fallbackDeltas = [];
      const fallbackRes = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        reasoningEffort: "low",
        timeoutMs: 25_000,
        maxOutputTokens: 700,
        onDelta: (d) => fallbackDeltas.push(d),
      });
      assert.equal(fallbackRes.ok, true);
      assert.equal(fallbackRes.provider, "sensenova", "low stream falls back to SenseNova at zero deltas");
      assert.equal(fallbackRes.text, "sense fallback");
      assert.deepEqual(fallbackDeltas, ["sense ", "fallback"]);
      assert.equal(fallbackCalls.length, 2);
      assert.equal(fallbackCalls[0].url, CLOUDFLARE_URL, "Cloudflare stream is attempted first");
      assert.equal(fallbackCalls[0].body.model, FAST_MODEL);
      assert.ok(fallbackCalls[1].url.startsWith("https://token.sensenova.ai/"));
      assert.equal(fallbackCalls[1].body.reasoning_effort, "low", "SenseNova stream fallback keeps low effort");

      // Cloudflare emits a delta then fails -> no SenseNova fallback.
      const encoder = new TextEncoder();
      const emitterUrls = [];
      globalThis.fetch = async (url) => {
        emitterUrls.push(url);
        let pulled = 0;
        const body = new ReadableStream({
          pull(streamController) {
            pulled += 1;
            if (pulled === 1) {
              streamController.enqueue(
                encoder.encode('data: {"choices":[{"delta":{"content":"partial "}}]}\n\n'),
              );
            } else {
              streamController.error(new Error("stream boom"));
            }
          },
        });
        return { ok: true, status: 200, body };
      };
      const partialDeltas = [];
      const partialRes = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        reasoningEffort: "low",
        timeoutMs: 25_000,
        onDelta: (d) => partialDeltas.push(d),
      });
      assert.equal(partialRes.ok, false);
      assert.equal(partialRes.provider, "cloudflare", "emitted-delta failure returns the Cloudflare failure");
      assert.deepEqual(partialDeltas, ["partial "]);
      assert.equal(emitterUrls.length, 1, "no SenseNova fetch once a Cloudflare delta was emitted");
      assert.equal(emitterUrls[0], CLOUDFLARE_URL);
    },
  ));

test("callServerLlmStream high keeps SenseNova primary: never falls back after a delta, still falls back at zero deltas to Gemma 4", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      SENSENOVA_BACKUP_API_KEY: undefined,
      ...CLOUDFLARE_ENV,
    },
    async () => {
      const encoder = new TextEncoder();
      const urls = [];
      globalThis.fetch = async (url) => {
        urls.push(url);
        if (url.startsWith("https://token.sensenova.ai/")) {
          let pulled = 0;
          const body = new ReadableStream({
            pull(controller) {
              pulled += 1;
              if (pulled === 1) {
                controller.enqueue(
                  encoder.encode('data: {"choices":[{"delta":{"content":"partial "}}]}\n\n'),
                );
              } else {
                controller.error(new Error("stream boom"));
              }
            },
          });
          return { ok: true, status: 200, body };
        }
        return {
          ok: true,
          status: 200,
          body: sseBody(['data: {"choices":[{"delta":{"content":"must not be used"}}]}\n\n']),
        };
      };
      const deltas = [];
      const res = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        reasoningEffort: "high",
        timeoutMs: 25_000,
        onDelta: (d) => deltas.push(d),
      });
      assert.equal(res.ok, false);
      assert.equal(res.provider, "sensenova");
      assert.deepEqual(deltas, ["partial "]);
      assert.equal(urls.length, 1, "no Cloudflare fetch once a delta was emitted");
      assert.ok(urls[0].startsWith("https://token.sensenova.ai/"), "high effort calls SenseNova first");

      const calls = [];
      globalThis.fetch = async (url, init) => {
        calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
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
      const fallbackDeltas = [];
      const fallbackRes = await serverRouter.callServerLlmStream([{ role: "user", content: "hi" }], {
        reasoningEffort: "high",
        timeoutMs: 25_000,
        maxOutputTokens: 700,
        onDelta: (d) => fallbackDeltas.push(d),
      });
      assert.equal(fallbackRes.ok, true);
      assert.equal(fallbackRes.provider, "cloudflare");
      assert.deepEqual(fallbackDeltas, ["stream ", "fallback"]);
      assert.equal(calls.length, 2);
      assert.ok(calls[0].url.startsWith("https://token.sensenova.ai/"), "high effort calls SenseNova first");
      assert.equal(
        calls.find((c) => c.url === CLOUDFLARE_URL).body.max_tokens,
        2800,
        "high effort streaming fallback keeps the 2048-floor budget (700*4)",
      );
      assert.equal(
        calls.find((c) => c.url === CLOUDFLARE_URL).body.model,
        GEMMA_MODEL,
        "high effort streaming fallback uses Gemma 4, not the fast model",
      );
    },
  ));

test("Cloudflare low reasoningEffort caps max_tokens while omitted/medium keeps the 2048-floor budget", () =>
  withEnv(CLOUDFLARE_ENV, async () => {
    const seen = [];
    globalThis.fetch = async (url, init) => {
      seen.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "ok" } }] }),
      };
    };
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "low", maxOutputTokens: 700 });
    assert.equal(seen.at(-1).max_tokens, 1400, "low: max(1024, min(1500, 700*2))");
    assert.equal(seen.at(-1).model, FAST_MODEL, "low effort uses the fast model");
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "low" });
    assert.equal(seen.at(-1).max_tokens, 1400, "low default: max(1024, min(1500, 700*2))");
    assert.equal(seen.at(-1).model, FAST_MODEL);
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "low", maxOutputTokens: 100 });
    assert.equal(seen.at(-1).max_tokens, 1024, "low floor is 1024");
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "low", maxOutputTokens: 5000 });
    assert.equal(seen.at(-1).max_tokens, 1500, "low cap is 1500");
    // Explicit per-call model wins over the effort-based default, even for low.
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "low", model: "explicit-model" });
    assert.equal(seen.at(-1).model, "explicit-model", "explicit model wins over the fast default");
    // Fast model env override applies to low effort only.
    process.env.CLOUDFLARE_FAST_AI_MODEL = "@cf/meta/env-fast";
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "low" });
    assert.equal(seen.at(-1).model, "@cf/meta/env-fast", "CLOUDFLARE_FAST_AI_MODEL overrides the fast default");
    delete process.env.CLOUDFLARE_FAST_AI_MODEL;
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "high", maxOutputTokens: 700 });
    assert.equal(seen.at(-1).max_tokens, 2800, "high unchanged: max(2048, 700*4)");
    assert.equal(seen.at(-1).model, GEMMA_MODEL, "high effort keeps the Gemma 4 model");
    await cloudflare.callServerCloudflare("hi", { reasoningEffort: "medium", maxOutputTokens: 700 });
    assert.equal(seen.at(-1).max_tokens, 2800, "medium unchanged: max(2048, 700*4)");
    assert.equal(seen.at(-1).model, GEMMA_MODEL, "medium effort keeps the Gemma 4 model");
    await cloudflare.callServerCloudflare("hi", { maxOutputTokens: 700 });
    assert.equal(seen.at(-1).max_tokens, 2800, "omitted effort unchanged");
    assert.equal(seen.at(-1).model, GEMMA_MODEL, "omitted effort keeps the Gemma 4 model");
    await cloudflare.callServerCloudflare("hi");
    assert.equal(seen.at(-1).max_tokens, 4096, "omitted effort keeps the 1024*4 default");
    seen.length = 0;
    globalThis.fetch = async (url, init) => {
      seen.push(JSON.parse(init.body));
      return {
        ok: true,
        status: 200,
        body: sseBody(['data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n']),
      };
    };
    const streamRes = await cloudflare.callServerCloudflareStream(
      [{ role: "user", content: "hi" }],
      { reasoningEffort: "low", maxOutputTokens: 700, onDelta: () => {} },
    );
    assert.equal(streamRes.ok, true);
    assert.equal(seen[0].max_tokens, 1400, "stream low cap matches the non-stream cap");
    assert.equal(seen[0].model, FAST_MODEL, "stream low effort uses the fast model");
    const highStreamRes = await cloudflare.callServerCloudflareStream(
      [{ role: "user", content: "hi" }],
      { reasoningEffort: "high", maxOutputTokens: 700, onDelta: () => {} },
    );
    assert.equal(highStreamRes.ok, true);
    assert.equal(seen[1].model, GEMMA_MODEL, "stream high effort keeps the Gemma 4 model");
    const source = fs.readFileSync(path.join(WEB, "lib/ai/adapters/cloudflare-server.ts"), "utf8");
    assert.ok(source.includes("Math.max(1024, Math.min(1500, Math.round((requested ?? 700) * 2)))"));
    assert.ok(source.includes("Math.max(2048, Math.round((requested ?? 1024) * 4))"));
    assert.ok(
      source.includes(
        'options.model?.trim() || (options.reasoningEffort === "low" ? serverCloudflareFastModel() : serverCloudflareModel())',
      ),
      "model resolution routes low effort to the fast model in both adapters",
    );
    assert.ok(source.includes('export const DEFAULT_CLOUDFLARE_FAST_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";'));
    assert.ok(source.includes("process.env.CLOUDFLARE_FAST_AI_MODEL?.trim() || DEFAULT_CLOUDFLARE_FAST_MODEL"));
  }));
