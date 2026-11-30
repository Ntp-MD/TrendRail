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
  return contracts.parseSseChunk(await response.text()).events;
}

function makeRequest(body) {
  return new Request("https://trendrail.example/api/support-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const workspaceEvidence = {
  id: "W:item-1",
  kind: "workspace",
  sourceId: "item-1",
  title: "Collected record",
  content: "Lunch set 199 baht",
  checkedAt: new Date().toISOString(),
  workspaceId: "ws-1",
};

function harness(overrides = {}) {
  const webCalls = [];
  const modelStreamCalls = [];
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
            title: "Public lunch promo",
            url: "https://news.example/promo",
            domain: "news.example",
            published: "2026-11-28",
            checkedAt: "2026-11-29T00:00:00Z",
            excerpt: "THB 89 lunch offer today.",
          },
        ],
      };
    },
    callModel: async (prompt) => {
      if (prompt.includes("DRAFT ANSWER:")) {
        return {
          ok: true,
          text: JSON.stringify({
            ok: true,
            citations: [{ claim: "Lunch set 199 baht", evidenceIds: ["W:item-1", "W1"] }],
          }),
          model: "mock",
        };
      }
      return {
        ok: true,
        text: JSON.stringify({ needsWeb: true, publicQuery: "latest lunch promo", clarification: null }),
        model: "mock",
      };
    },
    callModelStream: async (messages) => {
      modelStreamCalls.push(messages);
      return {
        ok: true,
        text: "Mock streamed reply.",
        model: "mock",
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
    recordUsage: async () => undefined,
    knowledgeEnabled: () => true,
    prepareKnowledge: async () => ({
      evidence: [workspaceEvidence],
      toolEvents: [
        { tool: "search_workspace_records", ok: true, evidenceIds: ["W:item-1"] },
      ],
    }),
    readFacts: async () => [],
    ...overrides,
  });
  return { handler, webCalls, modelStreamCalls };
}

test("global mode keeps the public web path unchanged", async () => {
  const { handler, webCalls } = harness();
  const events = await readEvents(
    await handler(
      makeRequest({
        message: "Search the web for the latest Siam Kitchen lunch offer",
        history: [],
        lang: "en",
        mode: "global",
      }),
    ),
  );
  assert.equal(webCalls.length, 1);
  assert.equal(events.some((event) => event.type === "permission_request"), false);
  assert.equal(events.at(-1).type, "done");
});

test("focus mode with workspace evidence answers without web or permission gate", async () => {
  const { handler, webCalls, modelStreamCalls } = harness();
  const events = await readEvents(
    await handler(makeRequest({ message: "What did we collect?", history: [], lang: "en", mode: "workspace" })),
  );
  assert.equal(webCalls.length, 0);
  assert.equal(events.some((event) => event.type === "permission_request"), false);
  assert.equal(events.filter((event) => event.type === "knowledge").length, 1);
  assert.equal(modelStreamCalls.length, 1);
});

test("focus mode without evidence asks permission before any web call", async () => {
  const { handler, webCalls, modelStreamCalls } = harness({
    prepareKnowledge: async () => ({ evidence: [], toolEvents: [] }),
  });
  const events = await readEvents(
    await handler(makeRequest({ message: "What did we collect?", history: [], lang: "en", mode: "workspace" })),
  );
  const request = events.find((event) => event.type === "permission_request");
  assert.equal(request?.question, "What did we collect?");
  assert.equal(webCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  assert.equal(events.at(-1).type, "done");
});

test("focus approval uses the stored question for the web search", async () => {
  const { handler, webCalls } = harness();
  const events = await readEvents(
    await handler(
      makeRequest({
        message: "Yes please",
        history: [],
        lang: "en",
        mode: "workspace",
        webDecision: "approve",
        approvalFor: "latest lunch promo",
      }),
    ),
  );
  assert.equal(webCalls.length, 1);
  assert.match(webCalls[0], /lunch/);
  assert.equal(events.some((event) => event.type === "permission_request"), false);
  assert.equal(events.some((event) => event.type === "web_sources"), true);
});

test("focus decline refuses professionally with no web or model call", async () => {
  const { handler, webCalls, modelStreamCalls } = harness();
  const events = await readEvents(
    await handler(
      makeRequest({
        message: "No thanks",
        history: [],
        lang: "en",
        mode: "workspace",
        webDecision: "decline",
        approvalFor: "latest lunch promo",
      }),
    ),
  );
  const refused = events
    .filter((event) => event.type === "delta")
    .some((event) => /could not|do not have|not enough|guess/i.test(event.text));
  assert.equal(refused, true);
  assert.equal(webCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  assert.equal(events.at(-1).type, "done");
});

test("focus mode with knowledge disabled never reads private data", async () => {
  const { handler, webCalls } = harness({ knowledgeEnabled: () => false });
  const events = await readEvents(
    await handler(makeRequest({ message: "What did we collect?", history: [], lang: "en", mode: "workspace" })),
  );
  assert.equal(events.some((event) => event.type === "permission_request"), true);
  assert.equal(events.some((event) => event.type === "tool_result"), false);
  assert.equal(events.some((event) => event.type === "knowledge"), false);
  assert.equal(webCalls.length, 0);
});

test("focus approval always performs an external search", async () => {
  const { handler, webCalls } = harness({
    callModel: async (prompt) => {
      if (prompt.includes("DRAFT ANSWER:")) {
        return {
          ok: true,
          text: JSON.stringify({ ok: true, citations: [{ claim: "Public report", evidenceIds: ["W1"] }] }),
          model: "mock",
        };
      }
      return {
        ok: true,
        text: JSON.stringify({ needsWeb: false, publicQuery: null, clarification: null }),
        model: "mock",
      };
    },
  });
  const events = await readEvents(
    await handler(
      makeRequest({
        message: "Yes please",
        history: [],
        lang: "en",
        mode: "workspace",
        webDecision: "approve",
        approvalFor: "what is the lunch trend",
      }),
    ),
  );
  assert.equal(webCalls.length, 1);
  assert.equal(events.at(-1).type, "done");
});

test("approved search with no usable sources gives the focus refusal with next steps", async () => {
  const { handler, webCalls } = harness({
    searchWeb: async (query) => {
      webCalls.push(query);
      return { status: "ok", sources: [] };
    },
  });
  const events = await readEvents(
    await handler(
      makeRequest({
        message: "Yes please",
        history: [],
        lang: "en",
        mode: "workspace",
        webDecision: "approve",
        approvalFor: "latest lunch promo",
      }),
    ),
  );
  const text = events
    .filter((event) => event.type === "delta")
    .map((event) => event.text)
    .join(" ");
  assert.equal(webCalls.length, 1);
  assert.match(text, /won't guess/);
  assert.match(text, /more specific|external sources/);
});
