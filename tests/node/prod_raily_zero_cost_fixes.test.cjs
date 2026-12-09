// Regression coverage for the zero-cost Raily and Overview fixes. The app
// sources are TypeScript, so each pure helper is extracted from its shipped
// file and evaluated directly — except the Jarvis budget regression, which
// loads the actual loop and registry modules (the loop now depends on the
// write-confirmation helpers, so slicing it would not resolve them). The
// LeadStudio render regression transpiles the component in memory and
// renders it with React's server renderer.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

const contracts = readWeb("lib/lead/contracts.ts");
const monitor = readWeb("lib/lead/monitor.ts");
const chatHandler = readWeb("lib/lead/chat-handler.ts");
const leadStudio = readWeb("components/live/lead-studio.tsx");

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function skipQuoted(source, start) {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length) {
    if (source[index] === "\\") {
      index += 2;
      continue;
    }
    if (source[index] === quote) return index;
    index += 1;
  }
  throw new Error(`Unterminated string at ${start}`);
}

function matchingParen(source, openIndex) {
  let depth = 0;
  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"' || char === "'" || char === "`") {
      index = skipQuoted(source, index);
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  throw new Error(`Unbalanced parentheses at ${openIndex}`);
}

function functionInfo(source, name) {
  const match = new RegExp(
    `^(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b`,
    "m",
  ).exec(source);
  if (!match) throw new Error(`Could not find function ${name}`);
  const start = match.index;
  const closeParen = matchingParen(source, source.indexOf("(", start));
  const bodyOpen = source.indexOf("{", closeParen);
  const bodyClose = source.indexOf("\n}", bodyOpen);
  if (bodyOpen < 0 || bodyClose < 0) throw new Error(`Could not find body of ${name}`);
  return { start, bodyOpen, bodyClose: bodyClose + 2 };
}

/** Rebuild a declaration with a plain JavaScript parameter list. */
function jsFunction(source, name, params) {
  const info = functionInfo(source, name);
  const declaration = source.slice(info.start, info.bodyOpen);
  const isAsync = /^(?:export\s+)?async\s+function/.test(declaration);
  const body = source.slice(info.bodyOpen, info.bodyClose);
  return `${isAsync ? "async " : ""}function ${name}(${params.join(", ")}) ${body}`;
}

function constText(source, name, terminator) {
  const match = new RegExp(`^(?:export\\s+)?const\\s+${name}\\b`, "m").exec(source);
  if (!match) throw new Error(`Could not find const ${name}`);
  const end = source.indexOf(terminator, match.index);
  if (end < 0) throw new Error(`Could not find end of const ${name}`);
  return source.slice(match.index, end + terminator.length);
}

function statementConst(source, name) {
  const match = new RegExp(`^(?:export\\s+)?const\\s+${name}\\b`, "m").exec(source);
  if (!match) throw new Error(`Could not find const ${name}`);
  let cursor = match.index;
  while (cursor < source.length) {
    const lineEnd = source.indexOf("\n", cursor);
    const line = source.slice(cursor, lineEnd < 0 ? source.length : lineEnd);
    if (line.trimEnd().endsWith(";")) {
      return source.slice(match.index, lineEnd < 0 ? source.length : lineEnd);
    }
    if (lineEnd < 0) break;
    cursor = lineEnd + 1;
  }
  throw new Error(`Could not find end of const ${name}`);
}

/** Strip the small TypeScript surface used by the extracted helpers. */
function stripTypes(code) {
  return code
    .replace(/\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*:\s*[^=;\n]+(?==)/g, "$1 $2 ")
    .replace(/new\s+(Set|Map)\s*<[^>\n]*>\s*\(/g, "new $1(")
    .replace(/\s+as\s+\{[^{}\n]*\}/g, "")
    .replace(/\s+as\s+[A-Za-z_$][\w$]*(?:<[^>\n]*>)?(?:\[\])?/g, "")
    .replace(/([A-Za-z0-9_$)\]])(!)(?=\s*[.;,\]])/g, "$1")
    .replace(/^export\s+/gm, "");
}

function evaluate(code) {
  return new Function(stripTypes(code))();
}

const textHelpers = evaluate(
  [
    statementConst(contracts, "RESIDUAL_HTML_TAG_RE"),
    statementConst(contracts, "HTML_ENTITY_RE"),
    jsFunction(contracts, "decodeHtmlEntity", ["entity"]),
    jsFunction(contracts, "decodeHtmlText", ["raw"]),
    jsFunction(contracts, "cleanTruncate", ["text", "maxLen"]),
    "return { decodeHtmlText, cleanTruncate };",
  ].join("\n"),
);

const quickLinks = evaluate(
  [
    jsFunction(contracts, "isSafeQuickLinkUrl", ["raw"]),
    constText(contracts, "QUICK_LINK_TEMPLATES", "\n};"),
    jsFunction(contracts, "buildAuthQuickLink", ["input"]),
    constText(monitor, "CHANNEL_TRIGGERS", "\n];"),
    jsFunction(monitor, "suggestAuthQuickLinksForContext", ["input"]),
    "return { buildAuthQuickLink, suggestAuthQuickLinksForContext };",
  ].join("\n"),
);

// Load the actual Jarvis loop (and the real platform-tool registry it
// consults for requiresWrite metadata) with the existing in-memory
// transpile pattern. Only data-boundary modules the registry imports are
// stubbed offline; the loop, registry, and write-confirmation helpers are
// the shipped code. Modules are cached per mocks object so the loop and
// this direct registry load share one registry instance.
const railDataMocks = {
  "@/lib/rail/url-safety": {
    assertPublicHttpUrl: async (raw) => ({ ok: true, url: raw }),
    isPrivateOrReservedIp: () => false,
  },
  "@/lib/data/items-query": {
    queryItems: async () => ({ items: [], total: 0, page: 1, pages: 1 }),
  },
  "@/lib/data/competitor-url-pilot": {
    saveCompetitorUrlTarget: async () => ({ targetId: "t-fixture" }),
    checkCompetitorUrl: async () => null,
    readCompetitorUrlTargets: async () => [],
    setCompetitorUrlDailyCheck: async () => null,
  },
  "@/lib/data/competitors": {
    addCompetitor: async (input) => ({ id: "c-fixture", name: input.name, urls: input.urls ?? [] }),
    listCompetitors: async () => [],
  },
};
const railModuleCache = new Map();
const railMocksIds = new WeakMap();
let railNextMocksId = 1;
function loadRailModule(relative, mocks = {}) {
  const filename = path.join(WEB, relative);
  if (!railMocksIds.has(mocks)) railMocksIds.set(mocks, railNextMocksId++);
  const cacheKey = `${railMocksIds.get(mocks)}:${filename}`;
  if (railModuleCache.has(cacheKey)) return railModuleCache.get(cacheKey);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      const base = path.join(WEB, id.slice(2));
      return loadRailModule(path.relative(WEB, fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      return loadRailModule(path.relative(WEB, fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`), mocks);
    }
    return require(id);
  };
  railModuleCache.set(cacheKey, loaded.exports);
  try {
    loaded._compile(compiled, filename);
  } catch (error) {
    railModuleCache.delete(cacheKey);
    throw error;
  }
  return loaded.exports;
}

const jarvis = loadRailModule("lib/rail/jarvis-loop.ts", railDataMocks);
const platformTools = loadRailModule("lib/rail/platform-tools.ts", railDataMocks);

const isSafeRailyHref = evaluate(
  `${jsFunction(leadStudio, "isSafeRailyHref", ["raw"])}; return isSafeRailyHref;`,
);

/** Transpile and load lead-studio.tsx with its data dependencies stubbed. */
function loadLeadStudio(source) {
  const captured = [];
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      jsx: ts.JsxEmit.React,
      jsxFactory: "__captureCreateElement",
      jsxFragmentFactory: "__captureFragment",
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const captureCreateElement = (type, config, ...children) => {
    const element = React.createElement(type, config, ...children);
    captured.push(element);
    return element;
  };
  const react = { ...React, createElement: captureCreateElement };
  const loaded = { exports: {} };
  const requireForStudio = (id) => {
    if (id === "react") return react;
    if (id === "@/lib/lead/contracts") {
      return {
        decodeHtmlText: (text) => text,
        isSafeQuickLinkUrl: () => true,
        MONITOR_SOURCES: [],
      };
    }
    if (id === "@/lib/format-date") return { formatDate: (value) => String(value ?? "") };
    if (id === "@/lib/rail/contracts") return { buildClientPageContext: () => ({}) };
    throw new Error(`Unexpected LeadStudio dependency: ${id}`);
  };
  const runTranspiled = new Function(
    "require",
    "module",
    "exports",
    "__captureCreateElement",
    "__captureFragment",
    transpiled,
  );
  runTranspiled(requireForStudio, loaded, loaded.exports, captureCreateElement, React.Fragment);
  return { LeadStudio: loaded.exports.LeadStudio, captured };
}

/** Apply React's sibling-key uniqueness rule to the rendered element tree. */
function findDuplicateKeys(elements) {
  const duplicates = new Set();
  const visited = new WeakSet();
  const checkSiblings = (children) => {
    const seen = new Set();
    for (const child of children) {
      if (!child || typeof child !== "object" || Array.isArray(child) || child.key == null) {
        continue;
      }
      const key = String(child.key);
      if (seen.has(key)) duplicates.add(key);
      seen.add(key);
    }
  };
  const visit = (node) => {
    if (!node || typeof node !== "object" || visited.has(node)) return;
    visited.add(node);
    if (Array.isArray(node)) {
      checkSiblings(node);
      node.forEach(visit);
      return;
    }
    const children = node.props?.children;
    if (Array.isArray(children)) {
      checkSiblings(children);
      children.forEach(visit);
    } else {
      visit(children);
    }
  };
  elements.forEach(visit);
  return [...duplicates];
}

function renderToolRunMessage(source, toolRuns) {
  const { LeadStudio, captured } = loadLeadStudio(source);
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => errors.push(args.map(String).join(" "));
  let html = "";
  try {
    html = renderToStaticMarkup(
      React.createElement(LeadStudio, {
        lang: "en",
        supportAvailable: false,
        workspaceName: "Acme",
        profile: null,
        personaReadiness: "ready",
        initialBrief: null,
        initialTodos: [],
        initialHistory: {
          messages: [
            {
              id: "msg-duplicate-tools",
              role: "assistant",
              content: "Added both todos.",
              payload: { toolRuns },
            },
          ],
        },
        canWrite: true,
        chatQuotaLabel: "10 / 10",
        cronQuotaLabel: "2 / 2",
      }),
    );
  } finally {
    console.error = originalError;
  }
  return { duplicates: findDuplicateKeys(captured), errors, html };
}

test("decodeHtmlText decodes entities and cleanTruncate ends on a word boundary", () => {
  assert.equal(textHelpers.decodeHtmlText("a&nbsp;&nbsp;b"), "a b");
  assert.equal(textHelpers.decodeHtmlText("&amp;"), "&");
  assert.equal(textHelpers.decodeHtmlText("&quot;quoted&quot;"), '"quoted"');
  assert.equal(textHelpers.decodeHtmlText("it&#39;s"), "it's");
  assert.equal(textHelpers.decodeHtmlText("price &#x20AC;5"), "price €5");
  assert.equal(textHelpers.decodeHtmlText("<b>bold</b><br>next"), "bold next");
  assert.equal(textHelpers.decodeHtmlText("a\u00a0\u00a0b"), "a b");
  assert.equal(textHelpers.decodeHtmlText("&nbsp; spaced &nbsp;"), "spaced");
  assert.equal(textHelpers.decodeHtmlText("a\u00a0\u00a0b").includes("\u00a0"), false);

  assert.equal(textHelpers.cleanTruncate("short", 10), "short");
  assert.equal(textHelpers.cleanTruncate("alpha beta gamma", 12), "alpha beta…");
  assert.equal(textHelpers.cleanTruncate("<b>alpha&nbsp;&nbsp;beta</b> gamma", 12), "alpha beta…");
  assert.equal(textHelpers.cleanTruncate("alpha beta gamma", 12).endsWith("…"), true);
  assert.equal(textHelpers.cleanTruncate("alpha beta gamma", 12).includes("gam"), false);
});

test("suggestAuthQuickLinksForContext filters saved channels to the matched trigger", () => {
  const saved = [
    { kind: "analytics", url: "https://analytics.example.com/reports", label: "Analytics" },
    { kind: "instagram", url: "https://instagram.com/unrelated", label: "Instagram" },
  ];

  const meta = quickLinks.suggestAuthQuickLinksForContext({
    message: "Please open Meta Ads for me",
    publicPersona: null,
    authChannels: saved,
    uncertain: true,
  });
  assert.deepEqual(meta.map((card) => card.channelKind), ["meta_ads"]);
  assert.equal(meta[0].url.startsWith("https://www.facebook.com/ads/library/"), true);
  assert.equal(meta.some((card) => card.url.includes("analytics.example.com")), false);
  assert.equal(meta.some((card) => card.url.includes("instagram.com/unrelated")), false);

  const line = quickLinks.suggestAuthQuickLinksForContext({
    message: "ช่วยเปิด LINE OA ให้ดูหน่อย",
    publicPersona: null,
    authChannels: saved,
    uncertain: true,
  });
  assert.deepEqual(line.map((card) => card.channelKind), ["line_oa"]);
  assert.equal(line[0].url, "https://manager.line.biz/");
  assert.equal(line.some((card) => card.url.includes("analytics.example.com")), false);

  const both = quickLinks.suggestAuthQuickLinksForContext({
    message: "Show Meta Ads and LINE OA",
    publicPersona: null,
    authChannels: saved,
    uncertain: true,
  });
  assert.deepEqual(both.map((card) => card.channelKind), ["meta_ads", "line_oa"]);

  const savedMeta = [
    { kind: "meta_ads", url: "https://business.facebook.com/adsmanager", label: "My ads" },
  ];
  const custom = quickLinks.suggestAuthQuickLinksForContext({
    message: "Meta Ads",
    publicPersona: null,
    authChannels: savedMeta,
    uncertain: true,
  });
  assert.equal(custom[0].url, "https://business.facebook.com/adsmanager");

  const fallback = quickLinks.suggestAuthQuickLinksForContext({
    message: "I need help getting access",
    publicPersona: null,
    authChannels: saved,
    uncertain: true,
  });
  assert.equal(fallback.some((card) => card.channelKind === "analytics"), true);
});

test("runJarvisTurn skips Round 2 when the budget left is under 5 seconds", async () => {
  // The read must be a tool registered in the real registry as read-only;
  // the loop partitions calls by that metadata, never by tool name.
  const registered = platformTools.getPlatformToolDefinition("search_workspace_items");
  assert.ok(registered, "search_workspace_items must be registered");
  assert.equal(registered.requiresWrite, false);

  let roundOneCalls = 0;
  let roundTwoCalls = 0;
  const executorCalls = [];
  const toolRun = {
    tool: "search_workspace_items",
    ok: true,
    titleEn: "Search items",
    titleTh: "ค้นหารายการ",
    summaryEn: "Found two matching items",
    summaryTh: "พบสองรายการ",
    dashboardEffect: "none",
  };

  // Deterministic clock: the model round consumes 100 ms of the 4,900 ms
  // budget, leaving 4,800 ms — under the 5,000 ms Round 2 threshold.
  let fakeNow = 1_700_000_000_000;
  const realDateNow = Date.now;
  Date.now = () => fakeNow;
  let result;
  try {
    result = await jarvis.runJarvisTurn({
      callModelStream: async () => {
        fakeNow += 100;
        roundOneCalls += 1;
        if (roundOneCalls === 1) {
          return {
            ok: true,
            text: '<raily-tool>{"tool":"search_workspace_items","args":{"query":"x"}}</raily-tool>',
          };
        }
        roundTwoCalls += 1;
        return { ok: true, text: "Round 2 should have been skipped" };
      },
      executeTool: async (name, args) => {
        executorCalls.push({ name, args: JSON.parse(JSON.stringify(args)) });
        return { run: toolRun, llmPayload: { ok: true, items: [] } };
      },
      messages: [],
      toolContext: {
        workspaceId: "ws",
        ownerId: "owner",
        accountId: "account",
        role: "owner",
        lang: "en",
        surface: "widget",
      },
      trustedCurrentUserText: "Search the workspace items for x",
      enableTools: true,
      totalBudgetMs: 4_900,
    });
  } finally {
    Date.now = realDateNow;
  }

  assert.equal(result.ok, true);
  assert.equal(roundOneCalls, 1);
  assert.equal(roundTwoCalls, 0);
  assert.deepEqual(executorCalls, [{ name: "search_workspace_items", args: { query: "x" } }]);
  assert.equal(result.toolRuns.length, 1);
  assert.deepEqual(result.dashboardEffects, []);
  assert.equal(result.rawWriteEnvelope, null);
  assert.match(result.text, /Completed tool runs/);
  assert.match(result.text, /Search items: done — Found two matching items/);
});

test("chat-handler keeps the 44s Raily budget and quota reporting on every path", () => {
  const jarvisCall = chatHandler.slice(chatHandler.indexOf("const jarvis = await runJarvisTurn({"));
  assert.ok(jarvisCall.length > 0, "chat-handler must call runJarvisTurn");
  const budgetAt = jarvisCall.indexOf("totalBudgetMs: 44_000");
  assert.ok(budgetAt > 0 && budgetAt < 1_200, "Raily turn must pass totalBudgetMs: 44_000");

  assert.match(chatHandler, /const wantsAuthLinks = AUTH_LINK_INTENT_RE\.test\(message\);/);
  assert.doesNotMatch(chatHandler, /AUTH_LINK_INTENT_RE\.test\(cleanReply\)/);

  const fallback = chatHandler.slice(
    chatHandler.indexOf("if (!jarvis.ok) {"),
    chatHandler.indexOf("const cleanReply ="),
  );
  assert.match(fallback, /if \(chatQuotaReserved\) \{/);
  assert.match(fallback, /refundBucketQuota\("chat", session\.workspaceId\)/);
  assert.match(fallback, /used:\s*chatQuota\.used - 1/);
  assert.match(fallback, /remaining:\s*chatQuota\.remaining \+ 1/);
  assert.match(fallback, /chatQuota,/);

  const success = chatHandler.slice(chatHandler.indexOf("const cleanReply ="));
  assert.match(success, /chatQuota,/);

  const returnedQuota = chatHandler.match(/chatQuota,/g) ?? [];
  assert.ok(returnedQuota.length >= 3, "quota-exhausted responses must also return chatQuota");
});

test("lead-studio renders only safe Markdown links and the error retry state", () => {
  assert.equal(isSafeRailyHref("https://example.com/path"), true);
  assert.equal(isSafeRailyHref("/live"), true);
  assert.equal(isSafeRailyHref("javascript:alert(1)"), false);
  assert.equal(isSafeRailyHref("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(isSafeRailyHref("//evil.example/path"), false);

  assert.match(leadStudio, /isSafeRailyHref\(href\)/);
  assert.match(leadStudio, /className="lead-md-link"/);
  assert.match(leadStudio, /target="_blank"/);
  assert.match(leadStudio, /className="lead-md-heading"/);
  assert.match(leadStudio, /className="lead-md-hr"/);

  assert.match(
    leadStudio,
    /msg\.role === "assistant" && msg\.content && !busy && !msg\.isError/,
  );
  assert.match(leadStudio, /className="lead-retry-btn"/);
  assert.match(leadStudio, /msg\.isError \? \(/);

  assert.match(leadStudio, /decodeHtmlText\(brief\.heroHighlight\.headline\)/);
  assert.match(leadStudio, /decodeHtmlText\(item\.title\)/);
  assert.ok((leadStudio.match(/decodeHtmlText\(/g) ?? []).length >= 6);

  assert.match(leadStudio, /el\.scrollTop = Math\.max\(0, node\.offsetTop - 12\);/);
  assert.match(leadStudio, /data-msg-role="assistant"/);
  assert.match(leadStudio, /\}, \[messages\]\);/);
});

test("lead-studio keys repeated tool runs and quick links by map index", () => {
  assert.ok(
    leadStudio.includes("msg.toolRuns.map((run, runIndex) =>"),
    "tool runs must expose their map index to the key",
  );
  assert.ok(
    leadStudio.includes("key={`${msg.id}-tool-${runIndex}-${run.tool}-${run.href}`}"),
    "the href tool-run key must include runIndex",
  );
  assert.ok(
    leadStudio.includes("key={`${msg.id}-tool-${runIndex}-${run.tool}-${run.summaryEn}`}"),
    "the summary tool-run key must include runIndex",
  );
  assert.ok(
    leadStudio.includes("msg.quickLinks.map((ql, qlIndex) =>"),
    "quick links must expose their map index to the key",
  );
  assert.ok(leadStudio.includes("key={`${msg.id}-ql-${qlIndex}-${ql.id}`}"));
  assert.ok(
    leadStudio.includes("brief.evidenceGaps.map((gap, gapIndex) =>"),
    "evidence gaps must expose their map index to the key",
  );
  assert.ok(leadStudio.includes("key={`${gapIndex}-${gap.source}:${gap.reason}`}"));

  const toolRuns = [1, 2].map((index) => ({
    tool: "create_todo",
    ok: true,
    titleEn: `Create todo ${index}`,
    titleTh: `Create todo ${index}`,
    summaryEn: `Todo ${index} added`,
    summaryTh: `Todo ${index} added`,
    href: "/live",
  }));
  const rendered = renderToolRunMessage(leadStudio, toolRuns);
  assert.match(rendered.html, /Create todo 1/);
  assert.match(rendered.html, /Create todo 2/);
  assert.deepEqual(rendered.duplicates, [], "two create_todo runs sharing /live need distinct keys");
  assert.deepEqual(
    rendered.errors.filter((entry) =>
      /Encountered two children with the same key|duplicate key/i.test(entry),
    ),
    [],
    "rendering the message must not log duplicate-key console errors",
  );

  const collided = renderToolRunMessage(leadStudio.replaceAll("${runIndex}-", ""), toolRuns);
  assert.ok(
    collided.duplicates.length > 0,
    "the duplicate-key harness must fail when the map index is removed",
  );
});

test("next.config caches fingerprinted fonts and preserves the existing config", async () => {
  const config = new Function(
    readWeb("next.config.ts")
      .replace(/^import type[^\n]*\n/m, "")
      .replace(/const nextConfig:\s*NextConfig\s*=/, "const nextConfig =")
      .replace(/export default nextConfig;/, "return nextConfig;"),
  )();

  assert.equal(config.poweredByHeader, false);
  assert.equal(config.devIndicators, false);
  assert.equal(config.reactStrictMode, true);
  assert.equal(config.agentRules, false);
  assert.deepEqual(config.experimental, { useTypeScriptCli: false, workerThreads: true });
  assert.deepEqual(config.allowedDevOrigins, ["127.0.0.1"]);
  assert.equal([".next", ".next-local-prod"].includes(config.distDir), true);

  const headers = await config.headers();
  const security = headers.find((entry) => entry.source === "/:path*");
  assert.ok(security, "the /:path* security header entry must remain");
  assert.deepEqual(
    Object.fromEntries(security.headers.map(({ key, value }) => [key, value])),
    {
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Content-Security-Policy":
        "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    },
  );

  const fonts = headers.find((entry) => entry.source === "/assets/fonts/:path*");
  assert.ok(fonts, "font assets must have their own header entry");
  assert.deepEqual(fonts.headers, [
    { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
  ]);

  assert.deepEqual(await config.redirects(), [
    { source: "/live/analysis", destination: "/live#raily", permanent: false },
    { source: "/live/ideas", destination: "/live#raily", permanent: false },
    { source: "/live/plan", destination: "/live#raily", permanent: false },
    { source: "/dashboard-live.html", destination: "/live", permanent: false },
    { source: "/dashboard.html", destination: "/live", permanent: false },
    { source: "/app/dashboard.html", destination: "/live", permanent: false },
  ]);
  assert.deepEqual(await config.rewrites(), {
    beforeFiles: [{ source: "/", destination: "/live" }],
  });
});
