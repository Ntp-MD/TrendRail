// Cookie-banner Server Actions on public GET routes must not 405 in the
// proxy, and signalChatPrompt must cap a long summary at a whitespace
// boundary (~220 chars) without dropping the source line or exceeding 500.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");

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

function readWeb(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

// --------------------------------------------------------------------- proxy

class NextResponseStub {
  constructor(body = "", options = {}) {
    this.body = body;
    this.status = options.status ?? 200;
    this.headers = new Headers();
    this.cookies = { set() {} };
  }
  static next() {
    return new NextResponseStub();
  }
  static redirect(url) {
    const response = new NextResponseStub("", { status: 307 });
    response.location = String(url);
    return response;
  }
}

const { proxy } = load("apps/web/proxy.ts", {
  "next/server": { NextResponse: NextResponseStub },
  "@supabase/ssr": {
    createServerClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: { id: "owner-id" } }, error: null }),
      },
    }),
  },
  "@/lib/auth/app-access": { canAppAccess: async () => true },
  "@/lib/auth/next": {
    isWorkspaceInvitePath: () => false,
    loginPath: ({ next }) => `/login?next=${encodeURIComponent(next)}`,
  },
  "@/lib/auth/session-error": { isStaleSessionError: () => false },
  "@/lib/variant-core": { appVariant: () => "prod", isOpenAccess: () => false },
});

function request(url, method = "GET", headers = {}) {
  return {
    nextUrl: new URL(url),
    url,
    method,
    headers: new Headers(headers),
    cookies: { getAll: () => [], set() {} },
  };
}

const ACTION = { "next-action": "server-action-id" };

test("proxy allows Server Action POST on the CENTRAL GET route /chat", async () => {
  assert.equal(
    (await proxy(request("https://example.test/chat", "POST", ACTION))).status,
    200,
    "POST with next-action passes to the page handler",
  );
  assert.equal((await proxy(request("https://example.test/chat", "GET"))).status, 200);
});

test("proxy still 405s plain POST and other methods on /chat", async () => {
  assert.equal(
    (await proxy(request("https://example.test/chat", "POST"))).status,
    405,
    "plain POST without next-action stays 405",
  );
  assert.equal(
    (await proxy(request("https://example.test/chat", "POST", { "next-action": "" }))).status,
    405,
    "empty next-action stays 405",
  );
  assert.equal(
    (await proxy(request("https://example.test/chat", "PUT", ACTION))).status,
    405,
    "PUT stays 405 even with next-action",
  );
  assert.equal(
    (await proxy(request("https://example.test/chat", "DELETE", ACTION))).status,
    405,
    "DELETE stays 405 even with next-action",
  );
});

test("proxy allows Server Action POST on other CENTRAL GET routes only", async () => {
  for (const pathName of ["/api/central/search", "/api/cron/central-ingest"]) {
    assert.equal(
      (await proxy(request(`https://example.test${pathName}`, "POST", ACTION))).status,
      200,
      `POST with next-action allowed on ${pathName}`,
    );
    assert.equal(
      (await proxy(request(`https://example.test${pathName}`, "POST"))).status,
      405,
      `plain POST stays 405 on ${pathName}`,
    );
    assert.equal(
      (await proxy(request(`https://example.test${pathName}`, "PUT", ACTION))).status,
      405,
      `PUT stays 405 on ${pathName}`,
    );
  }
});

test("proxy allows Server Action POST on the RAIL GET route /api/rail/session only", async () => {
  assert.equal(
    (await proxy(request("https://example.test/api/rail/session", "POST", ACTION))).status,
    200,
    "POST with next-action allowed on /api/rail/session",
  );
  assert.equal(
    (await proxy(request("https://example.test/api/rail/session", "POST"))).status,
    405,
    "plain POST stays 405 on /api/rail/session",
  );
  assert.equal(
    (await proxy(request("https://example.test/api/rail/session", "PUT", ACTION))).status,
    405,
    "PUT stays 405 on /api/rail/session",
  );
  assert.equal(
    (await proxy(request("https://example.test/api/rail/session", "GET"))).status,
    200,
  );
});

test("proxy keeps POST routes POST-only (next-action grants nothing there)", async () => {
  // RAIL POST route.
  assert.equal(
    (await proxy(request("https://example.test/api/support-chat", "POST"))).status,
    200,
  );
  assert.equal(
    (await proxy(request("https://example.test/api/support-chat", "GET", ACTION))).status,
    405,
    "GET with next-action stays 405 on a POST route",
  );
  // CENTRAL POST route.
  assert.equal(
    (await proxy(request("https://example.test/api/central/chat", "POST"))).status,
    200,
  );
  assert.equal(
    (await proxy(request("https://example.test/api/central/chat", "GET", ACTION))).status,
    405,
    "GET with next-action stays 405 on /api/central/chat",
  );
});

test("proxy checks next-action in both public method blocks", () => {
  const src = readWeb("apps/web/proxy.ts");
  const occurrences = src.split('request.headers.get("next-action")').length - 1;
  assert.ok(occurrences >= 2, `expected next-action checks for RAIL and CENTRAL, got ${occurrences}`);
  assert.match(src, /expected === "GET"[\s\S]*request\.method === "POST"/);
  assert.match(src, /centralPublicMethod === "GET"[\s\S]*request\.method === "POST"/);
});

// --------------------------------------------------------------------- brief

const brief = load("apps/web/lib/phase4/in-platform-brief.ts", {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabaseAdmin must not be called in prompt tests");
    },
  },
});

function source(url, domain) {
  return { title: domain, url, source_domain: domain, source_tier: 1 };
}

function signalFor(title, summary, url = "https://example.com/bakery-lunch-rush") {
  const signals = brief.selectInPlatformBriefSignals(
    [
      {
        id: "chunk-1",
        cluster_key: "cluster-1",
        title,
        summary,
        lane: "media",
        confidence_tier: "high_consensus",
        source_count: 1,
        sources: [source(url, "example.com")],
        published_at: "2026-12-09T00:00:00.000Z",
      },
    ],
    null,
  );
  assert.equal(signals.length, 1);
  return signals[0];
}

const LONG_THAI_SUMMARY = "ตลาดอาหารเช้า คาเฟ่ ขนมปัง กาแฟ ชุดอาหารกลางวัน ".repeat(20).trim();

test("signalChatPrompt caps a long summary at a whitespace boundary, keeps source, <= 500", () => {
  const signal = signalFor("Bangkok bakery lunch rush", LONG_THAI_SUMMARY);
  const prompt = signal.chatPrompt;

  assert.ok(prompt.length <= 500, `prompt stays <= 500 chars, got ${prompt.length}`);
  const lines = prompt.split("\n");
  assert.equal(lines.length, 3, "intro, summary, source line");
  assert.equal(lines[2], `แหล่งที่มา: ${signal.sourceUrl}`, "source line is never dropped");
  assert.ok(lines[1].endsWith("…"), "truncated summary is marked with an ellipsis");

  const truncated = lines[1].slice(0, -1);
  assert.ok(truncated.length <= 220, `capped around 220 chars, got ${truncated.length}`);
  assert.ok(truncated.length > 150, `cap stays near 220, got ${truncated.length}`);
  assert.ok(
    LONG_THAI_SUMMARY.startsWith(truncated),
    "truncated summary is a clean prefix of the original",
  );
  assert.equal(
    LONG_THAI_SUMMARY.charAt(truncated.length),
    " ",
    "cut lands on a whitespace boundary, not mid-word",
  );
});

test("signalChatPrompt keeps title and source intact when summary and title are both long", () => {
  const longTitle = "Bangkok bakery cafe lunch sets for office workers during payday rush ".repeat(3).trim();
  const signal = signalFor(longTitle, LONG_THAI_SUMMARY);
  const prompt = signal.chatPrompt;

  assert.ok(prompt.length <= 500, `prompt stays <= 500 chars, got ${prompt.length}`);
  const lines = prompt.split("\n");
  assert.equal(lines[lines.length - 1], `แหล่งที่มา: ${signal.sourceUrl}`);
  assert.ok(lines[0].includes("ช่วยสรุปสัญญาณตลาดนี้"));
  assert.ok(prompt.includes("…"), "oversized summary is still ellipsis-marked");
});

test("signalChatPrompt leaves a short summary untouched (no ellipsis)", () => {
  const summary = "Bakery cafes sell lunch sets to office workers";
  const signal = signalFor("Bakery lunch rush", summary);
  const lines = signal.chatPrompt.split("\n");

  assert.equal(lines.length, 3);
  assert.ok(lines[0].includes("Bakery lunch rush"));
  assert.equal(lines[1], summary);
  assert.equal(lines[2], `แหล่งที่มา: ${signal.sourceUrl}`);
  assert.ok(!signal.chatPrompt.includes("…"), "no ellipsis when nothing was truncated");
  assert.ok(signal.chatPrompt.length <= 500);
});

test("signalChatPrompt omits an empty or title-duplicating summary without ellipsis", () => {
  for (const summary of ["", "Bakery lunch rush"]) {
    const signal = signalFor("Bakery lunch rush", summary);
    const lines = signal.chatPrompt.split("\n");
    assert.equal(lines.length, 2, `no summary line for ${JSON.stringify(summary)}`);
    assert.equal(lines[1], `แหล่งที่มา: ${signal.sourceUrl}`);
    assert.ok(!signal.chatPrompt.includes("…"));
    assert.ok(signal.chatPrompt.length <= 500);
  }
});

test("signalChatPrompt bounds a single-token long summary and keeps the source line", () => {
  const signal = signalFor("Bakery lunch rush", "x".repeat(600));
  const lines = signal.chatPrompt.split("\n");

  assert.ok(signal.chatPrompt.length <= 500, `got ${signal.chatPrompt.length}`);
  assert.equal(lines[lines.length - 1], `แหล่งที่มา: ${signal.sourceUrl}`);
  assert.ok(lines[1].endsWith("…"));
  assert.ok(lines[1].length <= 221, `single-token cap around 220, got ${lines[1].length}`);
});
