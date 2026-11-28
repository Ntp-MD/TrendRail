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
const demoMod = loadTs(path.join(web, "lib/rail/demo.ts"));
const productMap = loadTs(path.join(web, "lib/rail/product-map.ts"));

test("Raily prompt embeds Answer -> Detail -> Next Step rules with zero e-commerce terms", () => {
  const prompt = promptMod.RAIL_CONCIERGE_SYSTEM_PROMPT;
  for (const phrase of [
    'You are Raily (Nong Raily), TrendRail\'s AI assistant and workflow guide with the persona of a "Knowledgeable Friend."',
    "### 1. Core Framework (Answer → Detail → Next Step):",
    "### 2. Tone, Persona & Mobile Formatting:",
    "### 3. Edge Cases & Friction Handling:",
    "Curate down to a maximum of 2 top choices",
    'Never end with open-ended, passive sign-offs like "Let me know if you have questions."',
  ]) {
    assert.ok(prompt.includes(phrase), `missing prompt section: ${phrase}`);
  }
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
    workspaceName: "Sakura House",
    lang: "en",
  });
  assert.equal(summary.length, 3);
  for (const line of summary) assert.ok(!line.includes("\n"));
  assert.match(summary[0], /Sakura House/);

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
  assert.match(ui, /<h2 id="rail-title">Raily<\/h2>/);
  assert.match(ui, /<span className="rail-launcher-label">Raily<\/span>/);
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
