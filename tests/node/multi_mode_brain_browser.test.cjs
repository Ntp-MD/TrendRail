// Client API browser adapter, storage isolation, PKCE exchange, and client-persist server actions.
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

function loadTs(filename, mocks = {}) {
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
    if (id.startsWith("@/")) return loadTs(path.join(WEB, `${id.slice(2)}.ts`), mocks);
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const storageMod = loadTs(path.join(WEB, "lib/ai/browser-storage.ts"));
const browserMod = loadTs(path.join(WEB, "lib/ai/adapters/browser.ts"));

test("browser storage keeps API keys in sessionStorage by default and clears both stores", () => {
  const session = makeStorage();
  const local = makeStorage();
  const stores = { session, local };

  storageMod.saveBrainPrefs({ mode: "client_api", provider: "gemini", rememberOnDevice: false }, stores);
  storageMod.saveBrowserApiKey("AIzaTestSessionKey1234567890", false, stores);

  assert.equal(session.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), "AIzaTestSessionKey1234567890");
  assert.equal(local.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), null);
  assert.equal(storageMod.readBrainConfig(stores).apiKey, "AIzaTestSessionKey1234567890");

  // Opt-in persists to localStorage; turning opt-in off removes it from localStorage
  storageMod.saveBrainPrefs({ rememberOnDevice: true }, stores);
  assert.equal(local.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), "AIzaTestSessionKey1234567890");
  storageMod.saveBrainPrefs({ rememberOnDevice: false }, stores);
  assert.equal(local.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), null);
  assert.equal(storageMod.readBrainConfig(stores).apiKey, "AIzaTestSessionKey1234567890");

  storageMod.clearBrowserApiKey(stores);
  assert.equal(session.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), null);
  assert.equal(local.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), null);
});

test("OpenRouter PKCE generates S256 challenge and exchanges code directly with openrouter.ai", async () => {
  const session = makeStorage();
  const local = makeStorage();
  const url = await storageMod.startOpenRouterPkce("https://app.example/live/settings?section=brain", {
    session,
    cryptoImpl: webcrypto,
  });
  assert.ok(url.startsWith("https://openrouter.ai/auth?"));
  assert.ok(url.includes("code_challenge_method=S256"));
  const verifier = session.getItem(storageMod.OPENROUTER_PKCE_VERIFIER_KEY);
  assert.ok(verifier && verifier.length >= 40);

  let seenFetch = null;
  const ex = await storageMod.exchangeOpenRouterCode("or-auth-code", {
    session,
    local,
    fetchImpl: async (endpoint, init) => {
      seenFetch = { endpoint, init };
      return {
        ok: true,
        status: 200,
        json: async () => ({ key: "sk-or-v1-pkce-secret" }),
      };
    },
  });
  assert.equal(ex.ok, true);
  assert.equal(seenFetch.endpoint, "https://openrouter.ai/api/v1/auth/keys");
  assert.equal(JSON.parse(seenFetch.init.body).code_verifier, verifier);
  // Verifier is single-use and immediately removed; key stays only in sessionStorage
  assert.equal(session.getItem(storageMod.OPENROUTER_PKCE_VERIFIER_KEY), null);
  assert.equal(session.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), "sk-or-v1-pkce-secret");
  assert.equal(local.getItem(storageMod.BRAIN_API_KEY_STORAGE_KEY), null);
});

test("callBrowserProvider routes Gemini & OpenRouter directly, maps errors, and never leaks keys", async () => {
  const missing = await browserMod.callBrowserProvider(
    { provider: "gemini", apiKey: "  " },
    "hello",
  );
  assert.equal(missing.ok, false);
  assert.equal(missing.code, "missing_key");

  let geminiCall = null;
  const okGemini = await browserMod.callBrowserProvider(
    { provider: "gemini", apiKey: "AIzaSecret1234567890", model: "gemini-2.5-flash" },
    '{"q":1}',
    {
      fetchImpl: async (url, init) => {
        geminiCall = { url, init };
        return {
          ok: true,
          status: 200,
          json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }),
        };
      },
    },
  );
  assert.equal(okGemini.ok, true);
  assert.ok(geminiCall.url.startsWith("https://generativelanguage.googleapis.com/"));
  assert.equal(geminiCall.url.includes("AIzaSecret"), false);
  assert.equal(geminiCall.init.headers["X-goog-api-key"], "AIzaSecret1234567890");

  for (const [status, expectedCode] of [
    [401, "invalid_key"],
    [403, "invalid_key"],
    [402, "quota_exceeded"],
    [429, "rate_limited"],
    [502, "provider_error"],
  ]) {
    const errRes = await browserMod.callBrowserProvider(
      { provider: "openrouter", apiKey: "sk-or-secret" },
      "hi",
      {
        fetchImpl: async () => ({ ok: false, status }),
      },
    );
    assert.equal(errRes.ok, false);
    assert.equal(errRes.code, expectedCode);
  }

  const netErr = await browserMod.callBrowserProvider(
    { provider: "openrouter", apiKey: "sk-or-very-secret-key" },
    "hi",
    {
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch with sk-or-very-secret-key");
      },
    },
  );
  assert.equal(netErr.ok, false);
  assert.equal(netErr.code, "cors_or_network");
  assert.equal(netErr.message.includes("sk-or-very-secret-key"), false);
});

test("runBrowserAnalysisAssist strips ungrounded snapshot IDs and attaches client_api provenance", async () => {
  const res = await browserMod.runBrowserAnalysisAssist(
    { provider: "openrouter", apiKey: "sk-or-test", model: "google/gemini-2.5-flash" },
    {
      question: "Which set is cheaper?",
      snapshots: [{ id: "s1", channel: "facebook", url: "https://a.example", excerpt: "199 baht", metrics: [] }],
      context: {},
      lang: "en",
    },
    {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  rows: [{ snapshotId: "s1", offer: "199 baht", terms: [] }],
                  findings: [{ text: "199 baht offer", snapshotIds: ["s1", "bad-id"] }],
                  gaps: ["Portions unknown"],
                }),
              },
            },
          ],
        }),
      }),
    },
  );
  assert.equal(res.ok, true);
  assert.equal(res.draft.findings.length, 1);
  assert.deepEqual(res.draft.findings[0].snapshotIds, ["s1"]);
  assert.equal(res.provenance.mode, "client_api");
  assert.equal(res.provenance.provider, "openrouter");
});

test("client-persist-actions validates client outputs, rejects secrets, and never touches quota", async () => {
  const saved = [];
  const actions = loadTs(path.join(WEB, "lib/ai/client-persist-actions.ts"), {
    "next/cache": { revalidatePath: () => {} },
    "@/lib/variant": { assertWritable: () => {} },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async () => {},
      requireActorId: async () => "user-42",
    },
    "@/lib/ai/quota": {
      reserveQuota: async () => {
        throw new Error("client persist must never consume owner quota");
      },
    },
    "@/lib/ai/store": {
      conclusionScopeKey: () => "kw:all|days:7|2026-11-28",
      contentScopeKey: (i, s, f) => `${i}|${s}|${f}`,
      planScopeKey: (p, s) => `${p}|${s}`,
      saveConclusion: async (k, v, m) => saved.push({ kind: "conclusion", k, v, m }),
      saveSwot: async () => {},
      saveContent: async () => {},
      savePlan: async () => {},
    },
  });

  await assert.rejects(
    () =>
      actions.saveClientConclusionAction({
        scope: { keyword: "coffee" },
        conclusion: { issues: ["i1"], risks: ["r1"], suggestions: ["s1"] },
        provenance: { mode: "owner", provider: "gemini" },
      }),
    /invalid client brain provenance/,
  );

  await assert.rejects(
    () =>
      actions.saveClientConclusionAction({
        scope: { keyword: "coffee" },
        conclusion: { issues: ["AIzaSySecret1234567890123456789"], risks: ["r1"], suggestions: ["s1"] },
        provenance: { mode: "client_api", provider: "gemini" },
      }),
    /secret fields not permitted/,
  );

  const ok = await actions.saveClientConclusionAction({
    scope: { keyword: "coffee" },
    conclusion: { issues: ["i1"], risks: ["r1"], suggestions: ["s1"] },
    provenance: { mode: "client_api", provider: "openrouter", model: "google/gemini-2.5-flash" },
    itemCount: 3,
    sources: ["gnews"],
  });
  assert.equal(ok.ok, true);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].m.mode, "client_api");
  assert.equal(saved[0].m.provider, "openrouter");
  assert.equal(saved[0].m.actorId, "user-42");
});
