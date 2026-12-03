const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const SIGNING_KEY = "test-approval-signing-key";
const CLARIFICATION =
  "Enter a public search phrase, such as the restaurant name and neighborhood. I’ll show the exact terms for you to confirm.";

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

function makeRequest(body, headers = {}) {
  return new Request("https://trendrail.example/api/support-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function deltaText(events) {
  return events
    .filter((event) => event.type === "delta")
    .map((event) => event.text)
    .join(" ");
}

function permissionOf(events) {
  return events.find((event) => event.type === "permission_request");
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

const memberSession = {
  mode: "member",
  signedIn: true,
  accountId: "acct-1",
  workspaceId: "ws-1",
  workspaceName: "Secret Sakura Workspace",
  role: "owner",
};

function harness(overrides = {}) {
  const webCalls = [];
  const modelStreamCalls = [];
  const factReads = [];
  let now = Date.parse("2026-11-30T10:00:00Z");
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
    resolveSession: async () => memberSession,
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
      toolEvents: [{ tool: "search_workspace_records", ok: true, evidenceIds: ["W:item-1"] }],
    }),
    readFacts: async (topics) => {
      factReads.push(topics);
      return { workspaceName: "Secret Sakura Workspace" };
    },
    approvalSigningKey: () => SIGNING_KEY,
    approvalNow: () => now,
    ...overrides,
  });
  return {
    handler,
    webCalls,
    modelStreamCalls,
    factReads,
    setNow: (value) => {
      now = value;
    },
  };
}

const EMPTY_PREPARE = async () => ({ evidence: [], toolEvents: [] });
const PUBLIC_QUESTION = "What is the latest lunch promotion nearby?";

async function askForPermission(ctx, message = PUBLIC_QUESTION) {
  const events = await readEvents(
    await ctx.handler(makeRequest({ message, history: [], lang: "en", mode: "workspace" })),
  );
  return { events, permission: permissionOf(events) };
}

function approvalBody(permission, overrides = {}) {
  return {
    message: "Yes",
    history: [],
    lang: "en",
    mode: "workspace",
    webDecision: "approve",
    approvalFor: permission.question,
    approvalTicket: permission.approvalTicket,
    ...overrides,
  };
}

test("global mode keeps the public web path unchanged", async () => {
  const ctx = harness();
  const events = await readEvents(
    await ctx.handler(
      makeRequest({
        message: "Search the web for the latest Siam Kitchen lunch offer",
        history: [],
        lang: "en",
        mode: "global",
      }),
    ),
  );
  assert.equal(ctx.webCalls.length, 1);
  assert.equal(events.some((event) => event.type === "permission_request"), false);
  assert.equal(events.at(-1).type, "done");
});

test("focus mode with workspace evidence answers without web or permission gate", async () => {
  const ctx = harness();
  const events = await readEvents(
    await ctx.handler(
      makeRequest({ message: "What records did we save?", history: [], lang: "en", mode: "workspace" }),
    ),
  );
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(events.some((event) => event.type === "permission_request"), false);
  assert.equal(events.filter((event) => event.type === "knowledge").length, 1);
  assert.equal(ctx.modelStreamCalls.length, 1);
});

test("focus mode offers the exact public terms and a ticket before any web call", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const { events, permission } = await askForPermission(ctx);
  assert.ok(permission, "expected a permission request");
  assert.equal(permission.question, PUBLIC_QUESTION);
  assert.ok(permission.publicTerms.length > 0);
  assert.equal(permission.publicTerms.includes("Sakura"), false);
  assert.match(permission.approvalTicket, /^[\w-]+\.[\w-]+$/);
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.modelStreamCalls.length, 0);
  assert.equal(events.at(-1).type, "done");
});

test("a valid ticket produces exactly one web call with the visible terms", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const { permission } = await askForPermission(ctx);
  const events = await readEvents(
    await ctx.handler(makeRequest(approvalBody(permission))),
  );
  assert.equal(ctx.webCalls.length, 1);
  assert.equal(ctx.webCalls[0], permission.publicTerms);
  assert.equal(events.some((event) => event.type === "permission_request"), false);
  assert.equal(events.some((event) => event.type === "web_sources"), true);
});

test("approval without a ticket fails closed", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const { permission } = await askForPermission(ctx);
  const events = await readEvents(
    await ctx.handler(makeRequest(approvalBody(permission, { approvalTicket: undefined }))),
  );
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(events.find((event) => event.type === "error")?.code, "invalid_request");
  assert.equal(events.at(-1).type, "done");
});

test("a tampered ticket fails closed", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const { permission } = await askForPermission(ctx);
  const [payload, signature] = permission.approvalTicket.split(".");
  const tampered = `${payload}.${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
  const events = await readEvents(
    await ctx.handler(makeRequest(approvalBody(permission, { approvalTicket: tampered }))),
  );
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(events.find((event) => event.type === "error")?.code, "invalid_request");
});

test("an expired ticket fails closed", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const { permission } = await askForPermission(ctx);
  ctx.setNow(Date.parse("2026-11-30T10:06:00Z"));
  const events = await readEvents(
    await ctx.handler(makeRequest(approvalBody(permission))),
  );
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(events.find((event) => event.type === "error")?.code, "invalid_request");
});

test("a ticket issued for another workspace fails closed", async () => {
  let call = 0;
  const ctx = harness({
    prepareKnowledge: EMPTY_PREPARE,
    resolveSession: async () =>
      (call += 1) === 1
        ? memberSession
        : { ...memberSession, workspaceId: "ws-2", workspaceName: "Other Workspace" },
  });
  const { permission } = await askForPermission(ctx);
  const events = await readEvents(
    await ctx.handler(makeRequest(approvalBody(permission))),
  );
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(events.find((event) => event.type === "error")?.code, "invalid_request");
});

test("a stale client scope is rejected before any retrieval or search", async () => {
  const ctx = harness();
  const response = await ctx.handler(
    makeRequest(
      { message: "What records did we save?", history: [], lang: "en", mode: "workspace" },
      { "x-rail-scope": "prod|acct-1|ws-old" },
    ),
  );
  assert.equal(response.status, 401);
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.modelStreamCalls.length, 0);
});

test("decline ends the search with no web or model call", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const { permission } = await askForPermission(ctx);
  const events = await readEvents(
    await ctx.handler(
      makeRequest(approvalBody(permission, { message: "No thanks", webDecision: "decline" })),
    ),
  );
  assert.match(deltaText(events), /end this search/i);
  assert.equal(events.some((event) => event.type === "error"), false);
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.modelStreamCalls.length, 0);
  assert.equal(events.at(-1).type, "done");
});

test("private-only questions never offer a web search", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const events = await readEvents(
    await ctx.handler(
      makeRequest({ message: "What records did we save?", history: [], lang: "en", mode: "workspace" }),
    ),
  );
  assert.equal(events.some((event) => event.type === "permission_request"), false);
  assert.equal(ctx.webCalls.length, 0);
  assert.match(deltaText(events), /No saved records were found/i);
  const actions = events.find((event) => event.type === "actions");
  assert.equal(actions?.actions[0].href, "/live/items");
});

test("knowledge disabled still offers public consent for a public question", async () => {
  const ctx = harness({ knowledgeEnabled: () => false });
  const { events, permission } = await askForPermission(ctx);
  assert.ok(permission);
  assert.match(deltaText(events), /does not have access/i);
  assert.equal(events.some((event) => event.type === "tool_result"), false);
  assert.equal(events.some((event) => event.type === "knowledge"), false);
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.factReads.length, 0);
});

test("approved search with no usable sources abstains with narrowing guidance", async () => {
  const ctx = harness({
    prepareKnowledge: EMPTY_PREPARE,
    searchWeb: async (query) => {
      ctx.webCalls.push(query);
      return { status: "ok", sources: [] };
    },
  });
  const { permission } = await askForPermission(ctx);
  const events = await readEvents(
    await ctx.handler(makeRequest(approvalBody(permission))),
  );
  assert.equal(ctx.webCalls.length, 1);
  assert.match(deltaText(events), /narrowing the business, location, or date/i);
});

test("a plan question selects the plan reader and answers with a citation", async () => {
  const ctx = harness({
    prepareKnowledge: EMPTY_PREPARE,
    readFacts: async (topics) => {
      ctx.factReads.push(topics);
      return {
        workspaceName: "Secret Sakura Workspace",
        plan: {
          status: "ok",
          value: { summary: "Focus on weekday lunch sets", href: "/live#raily" },
          updatedAt: "2026-11-29T00:00:00Z",
        },
      };
    },
    callModel: async (prompt) => {
      if (prompt.includes("DRAFT ANSWER:")) {
        assert.match(prompt, /Focus on weekday lunch sets/);
        return {
          ok: true,
          text: JSON.stringify({
            ok: true,
            citations: [{ claim: "Focus on weekday lunch sets", evidenceIds: ["W:context:plan"] }],
          }),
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
    await ctx.handler(
      makeRequest({ message: "What is our current plan?", history: [], lang: "en", mode: "workspace" }),
    ),
  );
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.factReads.length, 1);
  assert.ok(ctx.factReads[0].includes("plan"));
  const knowledge = events.find((event) => event.type === "knowledge");
  assert.ok(knowledge.evidence.some((item) => item.id === "W:context:plan"));
  const citations = events.find((event) => event.type === "citations");
  assert.deepEqual(citations.citations[0].evidenceIds, ["W:context:plan"]);
  assert.equal(events.find((event) => event.type === "verification")?.status, "verified");
});

test("viewer scope receives zero private evidence and a denied reply", async () => {
  const ctx = harness({
    resolveSession: async () => ({ ...memberSession, role: "viewer" }),
  });
  const events = await readEvents(
    await ctx.handler(
      makeRequest({ message: "What is our current plan?", history: [], lang: "en", mode: "workspace" }),
    ),
  );
  assert.match(deltaText(events), /does not have access/i);
  assert.equal(events.some((event) => event.type === "knowledge"), false);
  assert.equal(events.some((event) => event.type === "tool_result"), false);
  assert.equal(ctx.factReads.length, 0);
  assert.equal(ctx.webCalls.length, 0);
});

test("denied, unavailable, and empty workspace reads stay distinguishable", async () => {
  const cases = {
    denied: async () => ({ evidence: [], toolEvents: [], scopeDenied: true }),
    unavailable: async () => ({ evidence: [], toolEvents: [], retrievalUnavailable: true }),
    empty: EMPTY_PREPARE,
  };
  const texts = {};
  for (const [name, prepareKnowledge] of Object.entries(cases)) {
    const ctx = harness({ prepareKnowledge });
    const events = await readEvents(
      await ctx.handler(
        makeRequest({ message: "What records did we save?", history: [], lang: "en", mode: "workspace" }),
      ),
    );
    texts[name] = deltaText(events);
  }
  assert.match(texts.denied, /does not have access/i);
  assert.match(texts.unavailable, /lookup failed/i);
  assert.match(texts.empty, /No saved records were found/i);
  assert.notEqual(texts.denied, texts.unavailable);
  assert.notEqual(texts.unavailable, texts.empty);
});

test("a subscription question links to settings with zero calls", async () => {
  const ctx = harness();
  const events = await readEvents(
    await ctx.handler(
      makeRequest({
        message: "Which plan does this account have?",
        history: [],
        lang: "en",
        mode: "workspace",
      }),
    ),
  );
  assert.match(deltaText(events), /cannot inspect account subscriptions/i);
  const actions = events.find((event) => event.type === "actions");
  assert.equal(actions?.actions[0].href, "/live/settings");
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.modelStreamCalls.length, 0);
});

test("private figures never reach the adapter: clarify, then search exact public terms", async () => {
  const ctx = harness({ prepareKnowledge: EMPTY_PREPARE });
  const privateQuestion = "Our lunch set costs 199 baht. Which nearby lunch offer costs less?";
  const first = await readEvents(
    await ctx.handler(
      makeRequest({ message: privateQuestion, history: [], lang: "en", mode: "workspace" }),
    ),
  );
  assert.equal(permissionOf(first), undefined);
  assert.ok(deltaText(first).includes(CLARIFICATION));
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.modelStreamCalls.length, 0);

  const phrase = "Sakura House lunch offer";
  const second = await readEvents(
    await ctx.handler(
      makeRequest({
        message: phrase,
        history: [
          { role: "user", content: privateQuestion },
          { role: "assistant", content: CLARIFICATION },
        ],
        lang: "en",
        mode: "workspace",
      }),
    ),
  );
  const permission = permissionOf(second);
  assert.ok(permission, "expected confirmation of the public phrase");
  assert.equal(permission.question, privateQuestion);
  assert.equal(permission.publicTerms, phrase);
  assert.equal(ctx.webCalls.length, 0);

  const third = await readEvents(
    await ctx.handler(makeRequest(approvalBody(permission))),
  );
  assert.equal(ctx.webCalls.length, 1);
  assert.equal(ctx.webCalls[0], phrase);
  assert.equal(/199|baht|our/i.test(ctx.webCalls[0]), false);
  assert.equal(third.at(-1).type, "done");
});

test("partial workspace price evidence proposes a search without drafting an answer", async () => {
  const ctx = harness();
  const events = await readEvents(
    await ctx.handler(
      makeRequest({
        message: "Which nearby lunch offer costs less than ours?",
        history: [],
        lang: "en",
        mode: "workspace",
      }),
    ),
  );
  const permission = permissionOf(events);
  assert.ok(permission, "expected a proposed public search");
  assert.match(deltaText(events), /do not contain enough evidence/i);
  assert.equal(/ours/i.test(permission.publicTerms), false);
  assert.equal(ctx.webCalls.length, 0);
  assert.equal(ctx.modelStreamCalls.length, 1);
  assert.equal(deltaText(events).includes("Mock streamed reply."), false);
});

test("planner timeout on a current fact yields a retry and no answer", async () => {
  for (const [message, code] of [
    ["Is Sakura House open right now?", "timeout"],
    ["Is Sakura House open right now?", "search_failed"],
  ]) {
    const ctx = harness({
      callModel: async () => ({
        ok: false,
        code: "network_error",
        message: code === "timeout" ? "The operation was aborted due to timeout" : "socket hang up",
        model: "mock",
        provider: "sensenova",
      }),
    });
    const events = await readEvents(
      await ctx.handler(makeRequest({ message, history: [], lang: "en", mode: "global" })),
    );
    assert.equal(events.find((event) => event.type === "error")?.code, code);
    assert.equal(ctx.modelStreamCalls.length, 0);
    assert.equal(ctx.webCalls.length, 0);
    assert.equal(events.at(-1).type, "done");
  }
});
