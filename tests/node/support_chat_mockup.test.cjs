// Rail support chat: mockup fixture coverage, shell wiring, and abuse guardrails.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.resolve(__dirname, "..", "..");
const web = path.join(root, "apps/web");

function read(rel) {
  return fs.readFileSync(path.join(web, rel), "utf8");
}

function loadTs(filename) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (id.startsWith("@/")) return loadTs(path.join(web, `${id.slice(2)}.ts`));
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`));
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const preview = loadTs(path.join(web, "lib/rail/preview.ts"));
const demo = loadTs(path.join(web, "lib/rail/demo.ts"));

test("mockup demo never shows workspace cards to a guest", () => {
  const guestPromo = demo.demoReply({
    message: "Any lunch promotion worth matching this week?",
    mode: "guest",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  assert.equal(
    guestPromo.some((step) => step.event.type === "workspace_card"),
    false,
    "guest promo must not read workspace facts",
  );
  assert.equal(
    guestPromo.some(
      (step) =>
        step.event.type === "actions" &&
        step.event.actions.some((action) => action.kind === "sign_in"),
    ),
    true,
    "guest promo offers sign-in to see collected records",
  );

  const guestData = demo.demoReply({
    message: "What data did we collect?",
    mode: "guest",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  assert.equal(
    guestData.some((step) => step.event.type === "workspace_card"),
    false,
    "guest data question must not leak collected records",
  );
  assert.equal(
    guestData.some(
      (step) =>
        step.event.type === "actions" &&
        step.event.actions.some((action) => action.kind === "sign_in"),
    ),
    true,
  );

  const goalQuestion = demo.demoReply({
    message: "What goal did we set?",
    mode: "member",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  assert.equal(
    goalQuestion.some((step) => step.event.type === "workspace_card"),
    false,
    "goal questions must not render a workspace fact card",
  );
  assert.equal(
    goalQuestion.some(
      (step) =>
        step.event.type === "delta" &&
        /raw data|collected data|ข้อมูลดิบ/i.test(step.event.text),
    ),
    true,
    "goal questions get the raw-data boundary reply",
  );
});

test("member demo shows collected records and the corrected Asok week", () => {
  const memberData = demo.demoReply({
    message: "What data did we collect?",
    mode: "member",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  const cards = memberData
    .filter((step) => step.event.type === "workspace_card")
    .map((step) => step.event.card);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].kind, "items");
  assert.match(cards[0].bodyEn, /collected/i);
  const correction = demo.demoReply({
    message: "I meant the Asok branch next week",
    mode: "member",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  const sources = correction
    .filter((step) => step.event.type === "web_sources")
    .flatMap((step) => step.event.sources);
  assert.equal(sources.length, 1);
  assert.match(sources[0].title, /Siam Kitchen/);
  assert.match(sources[0].title, /189/);
  assert.match(sources[0].url, /asok/);
});

test("member knowledge demo shows read-only tools, evidence, citations, and verification", () => {
  const steps = demo.demoReply({
    message: preview.MOCK_RAIL_CHAT.knowledge.promptEn,
    mode: "member",
    scenario: "knowledge",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  assert.ok(steps.some((step) => step.event.type === "status" && step.event.phase === "read_only_data"));
  assert.ok(steps.some((step) => step.event.type === "tool_result" && step.event.ok));
  assert.ok(steps.some((step) => step.event.type === "knowledge" && step.event.evidence.length === 2));
  assert.ok(steps.some((step) => step.event.type === "citations"));
  assert.ok(steps.some((step) => step.event.type === "verification" && step.event.status === "verified"));

  const guest = demo.demoReply({
    message: preview.MOCK_RAIL_CHAT.knowledge.promptEn,
    mode: "guest",
    scenario: "knowledge",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  assert.equal(guest.some((step) => step.event.type === "knowledge"), false);
});

test("mockup covers lexical lookup, memory, verifier abstention, and fallback", () => {
  const run = (scenario) => demo.demoReply({
    message: preview.MOCK_RAIL_CHAT.knowledge.promptEn,
    mode: "member",
    scenario,
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  const lexical = run("lexical");
  assert.ok(lexical.some((step) => step.event.type === "knowledge" && step.event.evidence.length === 1));
  assert.ok(lexical.some((step) => step.event.type === "citations"));

  const memory = run("memory");
  assert.ok(memory.some((step) => step.event.type === "memory_saved" && step.event.kind === "preference"));

  const abstained = run("verifier_failure");
  assert.ok(abstained.some((step) => step.event.type === "verification" && step.event.status === "abstained"));
  assert.equal(abstained.some((step) => step.event.type === "citations"), false);

  const fallback = run("fallback");
  assert.ok(fallback.some((step) => step.event.type === "tool_result" && !step.event.ok));
  assert.equal(fallback.some((step) => step.event.type === "knowledge"), false);
});

test("mockup fixture covers every review state with fixed data", () => {
  const data = preview.MOCK_RAIL_CHAT;
  assert.ok(data.workspace.name);
  assert.ok(data.records.items > 0);
  assert.ok(data.records.latest.length > 0);
  assert.ok(data.workspace.profileHref.includes("#business-profile"));
  assert.ok(data.offers.length >= 2);
  for (const offer of data.offers) {
    assert.ok(offer.shop && offer.price && offer.source.url && offer.source.publishedAt);
  }
  assert.ok(data.offers.some((offer) => offer.validUntil === "2026-11-30"));
  assert.ok(data.expiredOffer.validUntil < "2026-11-28");
  assert.ok(data.caption.en.length > 20 && data.caption.th.length > 20);
  assert.ok(data.shortCaption.en.length < data.caption.en.length);
  assert.ok(data.searchFailure.detailEn.length > 0);
  assert.ok(data.outage.detailEn.length > 0);
  assert.ok(data.secondWorkspace.records.items !== data.records.items);
  assert.ok(data.knowledge.promptEn && data.knowledge.answerEn);
  assert.ok(data.starterChips.some((chip) => chip.id === "knowledge"));
});

test("mockup starter and follow-up chips stay within product destinations", () => {
  const productMap = loadTs(path.join(web, "lib/rail/product-map.ts"));
  for (const chip of preview.MOCK_RAIL_CHAT.starterChips) {
    assert.ok(chip.promptTh && chip.promptEn);
  }
  for (const route of ["/login", "/live", "/live/analysis", "/live/plan", "/live/settings"]) {
    const mapper = productMap.railStarterChips(route, "member");
    assert.ok(mapper.length <= 2, `${route} offers at most two starters`);
  }
  const hrefs = [
    preview.MOCK_RAIL_CHAT.workspace.profileHref,
    ...preview.MOCK_RAIL_CHAT.actions.map((action) => action.href),
  ];
  for (const href of hrefs) {
    assert.ok(href.startsWith("/"), `mockup action must stay in-app: ${href}`);
  }
});

test("the panel is mounted at the root and spans guest and member pages", () => {
  const layout = read("app/layout.tsx");
  assert.match(layout, /<RailChat\b/);
  assert.match(layout, /rail-chat\.css/);
  assert.match(layout, /variant=\{variant\}/);
});

test("panel implements accessible, mobile-aware, IME-safe chat UX", () => {
  const panel = read("components/rail/rail-chat.tsx");
  for (const token of [
    "isComposing",
    "aria-live",
    "aria-expanded",
    "role=\"dialog\"",
    "visualViewport",
    "sessionStorage",
    "conversationStorageKey",
    "navigator.onLine",
    "railIsHiddenPath",
    "Copied",
    "Shorten",
    "Translate",
    "Retry",
    "Jump to latest",
    "data-docked",
    "rail-dock-btn",
  ]) {
    assert.ok(panel.includes(token), `rail chat panel missing ${token}`);
  }
  assert.doesNotMatch(panel, /webSearch/);
  assert.match(panel, /demo/);
  assert.match(panel, /scenario/i);
  assert.doesNotMatch(panel, /style=\{\{/);
});

test("docked panel lets Tab reach the report while compact keeps the focus trap", () => {
  const panel = read("components/rail/rail-chat.tsx");
  // The keyboard handler is bound to the panel and is dock-aware.
  assert.match(panel, /const onPanelKeyDown = useCallback/);
  assert.match(panel, /onKeyDown=\{onPanelKeyDown\}/);
  // Docked on desktop: Tab/Shift+Tab is not trapped, so it can traverse
  // between Raily and the report.
  assert.match(panel, /if \(docked && canDock\) return;/);
  // Compact panel keeps the focus trap (wrap from last back to first).
  assert.match(panel, /document\.activeElement === first/);
  assert.match(panel, /document\.activeElement === last/);
  // Escape closes the panel and returns focus to its launcher.
  assert.match(panel, /event\.key === "Escape"/);
  assert.match(panel, /launcherRef\.current\?\.focus\(\)/);
  // Dock/collapse is a pure state flip on a persistent transcript node, so the
  // draft (state + sessionStorage) and the reading position are retained.
  assert.match(panel, /setDocked\(\(value\) => !value\)/);
  assert.match(panel, /ref=\{scrollRef\}/);
  assert.doesNotMatch(panel, /setDocked\([^)]*\)[^;}]{0,80}scrollTop\s*=/);
});

test("the production stream boundary validates, limits, and stays guest-safe", () => {
  const route = read("app/api/support-chat/route.ts");
  assert.match(route, /export const maxDuration = 60/);
  assert.match(route, /createSupportChatHandler/);

  const handler = read("lib/rail/handler.ts");
  assert.match(handler, /validateChatRequest/);
  assert.match(handler, /SlidingWindowLimiter/);
  assert.match(handler, /InFlightGuard/);
  assert.match(handler, /text\/event-stream/);
  assert.match(handler, /encodeSseEvent/);
  assert.match(handler, /assessRailRequest/);
  assert.match(handler, /buildPublicSearchQuery/);
  assert.match(handler, /callServerLlmStream/);
  assert.match(handler, /appVariant\(\)/);
  assert.match(handler, /401/);
  assert.doesNotMatch(handler, /SUPABASE_SERVICE_ROLE_KEY|SENSENOVA_API_KEY/);
  assert.doesNotMatch(handler, /forceWeb/);

  const proxy = read("proxy.ts");
  assert.match(proxy, /"\/api\/support-chat"/);
  assert.match(proxy, /"\/api\/rail\/session"/);
  assert.match(proxy, /RAIL_PUBLIC_PATHS/);
});

test("SenseNova streaming is added without changing the JSON call path", () => {
  const adapter = read("lib/ai/adapters/sensenova-server.ts");
  assert.match(adapter, /export async function callServerSenseNovaStream/);
  assert.match(adapter, /stream:\s*true/);
  assert.match(adapter, /export async function callServerSenseNova\(/);
  assert.match(adapter, /response_format:\s*\{\s*type:\s*"json_object"\s*\}/);
});

test("rail CSS respects stacking, overlays, safe areas, and reduced motion", () => {
  const css = read("public/assets/css/rail-chat.css");
  assert.match(css, /@layer layout\s*\{/);
  assert.match(css, /--z-layer-floating/);
  assert.match(css, /--z-layer-overlay/);
  assert.match(css, /100dvh/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /body:has\(\.cookie-notice/);
  assert.match(css, /body:has\(\.job-overlay/);
  assert.match(css, /body:has\(\.bulk-bar/);
  assert.match(css, /@media print/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /!important/);
});

test("typed workspace readers keep empty and failure distinct", () => {
  const store = read("lib/ai/store.ts");
  assert.match(store, /readBusinessProfileResult/);
  assert.match(store, /"empty"/);
  assert.match(store, /"error"/);
  const readers = read("lib/rail/readers.ts");
  assert.match(readers, /readWorkspaceFacts/);
  assert.match(readers, /buildWorkspaceCards/);
  assert.match(readers, /ok \| empty \| error|status: "empty"/);
});

test("the mockup smoke audit opens the Rail panel", () => {
  const smoke = fs.readFileSync(path.join(root, "scripts/smoke_mockup.py"), "utf8");
  assert.match(smoke, /rail-launcher/);
  assert.match(smoke, /rail-panel/);
});

test("the focus toggle and permission chips are wired for members only", () => {
  const panel = read("components/rail/rail-chat.tsx");
  assert.match(panel, /const \[focusMode, setFocusMode\] = useState\(false\)/);
  assert.match(panel, /focusMode \? "workspace" : "global"/);
  assert.match(panel, /event\.type === "permission_request"/);
  assert.match(panel, /webDecision: "approve"/);
  assert.match(panel, /webDecision: "decline"/);
  assert.match(panel, /aria-pressed=\{focusMode\}/);
  assert.match(panel, /session\.mode === "member"/);

  const css = read("public/assets/css/rail-chat.css");
  assert.match(css, /\.rail-mode-row/);
});

test("new focus controls have English copy", () => {
  const i18n = loadTs(path.join(web, "lib/i18n.ts"));
  for (const key of [
    "ขออนุญาตค้นหาข้อมูลจากภายนอก",
    "ค้นหาเพิ่มจากเว็บ",
    "ไม่ต้องค้นหาเพิ่ม",
    "โฟกัสพื้นที่ทำงาน",
  ]) {
    assert.ok(i18n.EN[key], `missing EN mapping for ${key}`);
  }
});

test("permission chips use the question from their own message", () => {
  const panel = read("components/rail/rail-chat.tsx");
  assert.doesNotMatch(panel, /pendingApprovalRef/);
  assert.match(panel, /approvalFor: message\.permission\?\.question/);
});

test("focus mockup shows permission, approval, and refusal with no backend call", () => {
  const data = preview.MOCK_RAIL_CHAT;
  assert.ok(data.focus, "fixture must include focus copy");
  const base = {
    message: "What did we collect?",
    mode: "member",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  };

  const ask = demo.demoReply({ ...base, searchMode: "workspace" });
  const request = ask.find((step) => step.event.type === "permission_request");
  assert.ok(request && request.event.question.length > 0);
  assert.equal(ask.some((step) => step.event.type === "web_sources"), false);

  const approve = demo.demoReply({ ...base, searchMode: "workspace", webDecision: "approve" });
  const sources = approve.find((step) => step.event.type === "web_sources");
  assert.ok(sources);
  assert.deepEqual(
    sources.event.sources.map((source) => source.url),
    data.webSample.sources.map((source) => source.url),
  );

  const decline = demo.demoReply({ ...base, searchMode: "workspace", webDecision: "decline" });
  assert.ok(
    decline.some(
      (step) => step.event.type === "delta" && step.event.text === data.focus.declineEn,
    ),
  );

  const demoSource = read("lib/rail/demo.ts");
  assert.doesNotMatch(demoSource, /\bfetch\(|createClient|@supabase/);
});

test("focus mockup handles search failure, partial evidence, drafting, and private facts offline", () => {
  const data = preview.MOCK_RAIL_CHAT;
  const searchFailApprove = demo.demoReply({
    message: "Yes, search external sources",
    mode: "member",
    scenario: "search_error",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
    searchMode: "workspace",
    webDecision: "approve",
  });
  assert.ok(searchFailApprove.some((step) => step.event.type === "web_sources" && step.event.failed));
  assert.equal(
    searchFailApprove.some(
      (step) => step.event.type === "web_sources" && step.event.sources.length > 0,
    ),
    false,
    "search_error approval must not return sample web sources",
  );
  assert.ok(
    searchFailApprove.some(
      (step) => step.event.type === "error" && step.event.code === "search_failed",
    ),
  );

  const partialFocus = demo.demoReply({
    message: data.knowledge.partialPromptEn,
    mode: "member",
    scenario: "partial",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
    searchMode: "workspace",
  });
  assert.ok(partialFocus.some((step) => step.event.type === "knowledge" && step.event.evidence.length === 1));
  assert.ok(partialFocus.some((step) => step.event.type === "permission_request"));

  const partialGuest = demo.demoReply({
    message: data.knowledge.partialPromptEn,
    mode: "guest",
    scenario: "partial",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  assert.equal(partialGuest.some((step) => step.event.type === "knowledge"), false);

  const focusDraft = demo.demoReply({
    message: "Draft a lunch promotion caption",
    mode: "member",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
    searchMode: "workspace",
  });
  assert.ok(focusDraft.some((step) => step.event.type === "draft"));
  assert.equal(focusDraft.some((step) => step.event.type === "permission_request"), false);
});

test("panel resets Focus on new chat/scope change, keeps decision in turn, preserves draft, and announces once", () => {
  const panel = read("components/rail/rail-chat.tsx");
  assert.match(panel, /preservePermission:\s*true/);
  assert.match(panel, /permissionScopeEpoch/);
  assert.match(panel, /scopeEpochRef/);
  assert.match(panel, /announcedTurnRef/);
  assert.match(panel, /restoreDraftRef/);
  assert.match(panel, /rail-mode-label/);
  assert.match(panel, /rail-permission-outcome/);
  assert.match(panel, /summary,textarea/);
});

test("sales forecast mockup keeps the goal and prediction boundary", () => {
  const steps = demo.demoReply({
    message: "What will our sales be next month?",
    mode: "member",
    scenario: "normal",
    workspace: "a",
    pathname: "/live",
    uiLang: "en",
  });
  const text = steps
    .filter((step) => step.event.type === "delta")
    .map((step) => step.event.text)
    .join(" ");
  assert.match(text, /trend predictions/i);
  assert.equal(steps.some((step) => step.event.type === "permission_request"), false);
});
