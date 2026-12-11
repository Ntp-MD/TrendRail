// SenseNova 6.8 Flash server adapter, unified server LLM router, 5-pipeline wiring, and provenance checks.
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

function withEnv(overrides, run) {
  const saved = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = process.env[key];
    if (overrides[key] === undefined) delete process.env[key];
    else process.env[key] = overrides[key];
  }
  const savedFetch = globalThis.fetch;
  return Promise.resolve()
    .then(run)
    .finally(() => {
      for (const key of Object.keys(overrides)) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
      globalThis.fetch = savedFetch;
    });
}

const sensenova = loadTs(path.join(WEB, "lib/ai/adapters/sensenova-server.ts"));
const serverRouter = loadTs(path.join(WEB, "lib/ai/adapters/server.ts"));
const contracts = loadTs(path.join(WEB, "lib/ai/contracts.ts"));

test("callServerSenseNova fails fast without fetch when SENSENOVA_API_KEY is missing", () =>
  withEnv({ SENSENOVA_API_KEY: undefined }, async () => {
    let fetched = false;
    globalThis.fetch = async () => {
      fetched = true;
      throw new Error("should not call fetch");
    };
    const res = await sensenova.callServerSenseNova("hello");
    assert.equal(fetched, false);
    assert.equal(res.ok, false);
    assert.equal(res.code, "missing_key");
    assert.equal(res.model, "sensenova-6.8-flash");
  }));

test("callServerSenseNova sends OpenAI-compatible request with reasoning budget and extracts content", () =>
  withEnv(
    {
      SENSENOVA_API_KEY: "sk-test-sensenova-key-0123456789abcdef",
      SENSENOVA_BASE_URL: "https://token.sensenova.ai/v1/",
      SENSENOVA_MODEL: "sensenova-6.8-flash",
      SENSENOVA_MAX_TOKENS: undefined,
    },
    async () => {
      let seen = null;
      globalThis.fetch = async (url, init) => {
        seen = { url, init };
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                finish_reason: "stop",
                message: {
                  role: "assistant",
                  reasoning: "internal reasoning should not replace content",
                  content: '{"ok":true}',
                },
              },
            ],
          }),
        };
      };

      const res = await sensenova.callServerSenseNova('Return {"ok":true}', {
        temperature: 0.3,
        maxOutputTokens: 1024,
      });
      assert.equal(res.ok, true);
      assert.equal(res.text, '{"ok":true}');
      assert.equal(res.model, "sensenova-6.8-flash");
      assert.equal(seen.url, "https://token.sensenova.ai/v1/chat/completions");
      assert.equal(seen.init.headers.Authorization, "Bearer sk-test-sensenova-key-0123456789abcdef");
      const parsedBody = JSON.parse(seen.init.body);
      assert.equal(parsedBody.model, "sensenova-6.8-flash");
      assert.deepEqual(parsedBody.response_format, { type: "json_object" });
      assert.ok(parsedBody.max_tokens >= 8192);
    },
  ));

test("callServerSenseNova returns the server-reported model and falls back to the requested model", () =>
  withEnv(
    {
      SENSENOVA_API_KEY: "sk-test-sensenova-key-0123456789abcdef",
      SENSENOVA_MODEL: "requested-model",
      SENSENOVA_MAX_TOKENS: undefined,
    },
    async () => {
      // Server-reported model wins over the requested model.
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          model: "reported-by-server",
          choices: [{ message: { content: "ok" } }],
        }),
      });
      const reported = await sensenova.callServerSenseNova("hello");
      assert.equal(reported.ok, true);
      assert.equal(reported.model, "reported-by-server");

      // Empty/whitespace server model falls back to the requested model.
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          model: "   ",
          choices: [{ message: { content: "ok" } }],
        }),
      });
      const fallback = await sensenova.callServerSenseNova("hello", { model: "requested-model" });
      assert.equal(fallback.ok, true);
      assert.equal(fallback.model, "requested-model");

      // Missing server model also falls back.
      globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "ok" } }] }),
      });
      const missing = await sensenova.callServerSenseNova("hello", { model: "requested-model" });
      assert.equal(missing.model, "requested-model");
    },
  ));

test("callServerSenseNovaStream returns the server-reported model from SSE chunks", () =>
  withEnv({ SENSENOVA_API_KEY: "sk-test-sensenova-key-0123456789abcdef" }, async () => {
    const encoder = new TextEncoder();
    globalThis.fetch = async () => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode('data: {"model":"stream-reported","choices":[{"delta":{"content":"hi"}}]}\n\n'),
          );
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      });
      return { ok: true, status: 200, body };
    };
    const res = await sensenova.callServerSenseNovaStream([{ role: "user", content: "hi" }], {
      model: "requested-model",
    });
    assert.equal(res.ok, true);
    assert.equal(res.text, "hi");
    assert.equal(res.model, "stream-reported");

    // No server model in any chunk -> requested model.
    globalThis.fetch = async () => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode('data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: [DONE]\n\n'),
          );
          controller.close();
        },
      });
      return { ok: true, status: 200, body };
    };
    const fallback = await sensenova.callServerSenseNovaStream([{ role: "user", content: "hi" }], {
      model: "requested-model",
    });
    assert.equal(fallback.ok, true);
    assert.equal(fallback.model, "requested-model");
  }));

test("SenseNova default timeout budget is 55s", () => {
  const source = fs.readFileSync(path.join(WEB, "lib/ai/adapters/sensenova-server.ts"), "utf8");
  assert.match(source, /const DEFAULT_TIMEOUT_MS = 55_000;/);
});

test("callServerSenseNova omits response_format for plain-text chat and forwards reasoning_effort", () =>
  withEnv(
    {
      SENSENOVA_API_KEY: "sk-test-sensenova-key-0123456789abcdef",
      SENSENOVA_MAX_TOKENS: undefined,
    },
    async () => {
      const bodies = [];
      globalThis.fetch = async (_url, init) => {
        bodies.push(JSON.parse(init.body));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: "คำตอบภาษาไทยล้วน ๆ" } }],
          }),
        };
      };

      const plain = await sensenova.callServerSenseNova("ตอบเป็นข้อความธรรมดา", {
        responseMimeType: null,
        reasoningEffort: "low",
        timeoutMs: 25_000,
      });
      assert.equal(plain.ok, true);
      assert.equal(plain.text, "คำตอบภาษาไทยล้วน ๆ");
      assert.ok(!("response_format" in bodies[0]), "plain-text chat must omit response_format");
      assert.equal(bodies[0].reasoning_effort, "low");

      const textPlain = await sensenova.callServerSenseNova("plain text please", {
        responseMimeType: "text/plain",
      });
      assert.equal(textPlain.ok, true);
      assert.ok(!("response_format" in bodies[1]));
      assert.ok(!("reasoning_effort" in bodies[1]), "reasoning_effort omitted when not provided");
    },
  ));

test("callServerSenseNova preserves default JSON mode when responseMimeType is omitted", () =>
  withEnv(
    {
      SENSENOVA_API_KEY: "sk-test-sensenova-key-0123456789abcdef",
      SENSENOVA_MAX_TOKENS: undefined,
    },
    async () => {
      let seenBody = null;
      globalThis.fetch = async (_url, init) => {
        seenBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
        };
      };
      const res = await sensenova.callServerSenseNova("hello");
      assert.equal(res.ok, true);
      assert.deepEqual(seenBody.response_format, { type: "json_object" });
      assert.ok(!("reasoning_effort" in seenBody));
    },
  ));

test("callServerLlm forwards responseMimeType and reasoningEffort to SenseNova plain-text chat", () =>
  withEnv(
    {
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-key-0123456789abcdef",
      SENSENOVA_MAX_TOKENS: undefined,
    },
    async () => {
      let seenBody = null;
      globalThis.fetch = async (_url, init) => {
        seenBody = JSON.parse(init.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: "natural answer" } }] }),
        };
      };
      const res = await serverRouter.callServerLlm("hi", {
        responseMimeType: null,
        reasoningEffort: "low",
        timeoutMs: 25_000,
      });
      assert.equal(res.ok, true);
      assert.equal(res.provider, "sensenova");
      assert.ok(!("response_format" in seenBody));
      assert.equal(seenBody.reasoning_effort, "low");
    },
  ));

test("callServerSenseNova extracts multipart content, rejects empty length cutoffs, and retries cleanly", () =>
  withEnv({ SENSENOVA_API_KEY: "sk-test-secret-abcdef0123456789abcdef" }, async () => {
    // Array content parts supported
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: [{ text: '{"a":' }, { text: "1}" }] } }],
      }),
    });
    const arrayRes = await sensenova.callServerSenseNova("p");
    assert.equal(arrayRes.ok, true);
    assert.equal(arrayRes.text, '{"a":1}');

    // Empty content (e.g. finish_reason=length exhausted by reasoning tokens) -> empty_response
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ finish_reason: "length", message: { reasoning: "still thinking", content: "" } }],
      }),
    });
    const emptyRes = await sensenova.callServerSenseNova("p");
    assert.equal(emptyRes.ok, false);
    assert.equal(emptyRes.code, "empty_response");

    // Retries once on 429 then succeeds
    let rateCalls = 0;
    globalThis.fetch = async () => {
      rateCalls += 1;
      if (rateCalls === 1) return { ok: false, status: 429 };
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
      };
    };
    const retryOk = await sensenova.callServerSenseNova("p");
    assert.equal(rateCalls, 2);
    assert.equal(retryOk.ok, true);

    // Does NOT retry TimeoutError / AbortError
    let timeoutCalls = 0;
    globalThis.fetch = async () => {
      timeoutCalls += 1;
      const err = new Error("timed out with sk-test-secret-abcdef0123456789abcdef");
      err.name = "TimeoutError";
      throw err;
    };
    const timeoutRes = await sensenova.callServerSenseNova("p");
    assert.equal(timeoutCalls, 1);
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.code, "network_error");
    assert.equal(timeoutRes.message.includes("sk-test-secret"), false);
  }));

test("server LLM router auto-detects provider, respects AI_PROVIDER override, and reports configured state", () =>
  withEnv(
    {
      AI_PROVIDER: undefined,
      SENSENOVA_API_KEY: undefined,
      GEMINI_API_KEY: undefined,
      SENSENOVA_MODEL: undefined,
      GEMINI_MODEL: undefined,
    },
    async () => {
      // Unconfigured
      let fetched = false;
      globalThis.fetch = async () => {
        fetched = true;
        throw new Error("no fetch expected");
      };
      assert.equal(serverRouter.describeServerLlm().configured, false);
      const missing = await serverRouter.callServerLlm("hi");
      assert.equal(fetched, false);
      assert.equal(missing.ok, false);
      assert.equal(missing.code, "missing_key");

      // Only Gemini set -> auto-select Gemini
      process.env.GEMINI_API_KEY = "AIzaTestGeminiKey1234567890123456";
      assert.deepEqual(serverRouter.describeServerLlm(), {
        provider: "gemini",
        model: "gemini-3.1-flash-lite",
        configured: true,
      });

      // Both keys set -> auto-select SenseNova
      process.env.SENSENOVA_API_KEY = "sk-test-sensenova-0123456789abcdef0123";
      assert.deepEqual(serverRouter.describeServerLlm(), {
        provider: "sensenova",
        model: "sensenova-6.8-flash",
        configured: true,
      });

      // Explicit AI_PROVIDER=gemini overrides
      process.env.AI_PROVIDER = "gemini";
      assert.equal(serverRouter.activeServerLlmProvider(), "gemini");

      // Explicit AI_PROVIDER=sensenova routes via SenseNova
      process.env.AI_PROVIDER = "sensenova";
      let seenUrl = "";
      globalThis.fetch = async (url) => {
        seenUrl = url;
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
        };
      };
      const routed = await serverRouter.callServerLlm("hi");
      assert.equal(routed.ok, true);
      assert.equal(routed.provider, "sensenova");
      assert.equal(routed.model, "sensenova-6.8-flash");
      assert.ok(seenUrl.startsWith("https://token.sensenova.ai/v1/chat/completions"));
    },
  ));

test("all 5 provider.ts AI pipelines route through SenseNova and surface provider + model provenance", () =>
  withEnv(
    {
      APP_VARIANT: "prod",
      AI_PROVIDER: "sensenova",
      SENSENOVA_API_KEY: "sk-test-sensenova-0123456789abcdef0123",
      GEMINI_API_KEY: undefined,
    },
    async () => {
      const provider = loadTs(path.join(WEB, "lib/ai/provider.ts"));
      let callCount = 0;

      globalThis.fetch = async (url, init) => {
        callCount += 1;
        assert.equal(url, "https://token.sensenova.ai/v1/chat/completions");
        const body = JSON.parse(init.body);
        const prompt = body.messages[0].content;
        let payload;
        if (prompt.includes("analysisRows") || prompt.includes('"rows"') || prompt.includes("snapshotIds")) {
          payload = {
            rows: [{ snapshotId: "s1", offer: "179 baht set", terms: ["Mon-Fri"] }],
            findings: [{ text: "Siam Kitchen runs 179 baht weekday promo", snapshotIds: ["s1"] }],
            gaps: ["Portion sizes unknown"],
          };
        } else if (prompt.includes("strengths") && prompt.includes("weaknesses")) {
          payload = {
            strengths: ["s1", "s2", "s3"],
            weaknesses: ["w1", "w2", "w3"],
            opportunities: ["o1", "o2", "o3"],
            threats: ["t1", "t2", "t3"],
          };
        } else if (prompt.includes('"strategy"')) {
          payload = {
            strategy: { summary: "Focus on weekday lunch value", angles: ["a1", "a2", "a3"] },
          };
        } else if (prompt.includes('"draft"')) {
          payload = { draft: "HOOK: มื้อกลางวันสุดคุ้ม\n1. จุดเด่น\n2. รายละเอียด\n3. CTA" };
        } else {
          payload = { issues: ["i1"], risks: ["r1"], suggestions: ["s1"] };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: JSON.stringify(payload) } }] }),
        };
      };

      const summaryRes = await provider.summarizeWithSource({
        items: [{ title: "Lunch set", url: "https://a.example", source: "gnews", score: 10, keyword: "lunch" }],
        topTerms: [["lunch", 5]],
      });
      assert.equal(summaryRes.source, "llm");
      assert.equal(summaryRes.provider, "sensenova");
      assert.equal(summaryRes.model, "sensenova-6.8-flash");

      const contentRes = await provider.generateContentWithSource(
        { item: { id: "i1", title: "Lunch", url: "https://a.example", source: "gnews", score: 10, keyword: "lunch" } },
        "casual",
        "คลิปสั้น",
      );
      assert.equal(contentRes.source, "llm");
      assert.equal(contentRes.provider, "sensenova");

      const swotRes = await provider.generateSwotWithSource({
        items: [{ title: "Lunch set", url: "https://a.example", source: "gnews", score: 10, keyword: "lunch" }],
        topTerms: [["lunch", 5]],
      });
      assert.equal(swotRes.source, "llm");
      assert.equal(swotRes.provider, "sensenova");

      const planRes = await provider.generatePlanWithSource(
        { product: "Lunch box", audience: "Office workers", goal: "Orders" },
        "strategy",
      );
      assert.equal(planRes.source, "llm");
      assert.equal(planRes.provider, "sensenova");

      const draftRes = await provider.draftAnalysisWithSource({
        question: "Which lunch set is cheaper?",
        snapshots: [
          {
            id: "s1",
            channel: "facebook",
            url: "https://a.example",
            excerpt: "179 baht Mon-Fri",
            publishedAt: "2026-11-20T00:00:00Z",
            observedAt: null,
            metrics: [],
          },
        ],
        context: {},
        lang: "en",
      });
      assert.equal(draftRes.source, "llm");
      assert.equal(draftRes.provider, "sensenova");
      assert.equal(draftRes.model, "sensenova-6.8-flash");
      assert.equal(draftRes.draft.findings[0].snapshotIds[0], "s1");
      assert.equal(callCount, 5);
    },
  ));

test("contracts label SenseNova provenance and block sk- credentials in payloads", () => {
  assert.equal(
    contracts.formatProvenanceLabel(
      { mode: "owner", provider: "sensenova", model: "sensenova-6.8-flash" },
      "th",
    ),
    "Owner · SenseNova (sensenova-6.8-flash)",
  );
  assert.equal(
    contracts.formatProvenanceLabel(
      { mode: "owner", provider: "sensenova", model: "sensenova-6.8-flash" },
      "en",
    ),
    "Owner · SenseNova (sensenova-6.8-flash)",
  );
  assert.equal(
    contracts.assertNoSecretsInPayload({ note: "sk-TestSecretKey1234567890abcdef" }).ok,
    false,
  );
});

test("callServerSenseNova fails over from primary to SENSENOVA_BACKUP_API_KEY and redacts both keys", () =>
  withEnv(
    {
      SENSENOVA_API_KEY: "sk-test-primary-key-0123456789abcd",
      SENSENOVA_BACKUP_API_KEY: "sk-test-backup-key-fedcba987654321",
    },
    async () => {
      assert.equal(sensenova.hasServerSenseNovaKey(), true);
      const authHeaders = [];
      globalThis.fetch = async (_url, init) => {
        authHeaders.push(init.headers.Authorization);
        if (authHeaders.length === 1) {
          return { ok: false, status: 429 };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }),
        };
      };
      const res = await sensenova.callServerSenseNova("hello");
      assert.equal(res.ok, true);
      assert.deepEqual(authHeaders, [
        "Bearer sk-test-primary-key-0123456789abcd",
        "Bearer sk-test-backup-key-fedcba987654321",
      ]);

      // Billing / credit error (402) also fails over cleanly
      const billingHeaders = [];
      globalThis.fetch = async (_url, init) => {
        billingHeaders.push(init.headers.Authorization);
        if (billingHeaders.length === 1) {
          return { ok: false, status: 402 };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ choices: [{ message: { content: '{"failover":true}' } }] }),
        };
      };
      const billingRes = await sensenova.callServerSenseNova("hello");
      assert.equal(billingRes.ok, true);
      assert.equal(billingRes.text, '{"failover":true}');
      assert.equal(billingHeaders.length, 2);

      // Both primary and backup secrets are redacted from thrown network error messages
      globalThis.fetch = async () => {
        const err = new Error(
          "failed sk-test-primary-key-0123456789abcd and sk-test-backup-key-fedcba987654321",
        );
        err.name = "TimeoutError";
        throw err;
      };
      const errRes = await sensenova.callServerSenseNova("hello");
      assert.equal(errRes.ok, false);
      assert.equal(errRes.message.includes("sk-test-primary-key"), false);
      assert.equal(errRes.message.includes("sk-test-backup-key"), false);
    },
  ));

test("callServerSenseNovaStream fails over to SENSENOVA_BACKUP_API_KEY and streams deltas cleanly", () =>
  withEnv(
    {
      SENSENOVA_API_KEY: undefined,
      SENSENOVA_BACKUP_API_KEY: "sk-test-backup-only-fedcba98765432",
    },
    async () => {
      assert.equal(sensenova.hasServerSenseNovaKey(), true);
      process.env.SENSENOVA_API_KEY = "sk-test-primary-exhausted-01234567";
      const seenAuth = [];
      const encoder = new TextEncoder();
      globalThis.fetch = async (_url, init) => {
        seenAuth.push(init.headers.Authorization);
        if (seenAuth.length === 1) {
          return { ok: false, status: 401 };
        }
        const body = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode('data: {"choices":[{"delta":{"content":"Backup "}}]}\n\n'),
            );
            controller.enqueue(
              encoder.encode('data: {"choices":[{"delta":{"content":"works"}}]}\n\ndata: [DONE]\n\n'),
            );
            controller.close();
          },
        });
        return { ok: true, status: 200, body };
      };
      const deltas = [];
      const streamRes = await sensenova.callServerSenseNovaStream(
        [{ role: "user", content: "hi" }],
        { onDelta: (d) => deltas.push(d) },
      );
      assert.equal(streamRes.ok, true);
      assert.equal(streamRes.text, "Backup works");
      assert.deepEqual(deltas, ["Backup ", "works"]);
      assert.deepEqual(seenAuth, [
        "Bearer sk-test-primary-exhausted-01234567",
        "Bearer sk-test-backup-only-fedcba98765432",
      ]);
    },
  ));
