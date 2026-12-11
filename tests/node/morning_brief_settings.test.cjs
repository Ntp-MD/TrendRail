// Morning Brief delivery adapter, live preview API, and Plan/Brief Settings
// wiring. Fully offline: a fake fetch backs the Resend/LINE transports, the
// persona scorer and brief builder are the real modules loaded through the
// TypeScript transpiler like the Phase 4 suite.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const NOW = new Date("2026-12-10T12:00:00.000Z");
const SECRET = "morning-brief-settings-test-secret";
const WS_A = "11111111-1111-4111-8111-111111111111";

function load(relativePath, mocks = {}) {
  const filename = path.resolve(ROOT, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "server-only") return {};
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      return load(
        base.endsWith(".ts") ? path.relative(ROOT, base) : `${path.relative(ROOT, base)}.ts`,
        mocks,
      );
    }
    if (id.startsWith("@/")) {
      return load(path.join("apps/web", id.slice(2)) + ".ts", mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const SERVER_MOCK = {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called when a store/client is injected");
    },
  },
};

const briefModule = load("apps/web/lib/phase4/morning-brief.ts", SERVER_MOCK);
const delivery = load("apps/web/lib/phase4/morning-brief-delivery.ts", SERVER_MOCK);
const settingsSection = load("apps/web/lib/settings-section.ts", SERVER_MOCK);

function readWeb(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function buildTestBrief() {
  return briefModule.buildMorningBrief({
    workspace: { id: WS_A, name: "Sakura House" },
    persona: {
      business_name: "Sakura House",
      products: "Japanese lunch sets and bakery bread",
      audience: "Office workers in Bangkok",
      goals: "Grow weekday lunch orders",
      watch_topics: ["office lunch"],
    },
    signals: [
      {
        title: "Bangkok office workers rush weekday lunch sets from bakery cafes",
        summary:
          "Office workers in Bangkok are buying Japanese lunch sets and bakery bread on weekdays",
        url: "https://example.com/office-lunch-rush",
      },
    ],
    competitorUpdates: [
      {
        competitorName: "Sushi House",
        offerLabel: "Weekday lunch set",
        price: 249,
        previousPrice: 299,
        currency: "THB",
        status: "changed",
      },
    ],
    unsubscribeSecret: SECRET,
    now: NOW,
  });
}

function fakeFetch(calls) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: "fake" }),
    };
  };
}

const FULL_ENV = {
  RESEND_API_KEY: "re_test_key",
  MORNING_BRIEF_FROM_EMAIL: "brief@trendrail.example",
  LINE_CHANNEL_ACCESS_TOKEN: "line_test_token",
  MORNING_BRIEF_UNSUBSCRIBE_SECRET: SECRET,
};

// ------------------------------------------------------- transport status

test("getMorningBriefTransportStatus reflects Resend/from, LINE token, unsubscribe secret", () => {
  assert.deepEqual(delivery.getMorningBriefTransportStatus(FULL_ENV), {
    emailConfigured: true,
    lineConfigured: true,
    unsubscribeConfigured: true,
  });

  // Email needs BOTH Resend key and sender address.
  assert.equal(
    delivery.getMorningBriefTransportStatus({ RESEND_API_KEY: "k" }).emailConfigured,
    false,
  );
  assert.equal(
    delivery.getMorningBriefTransportStatus({ MORNING_BRIEF_FROM_EMAIL: "a@b.co" })
      .emailConfigured,
    false,
  );
  assert.equal(
    delivery.getMorningBriefTransportStatus({
      RESEND_API_KEY: "  ",
      MORNING_BRIEF_FROM_EMAIL: "a@b.co",
    }).emailConfigured,
    false,
  );

  // Unsubscribe secret falls back through MORNING_BRIEF_SECRET and CRON_SECRET.
  assert.equal(
    delivery.getMorningBriefTransportStatus({ MORNING_BRIEF_SECRET: "s" })
      .unsubscribeConfigured,
    true,
  );
  assert.equal(
    delivery.getMorningBriefTransportStatus({ CRON_SECRET: "s" }).unsubscribeConfigured,
    true,
  );
  assert.deepEqual(delivery.getMorningBriefTransportStatus({}), {
    emailConfigured: false,
    lineConfigured: false,
    unsubscribeConfigured: false,
  });
});

// ------------------------------------------------------------- deliverer

test("createMorningBriefDeliverer sends Email via Resend with List-Unsubscribe header", async () => {
  const calls = [];
  const deliverer = delivery.createMorningBriefDeliverer({
    env: FULL_ENV,
    fetch: fakeFetch(calls),
    emailRecipient: "owner@example.com",
  });
  const built = buildTestBrief();
  assert.ok(built.unsubscribeUrl, "brief carries an unsubscribe URL");

  const result = await deliverer(built, {
    workspace_id: WS_A,
    morning_brief_enabled: true,
    morning_brief_channel: "email",
  });
  assert.equal(result.delivered, true);
  assert.equal(result.emailDelivered, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.resend.com/emails");
  assert.equal(calls[0].init.method, "POST");
  assert.equal(calls[0].init.headers.Authorization, "Bearer re_test_key");
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.from, "brief@trendrail.example");
  assert.deepEqual(body.to, ["owner@example.com"]);
  assert.equal(body.subject, built.subject);
  assert.ok(body.html.includes("Sakura House") || body.html.includes("lunch"));
  assert.ok(
    body.headers["List-Unsubscribe"].includes(built.unsubscribeUrl),
    `List-Unsubscribe carries the URL: ${body.headers["List-Unsubscribe"]}`,
  );
});

test("createMorningBriefDeliverer sends LINE Flex Message via push API; both sends twice", async () => {
  const calls = [];
  const deliverer = delivery.createMorningBriefDeliverer({
    env: FULL_ENV,
    fetch: fakeFetch(calls),
    lineUserId: "U0123456789abcdef",
  });
  const built = buildTestBrief();

  const lineResult = await deliverer(built, {
    workspace_id: WS_A,
    morning_brief_enabled: true,
    morning_brief_channel: "line",
  });
  assert.equal(lineResult.delivered, true);
  assert.equal(lineResult.lineDelivered, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.line.me/v2/bot/message/push");
  assert.equal(calls[0].init.headers.Authorization, "Bearer line_test_token");
  const lineBody = JSON.parse(calls[0].init.body);
  assert.equal(lineBody.to, "U0123456789abcdef");
  assert.equal(lineBody.messages.length, 1);
  assert.equal(lineBody.messages[0].type, "flex");

  const bothCalls = [];
  const bothDeliverer = delivery.createMorningBriefDeliverer({
    env: FULL_ENV,
    fetch: fakeFetch(bothCalls),
    recipients: {
      [WS_A]: { email: "owner@example.com", lineUserId: "U0123456789abcdef" },
    },
  });
  const bothResult = await bothDeliverer(built, {
    workspace_id: WS_A,
    morning_brief_enabled: true,
    morning_brief_channel: "both",
  });
  assert.equal(bothResult.delivered, true);
  assert.equal(bothResult.emailDelivered, true);
  assert.equal(bothResult.lineDelivered, true);
  assert.equal(bothCalls.length, 2);
});

test("createMorningBriefDeliverer never fakes delivery when unconfigured", async () => {
  const calls = [];
  const built = buildTestBrief();

  const empty = delivery.createMorningBriefDeliverer({ env: {}, fetch: fakeFetch(calls) });
  const emptyResult = await empty(built, {
    workspace_id: WS_A,
    morning_brief_enabled: true,
    morning_brief_channel: "email",
  });
  assert.equal(emptyResult.delivered, false);
  assert.equal(emptyResult.reason, "unconfigured");
  assert.equal(calls.length, 0, "no network call is made when unconfigured");

  // Env configured but no recipient anywhere -> still unconfigured, no fake send.
  const noRecipient = delivery.createMorningBriefDeliverer({
    env: FULL_ENV,
    fetch: fakeFetch(calls),
  });
  const noRecipientResult = await noRecipient(built, {
    workspace_id: WS_A,
    morning_brief_enabled: true,
    morning_brief_channel: "both",
  });
  assert.equal(noRecipientResult.delivered, false);
  assert.equal(noRecipientResult.reason, "unconfigured");
  assert.equal(calls.length, 0);

  // Channel off is disabled, not delivered.
  const offResult = await noRecipient(built, {
    workspace_id: WS_A,
    morning_brief_enabled: true,
    morning_brief_channel: "off",
  });
  assert.equal(offResult.delivered, false);
  assert.equal(offResult.reason, "disabled");
});

// ------------------------------------------------------------ wiring

test('"brief" is a Settings section and wired into links/page/component', () => {
  assert.ok(
    settingsSection.SETTINGS_SECTIONS.includes("brief"),
    `SETTINGS_SECTIONS: ${settingsSection.SETTINGS_SECTIONS.join(",")}`,
  );
  assert.equal(settingsSection.isSettingsSection("brief"), true);
  assert.equal(
    settingsSection.settingsSectionHref("brief"),
    "/live/settings?section=brief",
  );

  const links = readWeb("apps/web/components/live/settings-links.tsx");
  assert.ok(links.includes('settingsSectionHref("brief")'), "settings-links href");
  assert.ok(links.includes("Morning Brief และแพ็กเกจ"), "settings-links label");
  assert.ok(links.includes('section: "brief"'), "settings-links section");

  const page = readWeb("apps/web/app/live/(shell)/settings/page.tsx");
  assert.ok(page.includes("BriefPlanSettings"), "page renders BriefPlanSettings");
  assert.ok(page.includes('section === "brief"'), "page gates on brief section");
  assert.ok(page.includes("canManageItems"), "page passes canManageItems");
  assert.ok(page.includes("isSystemOwner={systemOwner}"), "page passes isSystemOwner");

  const componentPath = path.join(
    ROOT,
    "apps/web/components/live/brief-plan-settings.tsx",
  );
  assert.ok(fs.existsSync(componentPath), "brief-plan-settings.tsx exists");
  const component = fs.readFileSync(componentPath, "utf8");
  assert.ok(component.includes("/api/workspace/brief/preview"), "component loads preview");
  assert.ok(component.includes("/api/workspace/tier"), "component saves via tier PATCH");
  assert.ok(component.includes('type="button"') || component.includes('type="button"'), "buttons typed");
  assert.ok(component.includes("min-h-11"), "touch targets min-h-11");
  assert.ok(component.includes('role="status"'), "inline status feedback");
  assert.ok(component.includes("aria-busy"), "busy state exposed");
  assert.ok(component.includes("Email (Resend)"), "Email transport badge");
  assert.ok(component.includes("LINE OA"), "LINE transport badge");
  assert.ok(component.includes("ลิงก์ยกเลิกรับ"), "unsubscribe badge");
  assert.ok(component.includes("/admin"), "system owner admin link");
});

test("preview route exists with runtime, no-store, workspace scope, real brief build", () => {
  const routePath = path.join(ROOT, "apps/web/app/api/workspace/brief/preview/route.ts");
  assert.ok(fs.existsSync(routePath), "preview route.ts exists");
  const route = readWeb("apps/web/app/api/workspace/brief/preview/route.ts");
  assert.match(route, /export const runtime = "nodejs"/);
  assert.match(route, /export const dynamic = "force-dynamic"/);
  assert.ok(route.includes('"Cache-Control": "no-store"'), "no-store header");
  assert.ok(route.includes("activeWorkspaceId"), "scopes to active workspace");
  assert.ok(route.includes("getWorkspaceTierSettings"), "loads tier settings");
  assert.ok(route.includes("createSupabaseMorningBriefStore"), "uses Supabase brief store");
  assert.ok(route.includes("getPersona"), "loads persona");
  assert.ok(route.includes("listRecentSignals"), "loads recent signals");
  assert.ok(route.includes("listCompetitorUpdates"), "loads competitor updates");
  assert.ok(route.includes("buildMorningBrief"), "builds a real MorningBrief");
  assert.ok(
    route.includes("unsubscribeSecret: morningBriefUnsubscribeSecret() || null"),
    "signed unsubscribe secret wiring",
  );
  assert.ok(route.includes("getMorningBriefTransportStatus"), "returns transport status");
  assert.ok(route.includes("getTierEntitlements"), "returns entitlements");
});

test("cron route passes deliver only when a transport is configured", () => {
  const cron = readWeb("apps/web/app/api/cron/morning-brief/route.ts");
  assert.ok(cron.includes("getMorningBriefTransportStatus"), "cron reads transport status");
  assert.ok(cron.includes("createMorningBriefDeliverer"), "cron builds the real deliverer");
  assert.ok(cron.includes("runMorningBriefCron"), "cron still runs runMorningBriefCron");
  assert.ok(cron.includes("emailConfigured"), "cron gates on emailConfigured");
  assert.ok(cron.includes("lineConfigured"), "cron gates on lineConfigured");
});
