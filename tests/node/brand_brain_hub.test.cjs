// Unified Brand Brain Hub + Market Hub view switcher + Fusion Chat page.
// Pure helpers and rendered output only (offline loader pattern from
// terms_ranking_accessibility.test.cjs); no Supabase, network, or DOM layout.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const read = (relative) => fs.readFileSync(path.join(WEB, relative), "utf8");

function load(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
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
      const target = [".tsx", ".ts"].map((ext) => base + ext).find((t) => fs.existsSync(t));
      if (target) return load(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = [".tsx", ".ts"].map((ext) => base + ext).find((t) => fs.existsSync(t));
      if (target) return load(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const brain = load(path.join(WEB, "lib/brand-brain.ts"));

/* ---------------- activation checklist calculation ---------------- */

test("hasCompletePersona needs business_name plus at least one other field", () => {
  assert.equal(brain.hasCompletePersona(null), false);
  assert.equal(brain.hasCompletePersona({}), false);
  assert.equal(brain.hasCompletePersona({ business_name: "ร้านกาแฟ" }), false);
  assert.equal(brain.hasCompletePersona({ business_name: "  ", products: "กาแฟ" }), false);
  assert.equal(brain.hasCompletePersona({ business_name: "ร้านกาแฟ", products: "  " }), false);
  assert.equal(brain.hasCompletePersona({ business_name: "ร้านกาแฟ", products: "กาแฟดริป" }), true);
  assert.equal(brain.hasCompletePersona({ business_name: "ร้านกาแฟ", audience: "วัยทำงาน" }), true);
  assert.equal(brain.hasCompletePersona({ business_name: "ร้านกาแฟ", market: "กรุงเทพฯ" }), true);
  assert.equal(brain.hasCompletePersona({ business_name: "ร้านกาแฟ", goals: "เพิ่มยอดขาย" }), true);
  assert.equal(brain.hasCompletePersona({ business_name: "ร้านกาแฟ", competitors: "ร้านข้างๆ" }), true);
});

test("countDistinctWorkspaceDocuments groups chunks by documentId or source identity", () => {
  const rows = [
    { source_type: "pdf", source_name: "Deck", source_url: null, metadata: { documentId: "d1" } },
    { source_type: "pdf", source_name: "Deck", source_url: null, metadata: { documentId: "d1" } },
    { source_type: "url", source_name: "คู่แข่ง A", source_url: "https://a.example", metadata: {} },
    { source_type: "url", source_name: "คู่แข่ง A", source_url: "https://a.example", metadata: {} },
    { source_type: "note", source_name: "โน้ต", source_url: null, metadata: null },
  ];
  assert.equal(brain.countDistinctWorkspaceDocuments(rows), 3);
  assert.equal(brain.countDistinctWorkspaceDocuments([]), 0);
});

test("activation checklist: empty workspace completes 0 / 4 with tab jumps", () => {
  const result = brain.computeActivationChecklist({
    personaComplete: false,
    documentCount: 0,
    competitorCount: 0,
    memoryCount: 0,
  });
  assert.equal(result.completed, 0);
  assert.equal(result.total, 4);
  assert.deepEqual(
    result.items.map((i) => [i.id, i.complete, i.target, i.tab]),
    [
      ["persona", false, 1, "persona"],
      ["files", false, 2, "files"],
      ["competitors", false, 2, "memory"],
      ["memory", false, 5, "memory"],
    ],
  );
});

test("activation checklist: thresholds are exact (>=2 files, >=2 competitors, >=5 memories)", () => {
  const below = brain.computeActivationChecklist({
    personaComplete: true,
    documentCount: 1,
    competitorCount: 1,
    memoryCount: 4,
  });
  assert.equal(below.completed, 1);
  const at = brain.computeActivationChecklist({
    personaComplete: true,
    documentCount: 2,
    competitorCount: 2,
    memoryCount: 5,
  });
  assert.equal(at.completed, 4);
  const above = brain.computeActivationChecklist({
    personaComplete: true,
    documentCount: 9,
    competitorCount: 7,
    memoryCount: 40,
  });
  assert.equal(above.completed, 4);
});

test("activation checklist: unavailable document read (null) is incomplete, not zero-claimed complete", () => {
  const result = brain.computeActivationChecklist({
    personaComplete: true,
    documentCount: null,
    competitorCount: 3,
    memoryCount: 6,
  });
  const files = result.items.find((i) => i.id === "files");
  assert.equal(files.count, null);
  assert.equal(files.complete, false);
  assert.equal(result.completed, 3);
});

/* ---------------- market view switcher ---------------- */

function Link({ href, children, ...rest }) {
  return React.createElement("a", { href, ...rest }, children);
}
const switcherMocks = {
  "next/link": Object.assign(Link, { default: Link }),
};

test("MarketViewSwitcher preserves keyword/profile/days/term and marks the active view", () => {
  const { MarketViewSwitcher } = load(
    path.join(WEB, "components/live/market-view-switcher.tsx"),
    switcherMocks,
  );
  const html = renderToStaticMarkup(
    React.createElement(MarketViewSwitcher, {
      lang: "th",
      current: "terms",
      keyword: "กาแฟ",
      profile: "p1",
      days: 7,
      term: "ดริป",
    }),
  );
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
  assert.equal(hrefs.length, 2);
  for (const href of hrefs) {
    const url = new URL(href, "http://trendrail.invalid");
    assert.equal(url.pathname, "/live/items");
    assert.equal(url.searchParams.get("keyword"), "กาแฟ");
    assert.equal(url.searchParams.get("profile"), "p1");
    assert.equal(url.searchParams.get("days"), "7");
    assert.equal(url.searchParams.get("term"), "ดริป");
  }
  assert.ok(hrefs[0].includes("view=items"));
  assert.ok(hrefs[1].includes("view=terms"));
  assert.ok(html.includes("รายการสัญญาณ"));
  assert.ok(html.includes("คำยอดนิยม"));
  assert.match(html, /aria-current="true"[^>]*>คำยอดนิยม|คำยอดนิยม/);
});

/* ---------------- route wiring (source contracts) ---------------- */

test("/live/items?view=terms renders TopTermsPanel; /live/terms stays compatible", () => {
  const items = read("app/live/(shell)/items/page.tsx");
  assert.ok(items.includes('sp.view === "terms"'), "items page must branch on view=terms");
  assert.ok(items.includes("TopTermsPanel"), "items page must render TopTermsPanel in terms view");
  assert.ok(items.includes("MarketViewSwitcher"), "items page must render the view switcher");
  assert.ok(items.includes('action="/live/items"'), "terms panel on items must submit to /live/items");

  const panel = read("components/live/top-terms-panel.tsx");
  assert.ok(panel.includes("TopTermsPanel"));
  assert.ok(panel.includes("researchItemsHref(scope.params, { q: row.word })"), "term click routes to /live/items?q=<word>");

  const terms = read("app/live/(shell)/terms/page.tsx");
  assert.ok(terms.includes("TopTermsPanel"), "/live/terms must render TopTermsPanel");
  assert.ok(terms.includes("MarketViewSwitcher"), "/live/terms must render switcher back to /live/items");
  assert.ok(terms.includes('current="terms"'));
});

test("dedicated /live/chat page reuses KnowledgeHub mode=chat and links to Brand Brain", () => {
  const chat = read("app/live/(shell)/chat/page.tsx");
  assert.ok(chat.includes('mode="chat"'));
  assert.ok(chat.includes("KnowledgeHub"));
  assert.ok(chat.includes('href="/live/knowledge"'));
  assert.ok(chat.includes("จัดการสมองแบรนด์"));

  const rail = read("components/rail/rail-chat.tsx");
  assert.ok(rail.includes('pathname === "/live/chat"'), "RailChat must hide on /live/chat");
  assert.ok(rail.includes('pathname === "/chat"'), "RailChat must still hide on /chat");
});

test("/live/chat reads handoffPrompt, prefills the chat draft, shows 4 starters, and matches register copy", () => {
  const chat = read("app/live/(shell)/chat/page.tsx");
  assert.ok(
    chat.includes("searchParams: Promise<{ handoffPrompt?: string | string[] }>"),
    "chat page must type searchParams handoffPrompt as string | string[]",
  );
  assert.match(chat, /Array\.isArray\(params\?\.handoffPrompt\)/);
  assert.match(chat, /\.trim\(\)\.slice\(0,\s*1000\)/, "handoffPrompt must be trimmed and capped at 1000 chars");
  assert.ok(chat.includes('mode="chat"'));
  assert.ok(chat.includes("workspaceReady={workspaceReady}"));
  assert.ok(
    chat.includes("initialHandoffPrompt={handoffPrompt}"),
    "chat page must pass the handoff prompt into KnowledgeHub chat mode",
  );

  const hub = read("components/workspace/knowledge-hub.tsx");
  // Prefill: only chat mode seeds the draft from the handoff prompt.
  assert.match(
    hub,
    /mode === "chat"\s*\?\s*initialHandoffPrompt\.trim\(\)\s*:\s*""/,
    "chat mode must initialize draft from initialHandoffPrompt.trim()",
  );
  assert.ok(hub.includes("buildPersonaDraftFromPrompt(initialHandoffPrompt)"), "hub persona-draft behavior stays");

  // Empty state starters: exactly 4 concise Thai marketing prompts, outline
  // buttons with explicit type and min-h-12, wrap-safe, sending on click.
  const startersBlock = hub.match(/CHAT_STARTER_PROMPTS[^=]*=\s*\[([\s\S]*?)\];/);
  assert.ok(startersBlock, "CHAT_STARTER_PROMPTS array must exist");
  const prompts = [...startersBlock[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(prompts.length, 4, `expected 4 starter prompts, got ${prompts.length}`);
  for (const prompt of prompts) {
    assert.match(prompt, /[\u0E00-\u0E7F]/, `starter prompt must be Thai: ${prompt}`);
    assert.ok(prompt.length <= 80, `starter prompt must be concise: ${prompt}`);
  }
  assert.ok(hub.includes("messages.length === 0 && !pending"), "starters render only in the empty state");
  const starterButtonBlock = hub.slice(hub.indexOf("CHAT_STARTER_PROMPTS.map"));
  assert.ok(starterButtonBlock.length > 0);
  const starterSnippet = starterButtonBlock.slice(0, 700);
  assert.match(starterSnippet, /<Button\b[^>]*type="button"/);
  assert.match(starterSnippet, /variant="outline"/);
  assert.match(starterSnippet, /min-h-12/);
  assert.match(starterSnippet, /sendMessage\(prompt\)/);
  assert.match(starterSnippet, /whitespace-normal \[overflow-wrap:anywhere\]/);
  assert.match(hub, /<div className="flex flex-wrap gap-2">\s*\{CHAT_STARTER_PROMPTS\.map/);

  // Register-matched politeness endings in the chat header + empty state.
  assert.ok(hub.includes('register === "khrap" ? "ครับ" : "ค่ะ"'), "register particle must switch ครับ/ค่ะ");
  assert.ok(hub.includes("แต่ละข้อ{registerParticle}"), "chat header description must end with the register particle");
  assert.ok(hub.includes("ยังไม่มีบทสนทนา{registerParticle}"), "empty-state copy must use the register particle");
  assert.ok(!hub.includes("แต่ละข้อค่ะ"), "chat header description must not hardcode ค่ะ");
  assert.ok(!hub.includes("ยังไม่มีบทสนทนาค่ะ"), "empty-state copy must not hardcode ค่ะ");
});

test("Brand Brain Hub loads real counts and renders checklist, tabs, shared form, and BrainSettings", () => {
  const page = read("app/live/(shell)/knowledge/page.tsx");
  // Real live counts, never fabricated.
  assert.ok(page.includes("readBusinessProfileResult"), "must read the business profile");
  assert.ok(page.includes("workspace_knowledge_chunks"), "must count distinct documents in workspace_knowledge_chunks");
  assert.ok(page.includes("listCompetitors()"), "must load active competitors via listCompetitors()");
  assert.ok(page.includes("readJarvisBrain"), "must count saved Raily Brain memories");
  assert.ok(page.includes("brainQuota"), "must load brainQuota");
  assert.ok(page.includes("computeActivationChecklist"));
  assert.ok(page.includes("hasCompletePersona"));
  assert.ok(page.includes('{checklist.completed} / 4'), "checklist must show exact X / 4 progress");
  assert.ok(page.includes('href="/live/chat"'), "checklist card must CTA to /live/chat");
  // Unified tabs.
  assert.ok(page.includes("BusinessProfileForm"), "persona tab must reuse BusinessProfileForm");
  assert.ok(page.includes("BrainSettings"), "memory tab must reuse BrainSettings");
  assert.ok(page.includes("?tab=") || page.includes("tab=${item.tab}"), "checklist must jump by tab");

  const hub = read("components/workspace/knowledge-hub.tsx");
  for (const tab of ["ไฟล์และลิงก์", "โปรไฟล์ธุรกิจ", "ความจำ Raily"]) {
    assert.ok(hub.includes(tab), `hub must provide the ${tab} tab`);
  }
  assert.ok(hub.includes('mode === "chat"'), "hub must support chat mode");
  assert.ok(hub.includes("personaForm"));
  assert.ok(hub.includes("memoryPanel"));

  const settings = read("app/live/(shell)/settings/page.tsx");
  assert.ok(settings.includes("<BusinessProfileForm"), "settings business section must reuse the shared form");
  const form = read("components/live/business-profile-form.tsx");
  assert.ok(form.includes('name="business_name"'));
  assert.ok(form.includes('name="tone"'));
});
