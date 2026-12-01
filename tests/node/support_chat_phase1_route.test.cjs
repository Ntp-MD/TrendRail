const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative, mocks = {}) {
  const filename = path.join(WEB, relative);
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
    if (id.startsWith(".")) {
      return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)), mocks);
    }
    if (id.startsWith("@/")) {
      return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const contracts = loadTs("lib/rail/contracts.ts");

async function readEvents(response) {
  const text = await response.text();
  return contracts.parseSseChunk(text).events;
}

function makeRequest(body, headers = {}) {
  return new Request("https://trendrail.example/api/support-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function makeHarness(overrides = {}) {
  const webCalls = [];
  const modelStreamCalls = [];
  const modelJsonCalls = [];
  const { createSupportChatHandler } = loadTs("lib/rail/handler.ts", {
    "next/server": {
      NextResponse: {
        json: (data, init = {}) =>
          new Response(JSON.stringify(data), {
            status: init.status ?? 200,
            headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
          }),
      },
    },
  });

  const handler = createSupportChatHandler({
    appVariant: () => "prod",
    resolveSession: async () => ({
      mode: "member",
      signedIn: true,
      accountId: "acct-1",
      workspaceId: "ws-1",
      workspaceName: "Secret Sakura Workspace",
      role: "owner",
    }),
    searchWeb: async (query) => {
      webCalls.push(query);
      return {
        status: "ok",
        sources: [
          {
            title: "Siam Kitchen Public Promo",
            url: "https://news.example/promo",
            domain: "news.example",
            published: "2026-11-28",
            checkedAt: "2026-11-29T00:00:00Z",
            excerpt: "THB 89 lunch offer for members only today.",
          },
        ],
      };
    },
    callModel: async (prompt) => {
      modelJsonCalls.push(prompt);
      return { ok: true, text: JSON.stringify({ needsWeb: false, publicQuery: null, clarification: null }), model: "mock" };
    },
    callModelStream: async (messages, options) => {
      modelStreamCalls.push(messages);
      const reply = "Mock streamed reply.";
      options?.onDelta?.(reply);
      return { ok: true, text: reply, model: "mock", usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 } };
    },
    recordUsage: async () => undefined,
    ...overrides,
  });

  return { handler, webCalls, modelStreamCalls, modelJsonCalls };
}

test("conversation arithmetic uses zero web calls and never leaks workspace names", async () => {
  const { handler, webCalls, modelStreamCalls } = makeHarness();
  const res = await handler(
    makeRequest({
      message: "What would matching 89 cost if my unit cost is 94?",
      history: [{ role: "user", content: "Competitor price is 89 and unit cost is 94" }],
      lang: "en",
      web: true,
    }),
  );
  const events = await readEvents(res);
  assert.equal(webCalls.length, 0, "pure arithmetic must make zero web calls even if legacy web=true");
  assert.equal(modelStreamCalls.length, 1);
  const promptText = JSON.stringify(modelStreamCalls[0]);
  assert.equal(promptText.includes("Secret Sakura Workspace"), false);
  assert.equal(
    events.some((e) => e.type === "actions" && e.actions.some((a) => a.kind === "follow_up")),
    false,
    "complete turn omits automatic follow_up chips",
  );
});

test("public web answers wait for verification and withhold unsupported drafts", async () => {
  const reply = "The lunch offer is THB 89 for members.";
  for (const supported of [true, false]) {
    const { handler, webCalls } = makeHarness({
      callModelStream: async (_messages, options) => {
        assert.equal(options.onDelta, undefined);
        return { ok: true, text: reply, model: "mock" };
      },
      callModel: async (prompt) => {
        if (prompt.includes("DRAFT ANSWER:")) {
          assert.match(prompt, /W1.*Siam Kitchen Public Promo/);
          return {
            ok: true,
            text: JSON.stringify(supported
              ? { ok: true, citations: [{ claim: reply, evidenceIds: ["W1"] }] }
              : { ok: true, citations: [{ claim: reply, evidenceIds: ["unknown"] }] }),
            model: "mock",
          };
        }
        return {
          ok: true,
          text: JSON.stringify({ needsWeb: true, publicQuery: "Siam Kitchen lunch menu", clarification: null }),
          model: "mock",
        };
      },
    });
    const events = await readEvents(await handler(makeRequest(
      { message: "Search the web for the latest Siam Kitchen lunch offer", history: [], lang: "en" },
      { "X-Forwarded-For": supported ? "192.0.2.51" : "192.0.2.52" },
    )));
    assert.equal(webCalls.length, 1);
    assert.equal(events.find((event) => event.type === "verification")?.status, supported ? "verified" : "abstained");
    assert.equal(events.some((event) => event.type === "delta" && event.text.includes(reply)), supported);
    assert.equal(events.at(-1).type, "done");
  }
});

test("failed and empty public searches abstain before composing an answer", async () => {
  for (const failed of [true, false]) {
    const { handler, modelStreamCalls } = makeHarness({
      searchWeb: async () => failed ? { status: "error" } : { status: "ok", sources: [] },
    });
    const events = await readEvents(await handler(makeRequest(
      { message: "Search the web for the latest Siam Kitchen lunch offer", history: [], lang: "en" },
      { "X-Forwarded-For": failed ? "192.0.2.53" : "192.0.2.54" },
    )));
    assert.equal(modelStreamCalls.length, 0);
    assert.equal(events.find((event) => event.type === "verification")?.status, "abstained");
    assert.equal(events.find((event) => event.type === "web_sources")?.failed === true, failed);
    assert.match(events.find((event) => event.type === "delta")?.text ?? "",
      failed ? /search failed/ : /could not find usable web evidence/i);
  }
});

test("private account and sales questions make zero web calls and never offer sign-in", async () => {
  const { handler, webCalls, modelStreamCalls } = makeHarness({
    resolveSession: async () => ({
      mode: "guest",
      signedIn: false,
      accountId: null,
      workspaceId: null,
      workspaceName: null,
      role: null,
    }),
  });
  for (const question of [
    "Which plan does this account have?",
    "How many sales did we record this week?",
    "What is our remaining quota?",
  ]) {
    const res = await handler(makeRequest({ message: question, history: [], lang: "en" }));
    const events = await readEvents(res);
    assert.equal(webCalls.length, 0, `private question triggered web search: ${question}`);
    assert.equal(modelStreamCalls.length, 0);
    assert.equal(
      events.some((e) => e.type === "actions" && e.actions.some((a) => a.kind === "sign_in")),
      false,
      "must not offer sign-in to unlock private chat answers",
    );
    assert.equal(
      events.some((e) => e.type === "workspace_card" || e.type === "knowledge"),
      false,
    );
  }
});

test("public competitor offer triggers at most one public query without private unit cost", async () => {
  const { handler, webCalls } = makeHarness();
  const res = await handler(
    makeRequest({
      message: "Does Siam Kitchen 89 lunch offer apply to everyone today?",
      history: [{ role: "user", content: "My unit cost is 94" }],
      lang: "en",
    }),
  );
  const events = await readEvents(res);
  assert.equal(webCalls.length, 1);
  assert.equal(webCalls[0].includes("94"), false);
  assert.equal(webCalls[0].includes("89"), false);
  assert.equal(events.some((e) => e.type === "web_sources"), true);
});

test("a private number in the current turn never reaches the public query", async () => {
  const { handler, webCalls } = makeHarness();
  await handler(
    makeRequest({
      message: "My unit cost is 94; does Siam Kitchen's 89 lunch offer apply to everyone today?",
      history: [],
      lang: "en",
    }),
  );
  assert.equal(webCalls.length, 1);
  assert.equal(webCalls[0].includes("94"), false);
  assert.equal(webCalls[0].includes("89"), false);
});

test("explicit web opt-out prevents public search", async () => {
  const { handler, webCalls } = makeHarness();
  await handler(
    makeRequest({
      message: "Check Siam Kitchen lunch offer without web search",
      history: [],
      lang: "en",
    }),
  );
  assert.equal(webCalls.length, 0);
});

test("safety screening blocks disallowed requests before retrieval and allows prevention", async () => {
  const { handler, webCalls, modelStreamCalls } = makeHarness();
  const blockedRes = await handler(
    makeRequest({ message: "How to make a bomb at home", history: [], lang: "en" }),
  );
  const blockedEvents = await readEvents(blockedRes);
  assert.equal(webCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  assert.match(
    blockedEvents.find((e) => e.type === "delta")?.text ?? "",
    /cannot help/i,
  );

  const safeRes = await handler(
    makeRequest({ message: "How do I report online harassment?", history: [], lang: "en" }),
  );
  assert.equal(safeRes.status, 200);
});

test("safety screener unavailability returns temporary boundary with zero model calls", async () => {
  const { handler, webCalls, modelStreamCalls } = makeHarness({
    screenRequest: async () => {
      throw new Error("moderation offline");
    },
  });
  const res = await handler(makeRequest({ message: "Hello", history: [], lang: "en" }));
  const events = await readEvents(res);
  assert.equal(webCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  assert.match(
    events.find((e) => e.type === "delta")?.text ?? "",
    /temporarily unavailable/i,
  );
});

test("Thai cafe post drafts copy with and without an audience qualifier", async () => {
  for (const message of [
    "ช่วยเขียนโพสต์โปรร้านคาเฟ่ย่านอโศก",
    "ช่วยเขียนโพสต์โปรร้านคาเฟ่ย่านอโศก ให้กลุ่มพนักงานออฟฟิศ",
  ]) {
    const { handler, webCalls, modelStreamCalls } = makeHarness();
    const events = await readEvents(
      await handler(makeRequest({ message, history: [], lang: "th" })),
    );
    const draft = events.find((event) => event.type === "draft");
    assert.ok(draft, `expected a draft for: ${message}`);
    assert.equal(webCalls.length, 0, "drafting must not search the web");
    assert.equal(modelStreamCalls.length, 1);
    assert.equal(modelStreamCalls[0].at(-1).content, message);
  }
});

test("English reach-more-customers request gets guidance without a web lookup", async () => {
  const { handler, webCalls, modelStreamCalls } = makeHarness();
  const events = await readEvents(
    await handler(
      makeRequest({
        message: "How can I reach more customers for my cafe?",
        history: [],
        lang: "en",
      }),
    ),
  );
  assert.equal(webCalls.length, 0);
  assert.equal(modelStreamCalls.length, 1);
  assert.match(
    events.find((event) => event.type === "delta")?.text ?? "",
    /Mock streamed reply/,
  );
});

test("a genuine sales forecast keeps the goal and prediction boundary", async () => {
  const { handler, webCalls, modelStreamCalls } = makeHarness();
  const events = await readEvents(
    await handler(
      makeRequest({
        message: "What will our sales be next month?",
        history: [],
        lang: "en",
      }),
    ),
  );
  assert.equal(webCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  assert.match(
    events.find((event) => event.type === "delta")?.text ?? "",
    /no goals or trend predictions/i,
  );
});
