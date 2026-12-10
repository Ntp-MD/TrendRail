// Raily TrendRail-native concierge tests: Answer->Detail->Next Step prompt,
// static FAQ TTL cache, sentiment/loop 3-line escalation summary, Raily branding, and zero e-commerce or webhook code.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.resolve(__dirname, "..", "..");
const web = path.join(root, "apps/web");

function loadTs(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) return loadTs(path.join(web, `${id.slice(2)}.ts`), mocks);
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const ENV_KEYS = [
  "RAIL_STATIC_FAQ_JSON",
  "RAIL_SUPPORT_CONTACT_URL",
  "RAIL_SUPPORT_CHANNEL_LABEL",
];

async function withEnv(values, fn) {
  const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
  try {
    return await fn();
  } finally {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

const contracts = loadTs(path.join(web, "lib/rail/contracts.ts"));
const cacheMod = loadTs(path.join(web, "lib/rail/cache.ts"));
const escalationMod = loadTs(path.join(web, "lib/rail/escalation.ts"));
const promptMod = loadTs(path.join(web, "lib/rail/prompt.ts"));
const demoMod = loadTs(path.join(root, "tests/fixtures/rail-demo.ts"));
const productMap = loadTs(path.join(web, "lib/rail/product-map.ts"));

test("Raily prompt embeds Answer -> Detail -> Next Step rules with zero e-commerce terms", () => {
  const prompt = promptMod.RAIL_CONCIERGE_SYSTEM_PROMPT;
  assert.match(prompt, /Answer the question directly/);
  assert.match(prompt, /Respect a request to pause/);
  assert.doesNotMatch(prompt, /out of stock|restock date|size m or l|checkout link|shoppers|catalog links/i);

  const messages = promptMod.buildRailMessages(
    { mode: "guest", lang: "en", workspaceName: null },
    [],
    "How do I start?",
  );
  assert.equal(messages[0].role, "system");
  assert.ok(messages[0].content.startsWith(prompt));
  assert.match(messages[0].content, /Raily \(Nong Raily\)/);
});

test("static inquiry cache hits, expires by TTL, supports env overrides, and yields to disputes/private queries", async () => {
  let now = 1_000_000;
  const cache = new cacheMod.StaticInquiryCache({ ttlMs: 5_000, maxEntries: 4, now: () => now });

  const first = cacheMod.resolveStaticInquiry("Which platforms and sources does TrendRail support?", "en", cache);
  assert.ok(first);
  assert.equal(first.category, "data_sources");
  assert.equal(first.cached, false);
  assert.equal(first.actions.length, 2);

  const second = cacheMod.resolveStaticInquiry("Which channels are supported?", "en", cache);
  assert.ok(second);
  assert.equal(second.cached, true);

  now += 5_001;
  const expired = cacheMod.resolveStaticInquiry("Which platforms and sources does TrendRail support?", "en", cache);
  assert.equal(expired.cached, false);

  for (const [query, expected] of [
    ["สิทธิ์การใช้งานและราคาของ TrendRail เป็นอย่างไร", "pricing_access"],
    ["เวลาทำการเปิดกี่โมง", "hours_support"],
    ["How do I share links with clients?", "faq"],
    ["Is Raily free to use?", "pricing_access"],
  ]) {
    const hit = cacheMod.resolveStaticInquiry(query, /[\u0E00-\u0E7F]/.test(query) ? "th" : "en");
    assert.equal(hit?.category, expected);
  }

  assert.equal(cacheMod.matchStaticInquiry("I cannot log in and I am locked out!"), null);
  assert.equal(cacheMod.matchStaticInquiry("What data did our workspace save?"), null);
  assert.equal(cacheMod.matchStaticInquiry("ราคากาแฟในอโศกเท่าไร"), null);
  assert.equal(cacheMod.matchStaticInquiry("Compare coffee pricing in Asok"), null);

  await withEnv(
    { RAIL_STATIC_FAQ_JSON: JSON.stringify({ hours_support: { en: "Support is open Mon-Sat." } }) },
    () => {
      const overridden = cacheMod.resolveStaticInquiry("What are your support hours?", "en");
      assert.equal(overridden?.text, "Support is open Mon-Sat.");
    },
  );
});

test("sentiment, account lockout, and repetitive loop trigger 3-line summary and direct contact channel", async () => {
  const access = escalationMod.analyzeEscalation("I am locked out and lost access to my workspace", []);
  assert.equal(access.shouldEscalate, true);
  assert.equal(access.reason, "account_or_access");

  const angry = escalationMod.analyzeEscalation("This is terrible and useless service!!!", []);
  assert.equal(angry.shouldEscalate, true);
  assert.equal(angry.reason, "frustration");

  const loop = escalationMod.analyzeEscalation("Where do I export CSV files?", [
    { role: "user", content: "Where do I export CSV?" },
    { role: "assistant", content: "Checking..." },
    { role: "user", content: "Where do I export CSV files?" },
  ]);
  assert.equal(loop.shouldEscalate, true);
  assert.equal(loop.reason, "repetitive_loop");

  const summary = escalationMod.buildThreeLineSummary({
    reason: "account_or_access",
    message: "Locked out\nof workspace",
    history: [{ role: "user", content: "hi" }],
    lang: "en",
  });
  assert.equal(summary.length, 3);
  for (const line of summary) assert.ok(!line.includes("\n"));
  for (const line of summary) assert.ok(!line.includes("[Workspace:"));

  await withEnv(
    {
      RAIL_SUPPORT_CHANNEL_LABEL: "LINE OA",
      RAIL_SUPPORT_CONTACT_URL: "https://line.me/R/ti/p/@trendrail",
    },
    () => {
      const handoff = escalationMod.buildHandoffPayload({
        reason: "account_or_access",
        summaryLines: summary,
      });
      assert.equal(handoff.supportLabelTh, "LINE OA");
      assert.equal(handoff.supportLabelEn, "LINE OA");
      assert.equal(handoff.supportUrl, "https://line.me/R/ti/p/@trendrail");

      const reply = escalationMod.buildEscalationReply(handoff, "en");
      assert.equal(reply.actions[1]?.href, "https://line.me/R/ti/p/@trendrail");
    },
  );

  await withEnv({ RAIL_SUPPORT_CONTACT_URL: "mailto:support@trendrail.example" }, () => {
    const mailtoHandoff = escalationMod.buildHandoffPayload({
      reason: "explicit_agent_request",
      summaryLines: summary,
    });
    assert.equal(mailtoHandoff.supportUrl, "mailto:support@trendrail.example");
  });

  await withEnv({ RAIL_SUPPORT_CONTACT_URL: "javascript:alert(1)" }, () => {
    const unsafeHandoff = escalationMod.buildHandoffPayload({
      reason: "explicit_agent_request",
      summaryLines: summary,
    });
    assert.equal(unsafeHandoff.supportUrl, undefined);
  });

  await withEnv({}, () => {
    const plain = escalationMod.buildHandoffPayload({
      reason: "explicit_agent_request",
      summaryLines: summary,
    });
    assert.equal(plain.supportUrl, undefined);
    const reply = escalationMod.buildEscalationReply(plain, "th");
    assert.equal(reply.actions[1]?.href, "/live/settings");
  });
});

test("customer-facing chat uses Raily branding and zero e-commerce or webhook artifacts", () => {
  const ui = fs.readFileSync(path.join(web, "components/rail/rail-chat.tsx"), "utf8");
  assert.match(ui, /id="rail-title"[^>]*>Raily</);
  assert.match(ui, /Raily เป็น AI — ตรวจสอบข้อมูลสำคัญก่อนตัดสินใจ/);
  assert.doesNotMatch(ui, /RailCatalogCard|rail-intake|orderNumber|productInterest/);

  const forbiddenWebhook = new RegExp(
    [
      "RAIL_ESCALATION_WEB" + "HOOK",
      "signWebhook" + "Payload",
      "dispatchEscalation" + "Webhook",
      "X-Rail-" + "Signature",
      "delivery" + "Status",
      "ticket" + "Id",
    ].join("|"),
  );
  for (const rel of [
    "apps/web/lib/rail/escalation.ts",
    "apps/web/lib/rail/contracts.ts",
    "apps/web/app/api/support-chat/route.ts",
    "apps/web/components/rail/rail-chat.tsx",
    ".env.example",
  ]) {
    const text = fs.readFileSync(path.join(root, rel), "utf8");
    assert.doesNotMatch(text, forbiddenWebhook, `${rel} must not retain webhook artifacts`);
  }

  assert.equal(fs.existsSync(path.join(web, "lib/rail/catalog.ts")), false);
  assert.equal(fs.existsSync(path.join(web, "lib/rail/reengage.ts")), false);
  assert.equal(fs.existsSync(path.join(web, "app/api/support-chat/reengage/route.ts")), false);

  const greeting = demoMod.demoReply({
    message: "Hi",
    mode: "guest",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  assert.equal(
    greeting.some((step) => step.event.type === "delta" && step.event.text.includes("Raily")),
    true,
  );

  const esc = demoMod.demoReply({
    message: "Please connect me to a specialist",
    mode: "member",
    scenario: "escalation",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  const handoff = esc.find((step) => step.event.type === "handoff")?.event.handoff;
  assert.ok(handoff);
  assert.equal(handoff.summaryLines.length, 3);
  assert.equal(handoff.supportUrl, "/live/settings");

  assert.equal(productMap.RAIL_WELCOME_INTENTS.length, 4);
  const i18n = loadTs(path.join(web, "lib/i18n.ts"));
  assert.equal(i18n.tr("en", "เปิดแชตกับ Raily ผู้ช่วย AI"), "Open chat with Raily, the AI assistant");
  assert.equal(i18n.tr("en", "พิมพ์คำถามถึง Raily"), "Message Raily");
  assert.equal(contracts.sanitizeSafeUrl("javascript:alert(1)"), undefined);
});

test("pricing FAQ no longer claims free public web search or zero quota", () => {
  const entry = cacheMod.STATIC_FAQ_ENTRIES.pricing_access;
  assert.doesNotMatch(entry.en, /free|zero per-message|public web search/i);
  assert.doesNotMatch(entry.th, /ฟรี|ไม่คิดโควตา|ค้นหาเว็บสาธารณะ/);
  assert.match(entry.en, /invite-only during beta/);
  assert.match(entry.en, /workspace monthly quota/);
  assert.match(entry.en, /Guests can explore features and draft content/);
  assert.match(entry.th, /ลิงก์เชิญจากเจ้าของพื้นที่ทำงานเท่านั้นในช่วงเบต้า/);
  assert.match(entry.th, /โควตารายเดือนของพื้นที่ทำงาน/);
  assert.match(entry.th, /ผู้เยี่ยมชมสำรวจฟีเจอร์และร่างคอนเทนต์ได้/);
});

const openMemberSession = {
  mode: "member",
  signedIn: true,
  accountId: "acct-1",
  workspaceId: "ws-1",
  workspaceName: "Test Workspace",
  role: "owner",
};

const openGuestSession = {
  mode: "guest",
  signedIn: false,
  accountId: null,
  workspaceId: null,
  workspaceName: null,
  role: null,
};

function makeHandlerHarness(overrides = {}, quotaOverrides = {}) {
  const modelStreamCalls = [];
  const usageCalls = [];
  const reserveCalls = [];
  const refundCalls = [];
  const guestReserveCalls = [];
  const { createSupportChatHandler } = loadTs(path.join(web, "lib/rail/handler.ts"), {
    "next/server": {
      NextResponse: {
        json: (data, init = {}) =>
          new Response(JSON.stringify(data), {
            status: init.status ?? 200,
            headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
          }),
      },
    },
    "@/lib/ai/quota": {
      reserveBucketQuota: async (...args) => {
        reserveCalls.push(args);
        if (quotaOverrides.reserveBucketQuota) return quotaOverrides.reserveBucketQuota(...args);
        return {
          allowed: true,
          bucket: "chat",
          used: 1,
          limit: 150,
          remaining: 149,
          period: "2026-01",
          scope: "workspace_monthly",
          workspaceId: typeof args[1] === "string" ? args[1] : "ws-1",
        };
      },
      refundBucketQuota: async (...args) => {
        refundCalls.push(args);
        if (quotaOverrides.refundBucketQuota) return quotaOverrides.refundBucketQuota(...args);
        return {
          bucket: "chat",
          used: 0,
          limit: 150,
          remaining: 150,
          period: "2026-01",
          scope: "workspace_monthly",
          workspaceId: typeof args[1] === "string" ? args[1] : "ws-1",
        };
      },
    },
    "@/lib/rail/guest-quota": {
      hashGuestIp: (ip) => `hashed:${ip}`,
      guestQuotaDay: () => "2026-01-15",
      reserveGuestQuota: async (...args) => {
        guestReserveCalls.push(args);
        if (quotaOverrides.reserveGuestQuota) return quotaOverrides.reserveGuestQuota(...args);
        return true;
      },
    },
  });
  const handler = createSupportChatHandler({
    appVariant: () => "prod",
    resolveSession: async () => openMemberSession,
    searchWeb: async () => ({ status: "error" }),
    callModel: async () => ({
      ok: true,
      text: JSON.stringify({ needsWeb: false, publicQuery: null, clarification: null }),
      model: "mock",
    }),
    callModelStream: async (messages, options) => {
      modelStreamCalls.push(messages);
      const reply = "Mock open-chat reply.";
      options?.onDelta?.(reply);
      return {
        ok: true,
        text: reply,
        model: "mock",
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
    recordUsage: async (input) => {
      usageCalls.push(input);
    },
    knowledgeEnabled: () => true,
    prepareKnowledge: async () => ({ evidence: [], toolEvents: [] }),
    readFacts: async () => ({}),
    resolveOwnerId: async () => "acct-1",
    loadContextSnapshot: async () => null,
    loadBrain: async () => ({ version: 1, memories: [], playbooks: [], feedback: [], updatedAt: "" }),
    executeTool: async () => {
      throw new Error("no tool expected");
    },
    approvalSigningKey: () => "test-approval-key",
    ...overrides,
  });
  return { handler, modelStreamCalls, usageCalls, reserveCalls, refundCalls, guestReserveCalls };
}

async function readHandlerEvents(response) {
  return contracts.parseSseChunk(await response.text()).events;
}

function makeOpenChatRequest(body, extraHeaders = {}) {
  return new Request("https://trendrail.example/api/support-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
}

test("open-chat navigation question is answered without calling the model stream", async () => {
  const { handler, modelStreamCalls, usageCalls } = makeHandlerHarness();
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Where do I change workspace competitors?",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.equal(modelStreamCalls.length, 0);
  assert.equal(usageCalls.length, 0);
  const delta = events
    .filter((event) => event.type === "delta")
    .map((event) => event.text)
    .join("");
  assert.match(delta, /Workspace competitors/);
  const action = events
    .find((event) => event.type === "actions")
    ?.actions.find((item) => item.kind === "link");
  assert.equal(action?.href, "/live/settings?section=brain#workspace-competitors");
  assert.equal(events.at(-1).type, "done");
});

test("open-chat compound action-verb message still falls through to the model", async () => {
  const { handler, modelStreamCalls } = makeHandlerHarness();
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Please check the lunch price and save it to my records",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.equal(modelStreamCalls.length, 1);
  const delta = events
    .filter((event) => event.type === "delta")
    .map((event) => event.text)
    .join("");
  assert.match(delta, /Mock open-chat reply/);
  assert.equal(events.at(-1).type, "done");
});

test("open-chat tool call yields running_tool status before final delta and platform_tool still arrives", async () => {
  let round = 0;
  const executedTools = [];
  const { handler } = makeHandlerHarness({
    callModelStream: async (messages, options) => {
      round += 1;
      if (round === 1) {
        const reply =
          'Checking. <raily-tool>{"tool":"search_workspace_items","args":{"query":"sakura"}}</raily-tool>';
        options?.onDelta?.(reply);
        return { ok: true, text: reply, model: "mock" };
      }
      const reply = "Found the sakura records.";
      options?.onDelta?.(reply);
      return {
        ok: true,
        text: reply,
        model: "mock",
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
    executeTool: async (name, args) => {
      executedTools.push({ name, args });
      return {
        run: {
          tool: name,
          titleTh: "ค้นคลังข้อมูล",
          titleEn: "Search items",
          ok: true,
          summaryTh: "พบ 2 รายการ",
          summaryEn: "Found 2 items",
          dashboardEffect: "none",
          href: "/live/items",
        },
        llmPayload: { ok: true, total: 2 },
      };
    },
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Please check the lunch price and save it to my records",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );

  assert.deepEqual(executedTools, [{ name: "search_workspace_items", args: { query: "sakura" } }]);
  assert.equal(round, 2);

  const runningToolIndex = events.findIndex(
    (event) => event.type === "status" && event.phase === "running_tool",
  );
  assert.notEqual(runningToolIndex, -1, "expected a running_tool status event");
  const runningTool = events[runningToolIndex];
  assert.equal(typeof runningTool.textTh, "string");
  assert.ok(runningTool.textTh.length > 0);
  assert.equal(typeof runningTool.textEn, "string");
  assert.ok(runningTool.textEn.length > 0);

  const finalDeltaIndex = events.findIndex(
    (event) => event.type === "delta" && event.text.includes("Found the sakura records."),
  );
  assert.notEqual(finalDeltaIndex, -1, "expected the final delta event");
  assert.ok(runningToolIndex < finalDeltaIndex, "running_tool must precede the final delta");

  const platformToolIndex = events.findIndex((event) => event.type === "platform_tool");
  assert.notEqual(platformToolIndex, -1, "expected the post-turn platform_tool event");
  assert.ok(platformToolIndex > runningToolIndex, "platform_tool must arrive after running_tool");
  assert.equal(events[platformToolIndex].run.tool, "search_workspace_items");

  assert.equal(events.at(-1).type, "done");
});

const HONESTY_FOOTNOTE_EN =
  "Note: I did not run a live tool check this turn — treat the above as a plan. Say “do it now” and I will invoke the tools.";
const HONESTY_FOOTNOTE_TH =
  "หมายเหตุ: รอบนี้ผมยังไม่ได้เรียกเครื่องมือตรวจจริง ข้อความข้างบนเป็นแค่แผน — สั่งว่า “ลงมือเช็คเลย” แล้วผมจะเรียกเครื่องมือให้ดู";

function handlerDeltaText(events) {
  return events
    .filter((event) => event.type === "delta")
    .map((event) => event.text)
    .join("");
}

function claimingModelStream(reply, calls = []) {
  return async (messages, options) => {
    calls.push(messages);
    options?.onDelta?.(reply);
    return {
      ok: true,
      text: reply,
      model: "mock",
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    };
  };
}

test("open-chat unverified save/check claim with zero tool runs gets the English honesty footnote", async () => {
  const reply = "I checked the lunch price and saved it to your records.";
  const streamCalls = [];
  const { handler } = makeHandlerHarness({
    callModelStream: claimingModelStream(reply, streamCalls),
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Please check the lunch price and save it to my records",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.equal(streamCalls.length, 1);
  const delta = handlerDeltaText(events);
  assert.ok(delta.includes(`${reply}\n\n${HONESTY_FOOTNOTE_EN}`));
  assert.equal(delta.includes(HONESTY_FOOTNOTE_TH), false);
  assert.equal(events.at(-1).type, "done");
});

test("open-chat unverified save/check claim with zero tool runs gets the Thai honesty footnote", async () => {
  const reply = "บันทึกแล้ว และเช็คแล้วค่ะ";
  const streamCalls = [];
  const { handler } = makeHandlerHarness({
    callModelStream: claimingModelStream(reply, streamCalls),
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "ช่วยเช็กราคาและบันทึกให้หน่อย",
        history: [],
        lang: "th",
        openChat: true,
      }),
    ),
  );
  assert.equal(streamCalls.length, 1);
  const delta = handlerDeltaText(events);
  assert.ok(delta.includes(`${reply}\n\n${HONESTY_FOOTNOTE_TH}`));
  assert.equal(delta.includes(HONESTY_FOOTNOTE_EN), false);
  assert.equal(events.at(-1).type, "done");
});

test("open-chat save/check claim backed by a tool run gets no honesty footnote", async () => {
  const reply = "I checked the lunch price and saved it to your records.";
  let round = 0;
  const executedTools = [];
  const { handler } = makeHandlerHarness({
    callModelStream: async (messages, options) => {
      round += 1;
      if (round === 1) {
        const firstReply =
          'Checking. <raily-tool>{"tool":"search_workspace_items","args":{"query":"sakura"}}</raily-tool>';
        options?.onDelta?.(firstReply);
        return { ok: true, text: firstReply, model: "mock" };
      }
      options?.onDelta?.(reply);
      return {
        ok: true,
        text: reply,
        model: "mock",
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
    executeTool: async (name, args) => {
      executedTools.push({ name, args });
      return {
        run: {
          tool: name,
          titleTh: "ค้นคลังข้อมูล",
          titleEn: "Search items",
          ok: true,
          summaryTh: "พบ 2 รายการ",
          summaryEn: "Found 2 items",
          dashboardEffect: "none",
          href: "/live/items",
        },
        llmPayload: { ok: true, total: 2 },
      };
    },
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Please check the lunch price and save it to my records",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.deepEqual(executedTools, [{ name: "search_workspace_items", args: { query: "sakura" } }]);
  assert.equal(round, 2);
  const delta = handlerDeltaText(events);
  assert.ok(delta.includes(reply));
  assert.equal(delta.includes(HONESTY_FOOTNOTE_EN), false);
  assert.equal(delta.includes(HONESTY_FOOTNOTE_TH), false);
  assert.equal(events.at(-1).type, "done");
});

test("open-chat non-action message claiming nothing gets no honesty footnote", async () => {
  const reply = "Hello, happy to help.";
  const streamCalls = [];
  const { handler } = makeHandlerHarness({
    callModelStream: claimingModelStream(reply, streamCalls),
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Say hello to the team",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.equal(streamCalls.length, 1);
  const delta = handlerDeltaText(events);
  assert.equal(delta, reply);
  assert.equal(delta.includes(HONESTY_FOOTNOTE_EN), false);
  assert.equal(delta.includes(HONESTY_FOOTNOTE_TH), false);
  assert.equal(events.at(-1).type, "done");
});

test("legacy unbacked save/check claim gets the honesty footnote", async () => {
  const reply = "Checked and saved — all confirmed.";
  const streamCalls = [];
  const { handler } = makeHandlerHarness({
    callModelStream: claimingModelStream(reply, streamCalls),
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Please check this and confirm when done",
        history: [],
        lang: "en",
      }),
    ),
  );
  assert.equal(streamCalls.length, 1);
  const delta = handlerDeltaText(events);
  assert.ok(delta.includes(`${reply}\n\n${HONESTY_FOOTNOTE_EN}`));
  assert.equal(delta.includes(HONESTY_FOOTNOTE_TH), false);
  assert.equal(events.at(-1).type, "done");
});

const quotaModelMessage = {
  message: "Please check the lunch price and save it to my records",
  history: [],
  lang: "en",
  openChat: true,
};

test("member open-chat success reserves chat quota once and never refunds", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls } = makeHandlerHarness();
  const events = await readHandlerEvents(await handler(makeOpenChatRequest(quotaModelMessage)));
  assert.equal(modelStreamCalls.length, 1);
  assert.deepEqual(reserveCalls, [["chat", "ws-1"]]);
  assert.equal(refundCalls.length, 0);
  assert.match(handlerDeltaText(events), /Mock open-chat reply/);
  assert.equal(events.at(-1).type, "done");
});

test("member legacy success reserves chat quota once and never refunds", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls } = makeHandlerHarness();
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Please check this and confirm when done",
        history: [],
        lang: "en",
      }),
    ),
  );
  assert.equal(modelStreamCalls.length, 1);
  assert.deepEqual(reserveCalls, [["chat", "ws-1"]]);
  assert.equal(refundCalls.length, 0);
  assert.equal(events.at(-1).type, "done");
});

test("legacy web-decision plus main model turn reserves only once per turn", async () => {
  const decideCalls = [];
  const { handler, modelStreamCalls, reserveCalls, refundCalls } = makeHandlerHarness({
    callModel: async (...args) => {
      decideCalls.push(args);
      return {
        ok: true,
        text: JSON.stringify({ needsWeb: false, publicQuery: null, clarification: null }),
        model: "mock",
      };
    },
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "What does the word omnipresent mean?",
        history: [],
        lang: "en",
      }),
    ),
  );
  assert.equal(decideCalls.length, 1);
  assert.equal(modelStreamCalls.length, 1);
  assert.deepEqual(reserveCalls, [["chat", "ws-1"]]);
  assert.equal(refundCalls.length, 0);
  assert.equal(events.at(-1).type, "done");
});

test("exhausted member quota sends quota_exhausted and never calls the model", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls } = makeHandlerHarness(
    {},
    {
      reserveBucketQuota: async () => ({
        allowed: false,
        bucket: "chat",
        used: 150,
        limit: 150,
        remaining: 0,
        period: "2026-01",
        scope: "workspace_monthly",
        workspaceId: "ws-1",
      }),
    },
  );
  const events = await readHandlerEvents(await handler(makeOpenChatRequest(quotaModelMessage)));
  assert.deepEqual(reserveCalls, [["chat", "ws-1"]]);
  assert.equal(refundCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  const error = events.find((event) => event.type === "error");
  assert.equal(error?.code, "quota_exhausted");
  assert.equal(typeof error?.detailTh, "string");
  assert.ok(error.detailTh.length > 0);
  assert.equal(typeof error?.detailEn, "string");
  assert.ok(error.detailEn.length > 0);
  assert.equal(events.at(-1).type, "done");
});

test("throwing quota reserve sends quota_unavailable and never calls the model", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls } = makeHandlerHarness(
    {},
    {
      reserveBucketQuota: async () => {
        throw new Error("quota unavailable");
      },
    },
  );
  const events = await readHandlerEvents(await handler(makeOpenChatRequest(quotaModelMessage)));
  assert.deepEqual(reserveCalls, [["chat", "ws-1"]]);
  assert.equal(refundCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  const error = events.find((event) => event.type === "error");
  assert.equal(error?.code, "quota_unavailable");
  assert.equal(typeof error?.detailTh, "string");
  assert.ok(error.detailTh.length > 0);
  assert.equal(typeof error?.detailEn, "string");
  assert.ok(error.detailEn.length > 0);
  assert.equal(events.at(-1).type, "done");
});

test("member model failure refunds the chat quota reservation once", async () => {
  const streamCalls = [];
  const { handler, reserveCalls, refundCalls } = makeHandlerHarness({
    callModelStream: async (messages) => {
      streamCalls.push(messages);
      return { ok: false, code: "network_error", message: "boom" };
    },
  });
  const events = await readHandlerEvents(await handler(makeOpenChatRequest(quotaModelMessage)));
  assert.equal(streamCalls.length, 1);
  assert.deepEqual(reserveCalls, [["chat", "ws-1"]]);
  assert.deepEqual(refundCalls, [["chat", "ws-1"]]);
  const error = events.find((event) => event.type === "error");
  assert.equal(error?.code, "provider_outage");
  assert.equal(events.at(-1).type, "done");
});

test("guest open-chat success reserves guest quota once with hashed IP and day and never touches the member bucket", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls, guestReserveCalls } =
    makeHandlerHarness({
      resolveSession: async () => openGuestSession,
    });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest(
        {
          message: "Say hello to the team",
          history: [],
          lang: "en",
          openChat: true,
        },
        { "x-forwarded-for": "203.0.113.7" },
      ),
    ),
  );
  assert.equal(modelStreamCalls.length, 1);
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.match(handlerDeltaText(events), /Mock open-chat reply/);
  assert.equal(events.at(-1).type, "done");
});

test("exhausted guest quota sends quota_exhausted and never calls the model", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls, guestReserveCalls } =
    makeHandlerHarness(
      {
        resolveSession: async () => openGuestSession,
      },
      {
        reserveGuestQuota: async () => false,
      },
    );
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest(
        {
          message: "Say hello to the team",
          history: [],
          lang: "en",
          openChat: true,
        },
        { "x-forwarded-for": "203.0.113.7" },
      ),
    ),
  );
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  const error = events.find((event) => event.type === "error");
  assert.equal(error?.code, "quota_exhausted");
  assert.match(error?.detailEn ?? "", /daily guest quota/i);
  assert.match(error?.detailTh ?? "", /รายวัน/);
  assert.equal(events.at(-1).type, "done");
});

test("throwing guest quota reserve sends quota_unavailable and never calls the model", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls, guestReserveCalls } =
    makeHandlerHarness(
      {
        resolveSession: async () => openGuestSession,
      },
      {
        reserveGuestQuota: async () => {
          throw new Error("guest quota unavailable");
        },
      },
    );
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest(
        {
          message: "Say hello to the team",
          history: [],
          lang: "en",
          openChat: true,
        },
        { "x-forwarded-for": "203.0.113.7" },
      ),
    ),
  );
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.equal(modelStreamCalls.length, 0);
  const error = events.find((event) => event.type === "error");
  assert.equal(error?.code, "quota_unavailable");
  assert.equal(typeof error?.detailTh, "string");
  assert.ok(error.detailTh.length > 0);
  assert.equal(typeof error?.detailEn, "string");
  assert.ok(error.detailEn.length > 0);
  assert.equal(events.at(-1).type, "done");
});

test("guest model failure reserves guest quota once and never refunds the member bucket", async () => {
  const streamCalls = [];
  const { handler, reserveCalls, refundCalls, guestReserveCalls } = makeHandlerHarness({
    resolveSession: async () => openGuestSession,
    callModelStream: async (messages) => {
      streamCalls.push(messages);
      return { ok: false, code: "network_error", message: "boom" };
    },
  });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest(
        {
          message: "Say hello to the team",
          history: [],
          lang: "en",
          openChat: true,
        },
        { "x-forwarded-for": "203.0.113.7" },
      ),
    ),
  );
  assert.equal(streamCalls.length, 1);
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  const error = events.find((event) => event.type === "error");
  assert.equal(error?.code, "provider_outage");
  assert.equal(events.at(-1).type, "done");
});

test("guest guarded fast-path turn reserves zero times", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls, guestReserveCalls } =
    makeHandlerHarness({
      resolveSession: async () => openGuestSession,
    });
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Where do I change workspace competitors?",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.equal(modelStreamCalls.length, 0);
  assert.equal(guestReserveCalls.length, 0);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.match(handlerDeltaText(events), /Workspace competitors/);
  assert.equal(events.at(-1).type, "done");
});

test("member guarded fast-path turn reserves zero times", async () => {
  const { handler, modelStreamCalls, reserveCalls, refundCalls } = makeHandlerHarness();
  const events = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Where do I change workspace competitors?",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.equal(modelStreamCalls.length, 0);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.equal(events.at(-1).type, "done");
});

test("open-chat bare English greetings are answered locally without model, tools, or quota", async () => {
  const toolCalls = [];
  const contextLoads = [];
  const { handler, modelStreamCalls, usageCalls, reserveCalls, refundCalls } = makeHandlerHarness({
    executeTool: async (...args) => {
      toolCalls.push(args);
      throw new Error("no tool expected for a greeting");
    },
    loadContextSnapshot: async (...args) => {
      contextLoads.push(args);
      return null;
    },
    loadBrain: async () => {
      contextLoads.push(["brain"]);
      return { version: 1, memories: [], playbooks: [], feedback: [], updatedAt: "" };
    },
  });
  for (const message of ["hi", "Hi!", "HELLO...", "hey there", "Good morning", "hi Raily"]) {
    const events = await readHandlerEvents(
      await handler(
        makeOpenChatRequest({ message, history: [], lang: "en", openChat: true }),
      ),
    );
    assert.equal(events.some((event) => event.type === "error"), false, message);
    const delta = handlerDeltaText(events);
    assert.match(delta, /^(Hi there|Good morning)!/, message);
    assert.ok(delta.length < 90, `${message}: ${delta}`);
    assert.equal(events.at(-1).type, "done", message);
  }
  assert.equal(modelStreamCalls.length, 0);
  assert.equal(toolCalls.length, 0);
  assert.equal(contextLoads.length, 0);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.equal(usageCalls.length, 0);
});

test("open-chat bare Thai greetings yield Thai text without model or guest quota", async () => {
  const toolCalls = [];
  const { handler, modelStreamCalls, usageCalls, reserveCalls, guestReserveCalls } =
    makeHandlerHarness({
      resolveSession: async () => openGuestSession,
      executeTool: async (...args) => {
        toolCalls.push(args);
        throw new Error("no tool expected for a greeting");
      },
    });
  for (const message of [
    "สวัสดี",
    "สวัสดีค่ะ",
    "สวัสดีครับ!",
    "หวัดดีจ้าา",
    "สวัสดีตอนเช้าค่ะ",
    "sawasdee krap",
  ]) {
    const events = await readHandlerEvents(
      await handler(
        makeOpenChatRequest({ message, history: [], lang: "th", openChat: true }),
      ),
    );
    assert.equal(events.some((event) => event.type === "error"), false, message);
    const delta = handlerDeltaText(events);
    assert.match(delta, /สวัสดีค่ะ/, message);
    assert.doesNotMatch(delta, /Sorry|ขออภัย ฉันไม่สามารถสร้างคำตอบ/, message);
    assert.equal(events.at(-1).type, "done", message);
  }
  assert.equal(modelStreamCalls.length, 0);
  assert.equal(toolCalls.length, 0);
  assert.equal(reserveCalls.length, 0);
  assert.equal(guestReserveCalls.length, 0);
  assert.equal(usageCalls.length, 0);
});

test("open-chat greeting plus a request takes the normal model route", async () => {
  const streamCalls = [];
  const { handler, reserveCalls } = makeHandlerHarness({
    callModelStream: async (messages, options) => {
      streamCalls.push(messages);
      const reply = /[\u0E00-\u0E7F]/.test(messages.at(-1)?.content ?? "")
        ? "ได้เลยค่ะ ร้านกาแฟของคุณน่าสนใจ คุยกันต่อได้เลยค่ะ"
        : "Sure, we can chat. Coffee sounds like a good place to start.";
      options?.onDelta?.(reply);
      return {
        ok: true,
        text: reply,
        model: "mock",
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
  });

  const englishEvents = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Hi, can we chat? I sell coffee.",
        history: [],
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.equal(streamCalls.length, 1);
  assert.match(handlerDeltaText(englishEvents), /we can chat/);
  assert.equal(englishEvents.at(-1).type, "done");

  const thaiEvents = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "สวัสดีค่ะ ช่วยเช็กราคากาแฟและบันทึกให้หน่อย",
        history: [],
        lang: "th",
        openChat: true,
      }),
    ),
  );
  assert.equal(streamCalls.length, 2);
  assert.match(handlerDeltaText(thaiEvents), /ร้านกาแฟของคุณน่าสนใจ/);
  assert.equal(thaiEvents.at(-1).type, "done");
  assert.equal(reserveCalls.length, 2);
});

test("open-chat follow-ups reach the model with ordered history and resolved reply language", async () => {
  const streamCalls = [];
  const { handler } = makeHandlerHarness({
    callModelStream: async (messages, options) => {
      streamCalls.push(messages.map((message) => ({ ...message })));
      const reply = /[\u0E00-\u0E7F]/.test(messages.at(-1)?.content ?? "")
        ? "ได้เลยค่ะ คุยเรื่องร้านกาแฟของคุณกันต่อได้เลยค่ะ"
        : "Coffee is a fine place to start. What part of the business takes most of your time?";
      options?.onDelta?.(reply);
      return {
        ok: true,
        text: reply,
        model: "mock",
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
  });

  const firstEvents = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({ message: "hi", history: [], lang: "en", openChat: true }),
    ),
  );
  const greetingEn = handlerDeltaText(firstEvents);
  assert.match(greetingEn, /Hi there!/);
  assert.equal(streamCalls.length, 0);

  const history2 = [
    { role: "user", content: "hi" },
    { role: "assistant", content: greetingEn },
  ];
  const secondEvents = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: "Can we chat? I sell coffee.",
        history: history2,
        lang: "en",
        openChat: true,
      }),
    ),
  );
  const reply2 = handlerDeltaText(secondEvents);
  assert.equal(streamCalls.length, 1);
  assert.equal(streamCalls[0][0].role, "system");
  assert.match(streamCalls[0][0].content, /Reply language: English\./);
  assert.match(streamCalls[0][0].content, /last message/i);
  assert.match(streamCalls[0][0].content, /intake checklist/i);
  assert.match(streamCalls[0][0].content, /at most one relevant question/i);
  assert.doesNotMatch(streamCalls[0][0].content, /humanizer|SKILL\.md/i);
  assert.deepEqual(
    streamCalls[0].slice(-3).map((message) => [message.role, message.content]),
    [
      ["user", "hi"],
      ["assistant", greetingEn],
      ["user", "Can we chat? I sell coffee."],
    ],
  );

  const thirdMessage = "Can you check what I should focus on first?";
  const history3 = [
    ...history2,
    { role: "user", content: "Can we chat? I sell coffee." },
    { role: "assistant", content: reply2 },
  ];
  const thirdEvents = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: thirdMessage,
        history: history3,
        lang: "en",
        openChat: true,
      }),
    ),
  );
  assert.match(handlerDeltaText(thirdEvents), /Coffee is a fine place to start/);
  assert.equal(streamCalls.length, 2);
  assert.match(streamCalls[1][0].content, /Reply language: English\./);
  assert.deepEqual(
    streamCalls[1].slice(-5).map((message) => [message.role, message.content]),
    [
      ["user", "hi"],
      ["assistant", greetingEn],
      ["user", "Can we chat? I sell coffee."],
      ["assistant", reply2],
      ["user", thirdMessage],
    ],
  );

  const thaiFirstEvents = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({ message: "สวัสดีครับ", history: [], lang: "th", openChat: true }),
    ),
  );
  const greetingTh = handlerDeltaText(thaiFirstEvents);
  assert.match(greetingTh, /สวัสดีค่ะ/);
  assert.equal(streamCalls.length, 2);

  const thaiSecondMessage = "ฉันขายกาแฟ ช่วยเช็คแนวทางให้หน่อยได้ไหม";
  const thaiSecondEvents = await readHandlerEvents(
    await handler(
      makeOpenChatRequest({
        message: thaiSecondMessage,
        history: [
          { role: "user", content: "สวัสดีครับ" },
          { role: "assistant", content: greetingTh },
        ],
        lang: "th",
        openChat: true,
      }),
    ),
  );
  assert.match(handlerDeltaText(thaiSecondEvents), /ร้านกาแฟของคุณ/);
  assert.equal(streamCalls.length, 3);
  assert.match(streamCalls[2][0].content, /Reply language: Thai\./);
  assert.deepEqual(
    streamCalls[2].slice(-3).map((message) => [message.role, message.content]),
    [
      ["user", "สวัสดีครับ"],
      ["assistant", greetingTh],
      ["user", thaiSecondMessage],
    ],
  );
});

// --- Guest public-web evidence receipt (publicEvidence) ---
// Fixtures only: every hosted name below is an invented .example publisher.

function makeWebSourceFixture(url, excerpt) {
  return {
    title: `Report at ${new URL(url).hostname}`,
    url,
    domain: new URL(url).hostname.replace(/^www\./, ""),
    checkedAt: new Date().toISOString(),
    ...(excerpt !== undefined ? { excerpt } : {}),
  };
}

const SYNDICATED_EXCERPT =
  "Sakura Kitchen serves its weekday lunch set in Asok for 199 baht, including soup, rice and a seasonal side dish.";
const SYNDICATED_EXCERPT_VARIANT =
  "SAKURA  KITCHEN serves its weekday lunch set in Asok for 199 baht including soup rice and a seasonal side dish!";
const DISTINCT_EXCERPT_B =
  "Reviews of Sakura Kitchen in Asok mention calm seating, quick weekday service and a lunch menu that changes with the season.";
const DISTINCT_EXCERPT_C =
  "Asok office workers often queue at Sakura Kitchen before noon because the lunch sets sell out quickly on most weekdays.";
const DISTINCT_EXCERPT_D =
  "The Sakura Kitchen lunch menu lists grilled fish, basil chicken and mushroom soup as the rotating weekday specials.";
const DISTINCT_EXCERPT_E =
  "Sakura Kitchen in Asok opens for lunch at eleven and takes its last weekday orders shortly before two in the afternoon.";

function makePublicWebHarness({ session, sources, citations, verifierResult, answer }) {
  const searchCalls = [];
  const streamCalls = [];
  const verifierCalls = [];
  const otherModelCalls = [];
  const harness = makeHandlerHarness({
    resolveSession: async () => session,
    searchWeb: async (query, options) => {
      searchCalls.push({ query, options });
      return { status: "ok", sources };
    },
    callModel: async (prompt) => {
      if (typeof prompt === "string" && prompt.includes("Verify the draft answer")) {
        verifierCalls.push(prompt);
        return {
          ok: true,
          text: JSON.stringify(verifierResult ?? { ok: true, citations }),
          model: "mock",
        };
      }
      otherModelCalls.push(prompt);
      return {
        ok: true,
        text: JSON.stringify({ needsWeb: false, publicQuery: null, clarification: null }),
        model: "mock",
      };
    },
    callModelStream: async (messages, options) => {
      streamCalls.push(messages);
      options?.onDelta?.(answer);
      return {
        ok: true,
        text: answer,
        model: "mock",
        usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      };
    },
  });
  return { ...harness, searchCalls, streamCalls, verifierCalls, otherModelCalls };
}

function makePublicWebRequest(message = "What is the current lunch price at Sakura in Asok today?") {
  return makeOpenChatRequest(
    { message, history: [], lang: "en", openChat: true },
    { "x-forwarded-for": "203.0.113.7" },
  );
}

function handlerCitations(events) {
  return events
    .filter((event) => event.type === "citations")
    .flatMap((event) => event.citations);
}

test("guest web claim citing one source gets one_group and ignores unrelated hits and question URLs", async () => {
  const sources = [
    makeWebSourceFixture("https://www.news-a.example/sakura-lunch", DISTINCT_EXCERPT_B),
    makeWebSourceFixture("https://news-b.example/sakura-lunch-copy", DISTINCT_EXCERPT_C),
    makeWebSourceFixture("https://news-c.example/asok-lunch-guide", DISTINCT_EXCERPT_D),
  ];
  const claim = "The current lunch price at Sakura in Asok is 199 baht.";
  const { handler, searchCalls, streamCalls, verifierCalls, otherModelCalls, guestReserveCalls, reserveCalls, refundCalls } =
    makePublicWebHarness({
      session: openGuestSession,
      sources,
      citations: [{ claim, evidenceIds: ["W1"] }],
      answer: claim,
    });
  const events = await readHandlerEvents(
    await handler(
      makePublicWebRequest(
        "What is the current lunch price at Sakura in Asok today? I saw https://supplied.example/sakura-lunch yesterday.",
      ),
    ),
  );

  assert.equal(searchCalls.length, 1);
  assert.equal(typeof searchCalls[0].query, "string");
  assert.ok(searchCalls[0].query.length > 0);
  assert.equal(streamCalls.length, 1);
  // Exactly the one existing verifier call: classifying evidence adds no LLM/network call.
  assert.equal(verifierCalls.length, 1);
  assert.equal(otherModelCalls.length, 0);
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);

  const webSourcesIndex = events.findIndex((event) => event.type === "web_sources");
  const verificationIndex = events.findIndex((event) => event.type === "verification");
  const citationsIndex = events.findIndex((event) => event.type === "citations");
  const deltaIndex = events.findIndex(
    (event) => event.type === "delta" && event.text.includes(claim),
  );
  assert.ok(webSourcesIndex !== -1 && webSourcesIndex < verificationIndex);
  assert.ok(verificationIndex < citationsIndex && citationsIndex < deltaIndex);
  assert.deepEqual(events[verificationIndex], { type: "verification", status: "verified" });
  assert.deepEqual(handlerCitations(events), [
    { claim, evidenceIds: ["W1"], publicEvidence: "one_group" },
  ]);
  assert.doesNotMatch(JSON.stringify(events), /corroborated|high_consensus/);
  assert.equal(events.at(-1).type, "done");
});

test("guest web claims are classified separately: syndicated copy, distinct hosts, host aliases, and unusable excerpts", async () => {
  const sources = [
    makeWebSourceFixture("https://www.news-a.example/sakura-lunch", SYNDICATED_EXCERPT),
    makeWebSourceFixture("https://news-b.example/sakura-lunch-copy", SYNDICATED_EXCERPT_VARIANT),
    makeWebSourceFixture("https://news-c.example/sakura-review", DISTINCT_EXCERPT_B),
    makeWebSourceFixture("https://news-d.example/asok-guide", DISTINCT_EXCERPT_C),
    makeWebSourceFixture("https://www.news-a.example/sakura-menu", DISTINCT_EXCERPT_D),
    makeWebSourceFixture("https://m.news-a.example/sakura-menu", DISTINCT_EXCERPT_E),
    makeWebSourceFixture("https://plain.example/sakura-no-excerpt"),
  ];
  const syndicatedClaim = "Sakura Kitchen serves its weekday lunch set in Asok for 199 baht.";
  const distinctClaim = "Sakura Kitchen is reviewed positively by Asok lunch visitors.";
  const aliasClaim = "The Sakura Kitchen lunch menu changes on weekdays.";
  const unusableClaim = "Sakura Kitchen has an online listing.";
  const { handler, verifierCalls, guestReserveCalls } = makePublicWebHarness({
    session: openGuestSession,
    sources,
    citations: [
      { claim: syndicatedClaim, evidenceIds: ["W1", "W2"] },
      { claim: distinctClaim, evidenceIds: ["W3", "W4"] },
      { claim: aliasClaim, evidenceIds: ["W5", "W6"] },
      { claim: unusableClaim, evidenceIds: ["W7"] },
    ],
    answer: [syndicatedClaim, distinctClaim, aliasClaim, unusableClaim].join(" "),
  });
  const events = await readHandlerEvents(await handler(makePublicWebRequest()));

  assert.equal(verifierCalls.length, 1);
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  const citations = handlerCitations(events);
  assert.deepEqual(citations, [
    { claim: syndicatedClaim, evidenceIds: ["W1", "W2"], publicEvidence: "one_group" },
    {
      claim: distinctClaim,
      evidenceIds: ["W3", "W4"],
      publicEvidence: "independence_unverified",
    },
    { claim: aliasClaim, evidenceIds: ["W5", "W6"], publicEvidence: "one_group" },
    { claim: unusableClaim, evidenceIds: ["W7"] },
  ]);
  assert.equal("publicEvidence" in citations[3], false);
  assert.doesNotMatch(JSON.stringify(events), /corroborated|high_consensus/);
  assert.equal(events.at(-1).type, "done");
});

test("guest web claim with identical short excerpts from different hosts stays independence_unverified", async () => {
  const sources = [
    makeWebSourceFixture("https://news-a.example/sakura-lunch", "Sakura lunch is 199 baht."),
    makeWebSourceFixture("https://news-b.example/sakura-lunch", "Sakura lunch is 199 baht."),
  ];
  const claim = "Sakura lunch is 199 baht.";
  const { handler } = makePublicWebHarness({
    session: openGuestSession,
    sources,
    citations: [{ claim, evidenceIds: ["W1", "W2"] }],
    answer: claim,
  });
  const events = await readHandlerEvents(await handler(makePublicWebRequest()));
  assert.deepEqual(handlerCitations(events), [
    { claim, evidenceIds: ["W1", "W2"], publicEvidence: "independence_unverified" },
  ]);
  assert.equal(events.at(-1).type, "done");
});

test("guest web excerpts sharing a long prefix but differing later stay independence_unverified while identical long copies collapse", async () => {
  // The divergence sits well beyond the former 512-character fingerprint
  // slice, so a prefix-based fingerprint would wrongly collapse W1 and W2.
  const longPrefix =
    "Sakura Kitchen serves weekday lunch sets in Asok with soup, rice, seasonal side dishes and calm seating for office workers. ".repeat(
      6,
    );
  assert.ok(longPrefix.length > 512);
  const identicalLongExcerpt = `${longPrefix}The lunch menu is printed at the counter every morning.`;
  const sources = [
    makeWebSourceFixture(
      "https://news-a.example/sakura-lunch",
      `${longPrefix}The weekday set costs 199 baht.`,
    ),
    makeWebSourceFixture(
      "https://news-b.example/sakura-lunch",
      `${longPrefix}The weekday set costs 299 baht.`,
    ),
    makeWebSourceFixture("https://news-c.example/sakura-menu", identicalLongExcerpt),
    makeWebSourceFixture("https://news-d.example/sakura-menu", identicalLongExcerpt),
  ];
  const distinctClaim = "Sakura Kitchen lunch pricing is reported for Asok office workers.";
  const identicalClaim = "The Sakura Kitchen lunch menu is listed for Asok visitors.";
  const { handler, verifierCalls, guestReserveCalls } = makePublicWebHarness({
    session: openGuestSession,
    sources,
    citations: [
      { claim: distinctClaim, evidenceIds: ["W1", "W2"] },
      { claim: identicalClaim, evidenceIds: ["W3", "W4"] },
    ],
    answer: `${distinctClaim} ${identicalClaim}`,
  });
  const events = await readHandlerEvents(await handler(makePublicWebRequest()));

  assert.equal(verifierCalls.length, 1);
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  assert.deepEqual(handlerCitations(events), [
    {
      claim: distinctClaim,
      evidenceIds: ["W1", "W2"],
      publicEvidence: "independence_unverified",
    },
    { claim: identicalClaim, evidenceIds: ["W3", "W4"], publicEvidence: "one_group" },
  ]);
  assert.doesNotMatch(JSON.stringify(events), /corroborated|high_consensus/);
  assert.equal(events.at(-1).type, "done");
});

test("guest web excerpts differing only by a numeric sign or decimal separator stay independence_unverified", async () => {
  const sources = [
    makeWebSourceFixture(
      "https://news-a.example/sakura-balance",
      "Sakura Kitchen reported a balance change of -199 baht for weekday lunch set buyers in Asok this week.",
    ),
    makeWebSourceFixture(
      "https://news-b.example/sakura-balance",
      "Sakura Kitchen reported a balance change of 199 baht for weekday lunch set buyers in Asok this week.",
    ),
    makeWebSourceFixture(
      "https://news-c.example/sakura-portion",
      "Sakura Kitchen lists its weekday lunch portion at 19.9 baht per guest for Asok office workers this week.",
    ),
    makeWebSourceFixture(
      "https://news-d.example/sakura-portion",
      "Sakura Kitchen lists its weekday lunch portion at 19 9 baht per guest for Asok office workers this week.",
    ),
  ];
  const signClaim = "Sakura Kitchen reported a balance change for weekday lunch buyers in Asok.";
  const decimalClaim = "Sakura Kitchen lists a weekday lunch portion price for Asok office workers.";
  const { handler, verifierCalls } = makePublicWebHarness({
    session: openGuestSession,
    sources,
    citations: [
      { claim: signClaim, evidenceIds: ["W1", "W2"] },
      { claim: decimalClaim, evidenceIds: ["W3", "W4"] },
    ],
    answer: `${signClaim} ${decimalClaim}`,
  });
  const events = await readHandlerEvents(await handler(makePublicWebRequest()));

  assert.equal(verifierCalls.length, 1);
  assert.deepEqual(handlerCitations(events), [
    { claim: signClaim, evidenceIds: ["W1", "W2"], publicEvidence: "independence_unverified" },
    {
      claim: decimalClaim,
      evidenceIds: ["W3", "W4"],
      publicEvidence: "independence_unverified",
    },
  ]);
  assert.equal(events.at(-1).type, "done");
});

test("guest web answer rejected by the verifier abstains with no citations or receipt", async () => {
  const sources = [
    makeWebSourceFixture("https://news-a.example/sakura-lunch", DISTINCT_EXCERPT_B),
    makeWebSourceFixture("https://news-b.example/asok-guide", DISTINCT_EXCERPT_C),
  ];
  const { handler, searchCalls, streamCalls, verifierCalls, guestReserveCalls, reserveCalls, refundCalls } =
    makePublicWebHarness({
      session: openGuestSession,
      sources,
      verifierResult: {
        ok: false,
        issues: [{ code: "unsupported_claim", detail: "Price is not supported" }],
      },
      answer: "The current lunch price at Sakura in Asok is 199 baht.",
    });
  const events = await readHandlerEvents(await handler(makePublicWebRequest()));

  assert.equal(searchCalls.length, 1);
  assert.equal(streamCalls.length, 1);
  assert.equal(verifierCalls.length, 1);
  assert.deepEqual(guestReserveCalls, [["hashed:203.0.113.7", "2026-01-15"]]);
  assert.equal(reserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.deepEqual(
    events.filter((event) => event.type === "verification"),
    [{ type: "verification", status: "abstained" }],
  );
  assert.equal(events.some((event) => event.type === "citations"), false);
  assert.doesNotMatch(JSON.stringify(events), /publicEvidence/);
  assert.match(handlerDeltaText(events), /do not contain enough evidence/);
  assert.equal(events.at(-1).type, "done");
});

test("member web answer keeps citations unchanged with no publicEvidence receipt", async () => {
  const sources = [
    makeWebSourceFixture("https://news-a.example/sakura-lunch", DISTINCT_EXCERPT_B),
    makeWebSourceFixture("https://news-b.example/asok-guide", DISTINCT_EXCERPT_C),
  ];
  const claim = "Sakura Kitchen is reviewed positively by Asok lunch visitors.";
  const { handler, verifierCalls, reserveCalls, refundCalls, guestReserveCalls } =
    makePublicWebHarness({
      session: openMemberSession,
      sources,
      citations: [{ claim, evidenceIds: ["W1", "W2"] }],
      answer: claim,
    });
  const events = await readHandlerEvents(await handler(makePublicWebRequest()));

  assert.equal(verifierCalls.length, 1);
  assert.deepEqual(reserveCalls, [["chat", "ws-1"]]);
  assert.equal(guestReserveCalls.length, 0);
  assert.equal(refundCalls.length, 0);
  assert.deepEqual(
    events.filter((event) => event.type === "verification"),
    [{ type: "verification", status: "verified" }],
  );
  const citations = handlerCitations(events);
  assert.deepEqual(citations, [{ claim, evidenceIds: ["W1", "W2"] }]);
  assert.equal(citations.every((citation) => !("publicEvidence" in citation)), true);
  assert.equal(events.at(-1).type, "done");
});
