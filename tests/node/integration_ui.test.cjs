// Integrations page controls. The first two tests are the brief's static structure checks;
// the rest load the real component and render it with fixtures + mocked server actions so
// the assertions cover rendered markup rather than a bare string existence check.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const COMPONENT = path.resolve(WEB, "components/live/integration-setup.tsx");
const PAGE = path.resolve(WEB, "app/live/(shell)/sources/page.tsx");

/** Transpile a local TS/TSX module with JSX; callers inject the server-action boundary. */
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
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      const base = path.resolve(WEB, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return load(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return load(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const i18n = load(path.resolve(WEB, "lib/i18n.ts"));
const { tr } = i18n;

const calls = [];
const actionMocks = {
  requestOpenBrowser: async (sourceId) => {
    calls.push(["open", sourceId]);
    return "req-fixture";
  },
  requestTestConnection: async (sourceId, key) => {
    calls.push(["test", sourceId, key]);
    return { ok: true, message: "Connection successful" };
  },
  saveIntegrationKey: async (sourceId, key) => {
    calls.push(["save", sourceId, key]);
  },
  toggleSource: async (sourceId, enabled) => {
    calls.push(["toggle", sourceId, enabled]);
  },
};
const providerMocks = {
  useT: () => (thai) => tr("en", thai),
  T: ({ th }) => React.createElement(React.Fragment, null, tr("en", th)),
};
const componentModule = load(COMPONENT, {
  "next/navigation": { useRouter: () => ({ refresh() {} }) },
  "@/app/live/(shell)/sources/actions": actionMocks,
  "@/components/i18n/language-provider": providerMocks,
});
const { IntegrationSetup, resultCopy } = componentModule;

const HELP_API = {
  mode: "api",
  providerUrl: "https://bsky.app/",
  steps: ["เปิดเว็บ provider", "สร้าง token", "วาง token ในช่อง API key"],
};
const HELP_BROWSER = {
  mode: "browser",
  providerUrl: "https://www.tiktok.com/",
  steps: ["เปิดเว็บ provider", "เข้าสู่ระบบ"],
};
const SETTING = { sourceId: "S01", enabled: false, keyHint: "1234" };

function render(overrides = {}) {
  const props = {
    sourceId: "S01",
    setting: SETTING,
    help: HELP_API,
    canConfigure: true,
    simulate: false,
    pollRequest: async () => null,
    ...overrides,
  };
  return renderToStaticMarkup(React.createElement(IntegrationSetup, props));
}

test("integration-setup.tsx has the required control structure", () => {
  const source = fs.readFileSync(COMPONENT, "utf8");
  assert.match(source, /target="_blank"/, "provider link opens a new tab");
  assert.match(source, /rel="noopener noreferrer"/, "provider link is safe");
  assert.match(source, /requestTestConnection\s*\(/, "calls the test-connection action");
  assert.match(source, /requestOpenBrowser\s*\(/, "calls the open-browser action");
  assert.match(source, /aria-expanded=/, "the disclosure exposes its expanded state");
  assert.match(source, /MAX_POLLS/, "the poll has a bounded attempt budget");
  assert.match(source, /MAX_MISSES/, "repeated null snapshots end the poll");
  assert.match(source, /REQUEST_STATUS_UNAVAILABLE/, "the poll ends in a terminal state");
});

test("sources page renders IntegrationSetup with setting and help", () => {
  const source = fs.readFileSync(PAGE, "utf8");
  assert.match(source, /<IntegrationSetup\b/, "page renders the component");
  assert.match(source, /setting=\{/, "page passes setting");
  assert.match(source, /help=\{/, "page passes help");
});

test("api mode renders a disclosure, a safe provider link, and key controls", () => {
  const html = render();
  assert.match(html, /aria-expanded="false"/, "disclosure starts collapsed");
  assert.match(html, /How to set up/, "disclosure is translated in EN");
  assert.match(
    html,
    /href="https:\/\/bsky\.app\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
    "provider link carries both safety attributes",
  );
  assert.match(html, /type="password"/, "key field masks the typed credential");
  assert.match(html, /Test connection/, "test button is present");
  assert.match(html, /Save/, "save button is present");
  assert.match(html, /1234/, "only the key hint is shown");
  assert.doesNotMatch(html, /supersecretvalue/, "no credential value is rendered");
});

test("browser mode renders login and session-test buttons, not key controls", () => {
  const html = render({
    sourceId: "tiktok",
    setting: { sourceId: "tiktok", enabled: true, keyHint: null },
    help: HELP_BROWSER,
  });
  assert.match(html, /Open browser to sign in/);
  assert.match(html, /Sign in again to test session/, "session button is honest about reopening the browser");
  assert.match(html, /Testing the session reopens the browser to sign in again\./);
  assert.doesNotMatch(html, />Test session</, "the old misleading label is gone");
  assert.match(html, /https:\/\/www\.tiktok\.com\//);
  assert.doesNotMatch(html, /type="password"/);
  assert.doesNotMatch(html, /Test connection/);
});

test("none mode renders only an enable switch, with no disclosure or key input", () => {
  const html = render({ help: null });
  assert.match(html, /role="switch"/);
  assert.match(html, /aria-checked="false"/);
  assert.doesNotMatch(html, /aria-expanded=/);
  assert.doesNotMatch(html, /type="password"/);
});

test("only action controls are disabled when workspaces are unavailable", () => {
  const html = render({ canConfigure: false });
  assert.match(html, /Managing sources requires permission in this workspace\./);
  assert.match(html, /disabled/, "at least one action control is gated");
  const toggle = html.match(/<button[^>]*setup-how-toggle[^>]*>/)?.[0] ?? "";
  assert.ok(toggle, "the how-to disclosure is rendered");
  assert.doesNotMatch(toggle, /disabled/, "instructions stay readable without a workspace");
});

test("unknown server messages never leak raw English into the Thai UI", () => {
  const th = (source) => tr("th", source);
  const en = (source) => tr("en", source);
  assert.equal(resultCopy("Some mystery worker failure", th), "ไม่สามารถแปลข้อความสถานะได้ — กรุณาลองใหม่");
  assert.equal(resultCopy("Some mystery worker failure", en), "Status message unavailable — please try again.");
  assert.equal(resultCopy("LOGIN_TIMED_OUT", th), "หมดเวลาการเข้าสู่ระบบ browser — กรุณาลองใหม่");
  assert.equal(resultCopy("REQUEST_STATUS_UNAVAILABLE", en), "Worker status unavailable — please try again.");
});

test("mockup renders the same controls without calling any server action", () => {
  calls.length = 0;
  const html = render({ simulate: true });
  assert.match(html, /Test connection/);
  assert.match(html, /Save/);
  assert.equal(calls.length, 0, "simulated controls must not reach Supabase actions");
});

test("every authored integration-control copy string has an English mapping", () => {
  const authored = [
    "การตั้งค่า",
    "คีย์ API",
    "บันทึกแล้ว",
    "ทดสอบการเชื่อมต่อ",
    "เข้าสู่ระบบอีกครั้งเพื่อทดสอบ session",
    "การทดสอบ session จะเปิด browser ให้เข้าสู่ระบบอีกครั้ง",
    "เปิด browser เพื่อเข้าสู่ระบบ",
    "เปิดใช้งาน",
    "ต้องเปิดใช้งาน workspace ก่อนตั้งค่าแหล่งนี้",
    "เกิดข้อผิดพลาด กรุณาลองใหม่",
    "เชื่อมต่อสำเร็จ",
    "คีย์สั้นเกินไป — ต้องมีอย่างน้อย 16 ตัวอักษร",
    "รูปแบบคีย์ใช้ได้ — รอ collector",
    "ไม่มี endpoint สำหรับทดสอบแหล่งนี้",
    "ตรวจสอบการเชื่อมต่อไม่สำเร็จ",
    "ไม่มีการทดสอบการเชื่อมต่อสำหรับแหล่งนี้",
    "provider ปฏิเสธคีย์ ({status})",
    "บันทึก session ของ browser แล้ว",
    "ปิด browser โดยยังไม่ได้บันทึก session",
    "หมดเวลาการเข้าสู่ระบบ browser — กรุณาลองใหม่",
    "ไม่ได้รับสถานะจาก worker — กรุณาลองใหม่",
    "ไม่สามารถแปลข้อความสถานะได้ — กรุณาลองใหม่",
  ];
  for (const thai of authored) {
    assert.ok(Object.hasOwn(i18n.EN, thai), `EN mapping must exist for ${thai}`);
    assert.notEqual(tr("en", thai), thai, `${thai} must translate in EN`);
    assert.equal(tr("th", thai), thai, `${thai} stays Thai in th`);
  }
});

test("byok setup controls start collapsed behind a configure disclosure", () => {
  const html = render();
  assert.match(html, /setup-open-toggle/, "a compact configure button is rendered");
  assert.match(html, /Configure source/);
  assert.match(
    html,
    /class="setup-panel"[^>]*id="setup-panel-S01"[^>]*hidden/,
    "the setup panel starts hidden",
  );
  assert.match(html, /aria-expanded="false"/, "the disclosure exposes its collapsed state");
});
