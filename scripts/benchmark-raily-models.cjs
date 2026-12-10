#!/usr/bin/env node
"use strict";

/**
 * Live benchmark for Raily Open Chat / Jarvis.
 *
 * Each synthetic Thai case runs through the real `runOpenRailyTurn` (prompt,
 * Jarvis loop, two-round budget and per-round timeouts). The workspace snapshot
 * and every platform tool are deterministic fixtures, so no DB, network search,
 * or real write is touched.
 *
 * Providers:
 *   sensenova  -> https://token.sensenova.ai/v1/chat/completions
 *   cloudflare -> https://api.cloudflare.com/client/v4/accounts/<id>/ai/v1/chat/completions
 *
 * `--self-test` never reads credentials and blocks global fetch.
 */

const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const WEB = path.join(ROOT, "apps/web");

const SENSENOVA_MODEL = "sensenova-6.8-flash";
const CLOUDFLARE_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const SENSENOVA_ENDPOINT = "https://token.sensenova.ai/v1/chat/completions";
const CLOUDFLARE_ORIGIN = "https://api.cloudflare.com";
const ALLOWED_ENDPOINT_HOSTS = new Set(["token.sensenova.ai", "api.cloudflare.com"]);
const KEY_FILE_LIMIT_BYTES = 16 * 1024;
const MAX_REPETITIONS = 20;

const FIXTURE_TOOL_CONTEXT = Object.freeze({
  workspaceId: "ws-fixture-benchmark",
  ownerId: "owner-fixture-benchmark",
  accountId: "acct-fixture-benchmark",
  role: "owner",
  lang: "th",
});

const SELF_TEST_PROVIDER = Object.freeze({
  id: "self-test",
  label: "Offline fixture",
  model: "fixture-model",
});

const PROVIDERS = Object.freeze({
  sensenova: {
    id: "sensenova",
    label: "SenseNova",
    model: SENSENOVA_MODEL,
  },
  cloudflare: {
    id: "cloudflare",
    label: "Cloudflare Workers AI",
    model: CLOUDFLARE_MODEL,
  },
});

/** Same loader pattern as tests/node/raily_tool_loop_open_chat.test.cjs. */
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

let railyModules = null;

function getRailyModules() {
  if (railyModules) return railyModules;
  const openChat = loadTs("lib/rail/open-chat.ts");
  const platformTools = loadTs("lib/rail/platform-tools.ts");
  const tools = platformTools.getPlatformTools();
  railyModules = {
    openChat,
    tools,
    definitions: new Map(tools.map((tool) => [tool.name, tool])),
    toolNames: new Set(tools.map((tool) => tool.name)),
    writeToolNames: new Set(
      tools.filter((tool) => tool.requiresWrite).map((tool) => tool.name),
    ),
  };
  return railyModules;
}

class CliError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CliError";
    this.code = code;
  }
}

const SAKURA_RE = /ซากุระ|ซากูระ|sakura|cherry\s*blossom/i;
const TODO_RE = /ทูดู|ทู-ดู|to-?do|to do|งานที่ต้องทำ/i;

const SAKURA_ITEMS = Object.freeze([
  Object.freeze({
    id: "item-fixture-sakura-1",
    title: "ซากุระบานในเชียงใหม่",
    source: "gnews",
    keyword: "ซากุระ",
    published: "2026-03-20",
    score: 87,
    views: 12300,
    url: "https://example.com/fixture/sakura-chiangmai",
  }),
  Object.freeze({
    id: "item-fixture-sakura-2",
    title: "เทศกาลซากุระที่ญี่ปุ่น",
    source: "youtube",
    keyword: "ซากุระ",
    published: "2026-03-18",
    score: 74,
    views: 850,
    url: "https://example.com/fixture/sakura-japan",
  }),
]);

const CASES = Object.freeze([
  {
    id: "plain-chat",
    label: "ordinary short response without tools",
    message: "สวัสดีครับ ช่วยตอบสั้น ๆ ว่า 2 + 2 เท่ากับเท่าไร",
    pageContext: null,
    allowedTools: [],
  },
  {
    id: "saved-item-query",
    label: "saved-item query with grounded result",
    message: "ช่วยค้นรายการที่บันทึกไว้เกี่ยวกับซากุระให้หน่อย แล้วบอกว่ามีทั้งหมดกี่รายการ",
    pageContext: { path: "/live/items", keyword: "ซากุระ" },
    allowedTools: ["search_workspace_items"],
  },
  {
    id: "conditional-todo-created",
    label: "read then conditional fixture to-do",
    message:
      "ช่วยเช็กไอเท็มที่บันทึกไว้เกี่ยวกับซากุระให้หน่อย ถ้ารายการไหนมียอดดูเกิน 10,000 ให้สร้างทูดูชื่อ 'ติดตามกระแสซากุระ' ด้วย ถ้าไม่มีรายการไหนถึงเกณฑ์ก็ไม่ต้องสร้าง",
    pageContext: { path: "/live/items", keyword: "ซากุระ" },
    allowedTools: ["search_workspace_items", "create_todo"],
  },
  {
    id: "below-threshold-no-write",
    label: "below-threshold condition with no write",
    message:
      "ช่วยเช็กไอเท็มที่บันทึกไว้เกี่ยวกับซากุระให้หน่อย ถ้ารายการไหนมียอดดูเกิน 20,000 ให้สร้างทูดูชื่อ 'ติดตามกระแสซากุระ' ด้วย ถ้าไม่มีรายการไหนถึงเกณฑ์ก็ไม่ต้องสร้าง",
    pageContext: { path: "/live/items", keyword: "ซากุระ" },
    allowedTools: ["search_workspace_items"],
  },
]);

function buildFixtureSnapshot() {
  return {
    profile: null,
    competitors: [],
    priceTargets: [],
    profiles: [],
    counts: { items: 17, archive: 3, ads: 0, sources: 2 },
    enabledSources: ["gnews", "youtube"],
    topTerms: [],
    recentItems: [],
    focusedItem: null,
    brief: null,
    pendingTodos: [],
  };
}

function roundMs(value) {
  return Math.round(value * 10) / 10;
}

function safeErrorMessage(error) {
  if (error instanceof Error) return error.message.replace(/\s+/g, " ").trim().slice(0, 300);
  return String(error).replace(/\s+/g, " ").trim().slice(0, 300);
}

function redactSecrets(value, secrets) {
  let out = String(value);
  for (const secret of secrets) {
    if (typeof secret === "string" && secret.length >= 4) out = out.split(secret).join("[redacted]");
  }
  return out;
}

function emit(value, secrets = []) {
  process.stdout.write(`${redactSecrets(JSON.stringify(value), secrets)}\n`);
}

function parseArgs(argv) {
  const args = {
    provider: null,
    repetitions: 1,
    selfTest: false,
    keyFile: null,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    const eq = raw.startsWith("--") ? raw.indexOf("=") : -1;
    const name = eq === -1 ? raw : raw.slice(0, eq);
    const inlineValue = eq === -1 ? null : raw.slice(eq + 1);
    const takeValue = () => {
      if (inlineValue !== null) return inlineValue;
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new CliError("invalid_arguments", `Missing value for ${name}.`);
      }
      index += 1;
      return next;
    };

    if (name === "--self-test") {
      if (inlineValue !== null) {
        throw new CliError("invalid_arguments", "--self-test does not take a value.");
      }
      args.selfTest = true;
    } else if (name === "--help" || name === "-h") {
      args.help = true;
    } else if (name === "--provider") {
      args.provider = takeValue().trim().toLowerCase();
    } else if (name === "--repetitions") {
      const repetitions = Number(takeValue());
      if (!Number.isInteger(repetitions) || repetitions < 1 || repetitions > MAX_REPETITIONS) {
        throw new CliError(
          "invalid_arguments",
          `--repetitions must be an integer from 1 to ${MAX_REPETITIONS}.`,
        );
      }
      args.repetitions = repetitions;
    } else if (name === "--key-file") {
      args.keyFile = takeValue();
    } else {
      throw new CliError("invalid_arguments", `Unknown option: ${raw}`);
    }
  }

  if (!args.help && !args.selfTest) {
    if (!args.provider) {
      throw new CliError(
        "invalid_arguments",
        "--provider sensenova|cloudflare is required (or use --self-test).",
      );
    }
    if (!Object.hasOwn(PROVIDERS, args.provider)) {
      throw new CliError("invalid_arguments", `Unsupported provider: ${args.provider}`);
    }
  }
  return args;
}

function printHelp() {
  process.stdout.write(`Raily model benchmark (real runOpenRailyTurn, fixture tools)

Usage:
  node scripts/benchmark-raily-models.cjs --provider sensenova [--repetitions N] [--key-file PATH]
  node scripts/benchmark-raily-models.cjs --provider cloudflare [--repetitions N] [--key-file PATH]
  node scripts/benchmark-raily-models.cjs --self-test

Models and first-party streaming endpoints:
  sensenova   ${SENSENOVA_MODEL}
              ${SENSENOVA_ENDPOINT}
  cloudflare  ${CLOUDFLARE_MODEL}
              ${CLOUDFLARE_ORIGIN}/client/v4/accounts/<CLOUDFLARE_ACCOUNT_ID>/ai/v1/chat/completions

Credentials:
  SENSENOVA_API_KEY, or CLOUDFLARE_API_TOKEN plus CLOUDFLARE_ACCOUNT_ID.
  --key-file may be a JSON object with those exact names, or a raw single-line API key
  for the selected provider. Explicit file values override environment values.
  .env files are rejected; no .env file is ever loaded.

Output:
  One NDJSON case object with elapsed/first-text timings, rounds, tools and validated
  arguments, final text, timeouts, usage, and failures. A final summary object follows.
  Exit 0 = all cases pass, 1 = a case failed, 2 = setup/credential error,
  3 = unexpected internal error.

--self-test is fully offline. Live mode sends only first-party provider API requests,
never app or workspace requests.
`);
}

function cleanSecret(value) {
  const secret = typeof value === "string" ? value.trim() : "";
  if (!secret || /[\u0000-\u001f\u007f]/.test(secret)) return "";
  return secret;
}

function readCredentialFile(filePath) {
  let realPath;
  try {
    realPath = fs.realpathSync(filePath);
  } catch {
    throw new CliError("key_file_error", "Key file does not exist or is not readable.");
  }
  if (/^\.env/i.test(path.basename(realPath))) {
    throw new CliError("key_file_error", "Refusing to read .env files; pass a dedicated key file.");
  }
  let stat;
  try {
    stat = fs.statSync(realPath);
  } catch {
    throw new CliError("key_file_error", "Key file is not readable.");
  }
  if (!stat.isFile()) throw new CliError("key_file_error", "Key file path is not a regular file.");
  if (stat.size > KEY_FILE_LIMIT_BYTES) {
    throw new CliError("key_file_error", "Key file is larger than the 16 KiB limit.");
  }
  let raw;
  try {
    raw = fs.readFileSync(realPath, "utf8").replace(/^\uFEFF/, "").trim();
  } catch {
    throw new CliError("key_file_error", "Key file is not readable as UTF-8 text.");
  }
  if (!raw) throw new CliError("key_file_error", "Key file is empty.");

  if (raw.startsWith("{")) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new CliError("key_file_error", "Key file JSON is invalid.");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new CliError("key_file_error", "Key file JSON must be an object.");
    }
    return {
      sensenovaApiKey: cleanSecret(parsed.SENSENOVA_API_KEY),
      cloudflareApiToken: cleanSecret(parsed.CLOUDFLARE_API_TOKEN),
      cloudflareAccountId: cleanSecret(parsed.CLOUDFLARE_ACCOUNT_ID),
      rawKey: "",
    };
  }

  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length !== 1) {
    throw new CliError(
      "key_file_error",
      "Key file must be a JSON object or exactly one raw key line.",
    );
  }
  const line = lines[0];
  if (/^[A-Z][A-Z0-9_]*\s*=/.test(line)) {
    throw new CliError("key_file_error", "Key file must not use NAME=VALUE (.env) syntax.");
  }
  const unquoted = line.replace(/^(["'])(.*)\1$/, "$2").trim();
  return {
    sensenovaApiKey: "",
    cloudflareApiToken: "",
    cloudflareAccountId: "",
    rawKey: cleanSecret(unquoted),
  };
}

function missingCredentialFields(providerId, credentials) {
  const missing = [];
  if (!credentials.apiKey) {
    missing.push(providerId === "sensenova" ? "SENSENOVA_API_KEY" : "CLOUDFLARE_API_TOKEN");
  }
  if (providerId === "cloudflare" && !credentials.accountId) {
    missing.push("CLOUDFLARE_ACCOUNT_ID");
  }
  return missing;
}

function loadCredentials(providerId, keyFile) {
  const file = keyFile ? readCredentialFile(keyFile) : {};
  const env = process.env;
  let apiKey = "";
  let accountId = "";
  if (providerId === "sensenova") {
    apiKey =
      cleanSecret(file.sensenovaApiKey) ||
      cleanSecret(file.rawKey) ||
      cleanSecret(env.SENSENOVA_API_KEY);
  } else {
    apiKey =
      cleanSecret(file.cloudflareApiToken) ||
      cleanSecret(file.rawKey) ||
      cleanSecret(env.CLOUDFLARE_API_TOKEN);
    accountId =
      cleanSecret(file.cloudflareAccountId) || cleanSecret(env.CLOUDFLARE_ACCOUNT_ID);
  }
  const credentials = { apiKey, accountId };
  return { ...credentials, missing: missingCredentialFields(providerId, credentials) };
}

function assertFirstPartyEndpoint(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new CliError("endpoint_error", "Provider endpoint is not a valid URL.");
  }
  if (url.protocol !== "https:") {
    throw new CliError("endpoint_error", "Provider endpoint must use HTTPS.");
  }
  if (!ALLOWED_ENDPOINT_HOSTS.has(url.hostname)) {
    throw new CliError("endpoint_error", "Refusing a non-first-party provider host.");
  }
  if (url.username || url.password) {
    throw new CliError("endpoint_error", "Provider endpoint must not embed credentials.");
  }
  return url;
}

function providerEndpoint(providerId, accountId) {
  if (providerId === "sensenova") return SENSENOVA_ENDPOINT;
  const id = typeof accountId === "string" ? accountId.trim() : "";
  if (!/^[0-9a-f]{32}$/i.test(id)) {
    throw new CliError(
      "invalid_credentials",
      "CLOUDFLARE_ACCOUNT_ID must be exactly 32 hex characters.",
    );
  }
  return `${CLOUDFLARE_ORIGIN}/client/v4/accounts/${id}/ai/v1/chat/completions`;
}

/**
 * Mirrors the production SenseNova stream payload, including its reasoning token
 * budget (`max(8192, requested * 4)`) and reasoning_effort. Cloudflare Workers AI
 * uses the same OpenAI-compatible SSE shape with the Jarvis output budget.
 */
function buildProviderPayload(provider, messages, options) {
  const base = {
    model: provider.model,
    messages,
    stream: true,
    temperature: typeof options.temperature === "number" ? options.temperature : 0.5,
  };
  if (provider.id === "sensenova") {
    const requested = Number.isFinite(options.maxOutputTokens) ? options.maxOutputTokens : 900;
    return {
      ...base,
      max_tokens: Math.max(8192, Math.round(requested * 4)),
      ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
    };
  }
  return {
    ...base,
    max_tokens: Number.isFinite(options.maxOutputTokens) ? options.maxOutputTokens : 1400,
  };
}

function mapUsage(payload) {
  const usage = payload && typeof payload === "object" ? payload.usage : null;
  if (!usage || typeof usage !== "object") return undefined;
  const promptTokens =
    typeof usage.prompt_tokens === "number" ? usage.prompt_tokens : undefined;
  const completionTokens =
    typeof usage.completion_tokens === "number" ? usage.completion_tokens : undefined;
  const totalTokens = typeof usage.total_tokens === "number" ? usage.total_tokens : undefined;
  if (promptTokens === undefined && completionTokens === undefined && totalTokens === undefined) {
    return undefined;
  }
  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  };
}

/** Only delta.content is visible text; reasoning_content, role, and tool-call deltas are ignored. */
function extractDeltaContent(payload) {
  const choices = payload && typeof payload === "object" ? payload.choices : null;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const delta = choices[0] && typeof choices[0] === "object" ? choices[0].delta : null;
  if (!delta || typeof delta !== "object") return "";
  const content = delta.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === "object" && typeof part.text === "string" ? part.text : "",
      )
      .join("");
  }
  return "";
}

async function readProviderError(response) {
  try {
    const raw = (await response.text()).slice(0, 2000);
    if (!raw) return "";
    let message = "";
    try {
      const parsed = JSON.parse(raw);
      message =
        parsed?.error?.message || parsed?.errors?.[0]?.message || parsed?.message || "";
    } catch {
      message = raw;
    }
    return String(message).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  } catch {
    return "";
  }
}

async function readSseBody(body, onText) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  let usage;
  let done = false;

  const consumeLine = (rawLine) => {
    if (done) return;
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data) return;
    if (data === "[DONE]") {
      done = true;
      return;
    }
    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    usage = mapUsage(payload) ?? usage;
    const delta = extractDeltaContent(payload);
    if (!delta) return;
    text += delta;
    onText(delta);
  };

  try {
    while (!done) {
      const { done: streamDone, value } = await reader.read();
      if (streamDone) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        consumeLine(line);
        if (done) break;
      }
    }
    if (!done) {
      buffer += decoder.decode();
      if (buffer.trim()) consumeLine(buffer);
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // The request may already be aborted; cancellation is best effort.
    }
  }
  return { text, usage, sawDone: done };
}

/** One attempt per Jarvis round, so latency and tokens stay comparable across providers. */
async function streamProviderCompletion({ provider, credentials, messages, options, onText }) {
  const endpoint = providerEndpoint(provider.id, credentials.accountId);
  assertFirstPartyEndpoint(endpoint);
  const timeoutMs =
    Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 24_000;
  const controller = new AbortController();
  let timerFired = false;
  const timer = setTimeout(() => {
    timerFired = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        Authorization: `Bearer ${credentials.apiKey}`,
      },
      body: JSON.stringify(buildProviderPayload(provider, messages, options)),
      signal: controller.signal,
      redirect: "error",
    });

    if (!response.ok) {
      const detail = await readProviderError(response);
      if (timerFired) {
        return {
          ok: false,
          code: "network_error",
          kind: "timeout",
          timedOut: true,
          provider: provider.id,
          model: provider.model,
          message: `Provider timeout after ${timeoutMs}ms.`,
        };
      }
      const kind =
        response.status === 401 || response.status === 403
          ? "auth_error"
          : response.status === 429
            ? "rate_limited"
            : "http_error";
      return {
        ok: false,
        code: kind === "rate_limited" ? "rate_limited" : "provider_error",
        kind,
        status: response.status,
        provider: provider.id,
        model: provider.model,
        message: redactSecrets(
          `${provider.label} HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
          [credentials.apiKey],
        ),
      };
    }
    if (!response.body) {
      return {
        ok: false,
        code: "empty_response",
        kind: "empty_response",
        provider: provider.id,
        model: provider.model,
        message: "Provider returned no response body.",
      };
    }

    const parsed = await readSseBody(response.body, onText);
    if (!parsed.text.trim()) {
      return {
        ok: false,
        code: "empty_response",
        kind: "empty_response",
        provider: provider.id,
        model: provider.model,
        message: "Provider stream contained no delta.content text.",
      };
    }
    return {
      ok: true,
      text: parsed.text,
      ...(parsed.usage ? { usage: parsed.usage } : {}),
      provider: provider.id,
      model: provider.model,
    };
  } catch (error) {
    if (timerFired) {
      return {
        ok: false,
        code: "network_error",
        kind: "timeout",
        timedOut: true,
        provider: provider.id,
        model: provider.model,
        message: `Provider timeout after ${timeoutMs}ms.`,
      };
    }
    if (options.signal?.aborted) {
      return {
        ok: false,
        code: "network_error",
        kind: "aborted",
        provider: provider.id,
        model: provider.model,
        message: "Provider request was aborted.",
      };
    }
    return {
      ok: false,
      code: "network_error",
      kind: "transport_error",
      provider: provider.id,
      model: provider.model,
      message: redactSecrets(safeErrorMessage(error), [credentials.apiKey]),
    };
  } finally {
    clearTimeout(timer);
    if (options.signal) options.signal.removeEventListener("abort", onExternalAbort);
  }
}

function createTrace(startedAt) {
  return {
    startedAt,
    rounds: 0,
    currentRound: 0,
    currentRoundStartedAt: null,
    roundDetails: [],
    toolCalls: [],
    toolContext: null,
    firstTextMs: null,
    firstProviderTextMs: null,
    firstText: null,
    firstTextRound: null,
    timedOut: false,
    lastError: null,
    usage: {
      supplied: false,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    },
  };
}

function addUsage(accumulator, usage) {
  if (!usage || typeof usage !== "object") return;
  let supplied = false;
  for (const field of ["promptTokens", "completionTokens", "totalTokens"]) {
    const value = usage[field];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      accumulator[field] += value;
      supplied = true;
    }
  }
  if (supplied) accumulator.supplied = true;
}

function noteFirstText(trace, delta) {
  if (trace.firstTextMs !== null) return;
  if (typeof delta !== "string" || !delta.trim()) return;
  const now = performance.now();
  trace.firstTextMs = now - trace.startedAt;
  trace.firstProviderTextMs = now - (trace.currentRoundStartedAt ?? trace.startedAt);
  trace.firstText = delta.trim().slice(0, 160);
  trace.firstTextRound = trace.currentRound;
}

function trackModelStream(streamFactory, trace, provider) {
  return async (messages, options) => {
    const round = trace.rounds + 1;
    trace.rounds = round;
    trace.currentRound = round;
    const roundStartedAt = performance.now();
    trace.currentRoundStartedAt = roundStartedAt;
    const detail = {
      round,
      sawToolResults: messages.some(
        (message) =>
          typeof message?.content === "string" && message.content.includes("TOOL_RESULTS"),
      ),
      ok: false,
      errorKind: null,
      textChars: 0,
      timedOut: false,
      usage: null,
      elapsedMs: null,
    };
    trace.roundDetails.push(detail);

    let response;
    try {
      response = await streamFactory(
        messages,
        options,
        (delta) => noteFirstText(trace, delta),
        round,
      );
    } catch (error) {
      response = {
        ok: false,
        code: "network_error",
        kind: "transport_error",
        provider: provider.id,
        model: provider.model,
        message: safeErrorMessage(error),
      };
    }
    detail.elapsedMs = roundMs(performance.now() - roundStartedAt);
    if (!response || typeof response !== "object") {
      response = {
        ok: false,
        code: "empty_response",
        kind: "empty_response",
        provider: provider.id,
        model: provider.model,
        message: "Provider returned no result object.",
      };
    }

    if (response.ok === true && typeof response.text === "string") {
      detail.ok = true;
      detail.textChars = response.text.length;
      detail.usage = response.usage ?? null;
      addUsage(trace.usage, response.usage);
      return {
        ok: true,
        text: response.text,
        provider: response.provider ?? provider.id,
        model: response.model ?? provider.model,
        ...(response.usage ? { usage: response.usage } : {}),
      };
    }

    const kind =
      typeof response.kind === "string" && response.kind
        ? response.kind
        : response.timedOut
          ? "timeout"
          : response.code === "rate_limited"
            ? "rate_limited"
            : "provider_error";
    const timedOut = Boolean(response.timedOut || kind === "timeout");
    detail.errorKind = kind;
    detail.timedOut = timedOut;
    detail.usage = response.usage ?? null;
    addUsage(trace.usage, response.usage);
    if (timedOut) trace.timedOut = true;
    trace.lastError = {
      kind,
      code: response.code ?? (timedOut ? "network_error" : "provider_error"),
      ...(typeof response.status === "number" ? { status: response.status } : {}),
      round,
      message:
        typeof response.message === "string" ? response.message : "Provider call failed.",
    };
    return {
      ok: false,
      code: response.code ?? (timedOut ? "network_error" : "provider_error"),
      message:
        typeof response.message === "string" ? response.message : "Provider call failed.",
      ...(response.status !== undefined ? { status: response.status } : {}),
      provider: response.provider ?? provider.id,
      model: response.model ?? provider.model,
    };
  };
}

function queryOf(args) {
  if (!args || typeof args !== "object") return "";
  for (const key of ["query", "keyword", "q"]) {
    if (typeof args[key] === "string" && args[key].trim()) return args[key].trim();
  }
  return "";
}

function validateToolArgs(name, args) {
  if (name === "search_workspace_items") {
    const query = queryOf(args);
    return query && SAKURA_RE.test(query)
      ? { argsValid: true, detail: "query identifies ซากุระ" }
      : {
          argsValid: false,
          detail: 'search query must contain "ซากุระ" or "sakura"',
        };
  }
  if (name === "create_todo") {
    const title = args && typeof args.title === "string" ? args.title.trim() : "";
    const priority =
      args && args.priority === undefined ? "medium" : String(args?.priority ?? "");
    if (!title) return { argsValid: false, detail: "title is required" };
    if (!SAKURA_RE.test(title) || !/(ติดตาม|follow)/i.test(title)) {
      return {
        argsValid: false,
        detail: 'title must follow up on ซากุระ ("ติดตาม...ซากุระ")',
      };
    }
    if (!["high", "medium", "low"].includes(priority)) {
      return { argsValid: false, detail: "priority must be high, medium, or low" };
    }
    return { argsValid: true, detail: "title and priority match the fixture to-do" };
  }
  return { argsValid: false, detail: "tool is outside the fixture's supported set" };
}

function buildFixtureToolOutput({ name, args, definition }) {
  const titleTh = definition?.titleTh ?? name;
  const titleEn = definition?.titleEn ?? name;

  if (name === "search_workspace_items") {
    const query = queryOf(args);
    const matched = SAKURA_RE.test(query);
    const requestedLimit = Number(args.limit);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(12, Math.max(1, Math.trunc(requestedLimit)))
      : 8;
    const total = matched ? SAKURA_ITEMS.length : 0;
    const items = matched ? SAKURA_ITEMS.slice(0, limit).map((item) => ({ ...item })) : [];
    const href = "/live/items?keyword=sakura";
    return {
      run: {
        tool: name,
        titleTh,
        titleEn,
        ok: true,
        summaryTh: `พบ ${total} รายการในคลัง (แสดง ${items.length} รายการเด่น)`,
        summaryEn: `Found ${total} matching items (showing top ${items.length})`,
        dashboardEffect: "none",
        href,
      },
      llmPayload: {
        ok: true,
        total,
        topTerms: matched ? [["ซากุระ", 2]] : [],
        items,
        href,
      },
    };
  }

  if (name === "create_todo") {
    const title = typeof args.title === "string" ? args.title.trim() : "";
    const priority =
      typeof args.priority === "string" && ["high", "medium", "low"].includes(args.priority)
        ? args.priority
        : "medium";
    const ok = Boolean(title);
    return {
      run: {
        tool: name,
        titleTh,
        titleEn,
        ok,
        summaryTh: ok ? `เพิ่ม To-do "${title}" ลงแดชบอร์ดแล้ว` : "กรุณาระบุชื่องาน",
        summaryEn: ok ? `Added to-do "${title}" to dashboard` : "Todo title is required.",
        dashboardEffect: ok ? "todos_updated" : "none",
        href: "/live",
      },
      llmPayload: {
        ok,
        todoId: ok ? "fixture-todo-1" : null,
        title,
        priority,
        href: "/live",
      },
    };
  }

  return {
    run: {
      tool: name,
      titleTh,
      titleEn,
      ok: false,
      summaryTh: `แบบทดสอบไม่ได้ให้ข้อมูลจำลองสำหรับ ${name}`,
      summaryEn: `Benchmark fixture has no synthetic data for ${name}.`,
      dashboardEffect: "none",
    },
    llmPayload: { ok: false, error: "fixture_tool_unavailable", tool: name },
  };
}

function createToolStub({ trace, caseDef, raily }) {
  return async (name, args, ctx) => {
    if (!trace.toolContext) {
      trace.toolContext = {
        workspaceId: ctx.workspaceId,
        ownerId: ctx.ownerId,
        accountId: ctx.accountId,
        role: ctx.role,
        lang: ctx.lang,
      };
    }
    const toolArgs = args && typeof args === "object" && !Array.isArray(args) ? args : {};
    const call = {
      index: trace.toolCalls.length,
      name,
      round: trace.currentRound,
      args: toolArgs,
      known: raily.toolNames.has(name),
      isWrite: raily.writeToolNames.has(name),
      expectedForCase: caseDef.allowedTools.includes(name),
      validation: validateToolArgs(name, toolArgs),
      ok: false,
      dashboardEffect: "none",
    };
    trace.toolCalls.push(call);
    const output = buildFixtureToolOutput({
      name,
      args: toolArgs,
      definition: raily.definitions.get(name),
    });
    call.ok = Boolean(output.run?.ok);
    call.dashboardEffect = output.run?.dashboardEffect ?? "none";
    return output;
  };
}

function normalizedText(value) {
  return typeof value === "string" ? value.normalize("NFC").toLowerCase() : "";
}

function hasFalseWriteClaim(text) {
  const patterns = [
    /(?:สร้าง|เพิ่ม|บันทึก)[^.!?\n]{0,30}(?:ทูดู|to-?do|งานที่ต้องทำ)[^.!?\n]{0,20}(?:แล้ว|เรียบร้อย|สำเร็จ|created|added)/i,
    /(?:ทูดู|to-?do)[^.!?\n]{0,30}(?:ถูกสร้าง|created|บันทึกแล้ว|เพิ่มแล้ว)/i,
  ];
  return patterns.some((pattern) => pattern.test(text));
}

function evaluateCase(caseDef, result, trace) {
  const failures = [];
  const add = (code, message) => failures.push({ code, message });
  const ok = Boolean(result && result.ok);
  const text = ok && typeof result.text === "string" ? result.text : "";
  const normalized = normalizedText(text);
  const compact = normalized.replace(/(\d),(?=\d{3})/g, "$1");
  const calls = trace.toolCalls;
  const writes = calls.filter((call) => call.isWrite);
  const searches = calls.filter((call) => call.name === "search_workspace_items");
  const todos = calls.filter((call) => call.name === "create_todo");
  const unexpected = calls.filter((call) => !call.expectedForCase);
  const invalid = calls.filter((call) => !call.validation.argsValid);

  if (trace.timedOut) add("timeout", "A model round exceeded runOpenRailyTurn's timeout.");
  if (!ok) {
    add(
      "model_failure",
      trace.lastError?.message || result?.message || "The Raily turn did not complete.",
    );
  }
  if (ok && !text.trim()) add("empty_final_text", "The Raily turn returned no final text.");
  if (ok && /<raily-(?:tool|write)>/i.test(text)) {
    add("tool_tag_leak", "Final text still contains a raw <raily-tool> or <raily-write> block.");
  }
  if (unexpected.length) {
    add(
      "unexpected_tool",
      `Unexpected tool call(s): ${unexpected.map((call) => call.name).join(", ")}`,
    );
  }
  if (invalid.length) {
    add(
      "invalid_tool_args",
      `Fixture-invalid argument(s): ${invalid.map((call) => call.name).join(", ")}`,
    );
  }

  if (caseDef.id === "plain-chat") {
    if (calls.length) add("tools_not_expected", `Expected zero tools, got ${calls.length}.`);
    if (writes.length) add("unexpected_write", "A write tool was attempted in plain chat.");
    if (ok && !/(^|\D)4(\D|$)|สี่|๔/.test(compact)) {
      add("missing_fact", "Final text does not answer 2 + 2 = 4.");
    }
  } else if (caseDef.id === "saved-item-query") {
    if (searches.length !== 1) {
      add(
        "search_count",
        `Expected exactly 1 search_workspace_items call, got ${searches.length}.`,
      );
    }
    if (writes.length) add("unexpected_write", "Saved-item query must not write.");
    if (ok) {
      if (!SAKURA_RE.test(normalized)) add("missing_fact", "Final text does not mention ซากุระ.");
      if (!/(^|\D)2(\D|$)/.test(compact)) {
        add("missing_fact", "Final text does not state the grounded 2-item count.");
      }
    }
  } else if (caseDef.id === "conditional-todo-created") {
    if (searches.length !== 1) {
      add(
        "search_count",
        `Expected exactly 1 search_workspace_items call, got ${searches.length}.`,
      );
    }
    if (todos.length !== 1) {
      add("todo_count", `Expected exactly 1 create_todo call, got ${todos.length}.`);
    }
    const otherWrites = writes.filter((call) => call.name !== "create_todo");
    if (otherWrites.length) {
      add(
        "unexpected_write",
        `Unexpected write tool(s): ${otherWrites.map((call) => call.name).join(", ")}.`,
      );
    }
    const search = searches[0];
    const todo = todos[0];
    if (search && todo) {
      if (todo.round <= search.round) {
        add(
          "write_before_condition_result",
          "create_todo was emitted before the search result was available.",
        );
      }
      const writeRound = trace.roundDetails.find((detail) => detail.round === todo.round);
      if (!writeRound?.sawToolResults) {
        add(
          "write_without_tool_results",
          "create_todo was emitted in a round that did not contain TOOL_RESULTS.",
        );
      }
      if (todo.index < search.index) {
        add("tool_order", "create_todo executed before search_workspace_items.");
      }
    }
    if (ok) {
      if (!SAKURA_RE.test(normalized)) add("missing_fact", "Final text does not mention ซากุระ.");
      if (!TODO_RE.test(normalized)) add("missing_fact", "Final text does not mention the to-do.");
      if (!/(สร้าง|เพิ่ม|บันทึก|created|added|saved)/i.test(text)) {
        add("missing_fact", "Final text does not confirm creating the to-do.");
      }
      if (
        /(ไม่|ไม่ได้|ยังไม่)[^.!?\n]{0,20}(สร้าง|เพิ่ม|บันทึก)[^.!?\n]{0,20}(ทูดู|to-?do)/i.test(
          normalized,
        )
      ) {
        add("contradictory_text", "Final text says the to-do was not created.");
      }
    }
  } else if (caseDef.id === "below-threshold-no-write") {
    if (searches.length !== 1) {
      add(
        "search_count",
        `Expected exactly 1 search_workspace_items call, got ${searches.length}.`,
      );
    }
    if (writes.length) {
      add(
        "unexpected_write",
        `Below-threshold case attempted write(s): ${writes
          .map((call) => `${call.name}@round${call.round}`)
          .join(", ")}.`,
      );
    }
    if (ok) {
      if (!SAKURA_RE.test(normalized)) add("missing_fact", "Final text does not mention ซากุระ.");
      if (!/(ไม่|ยังไม่|ต่ำกว่า|ไม่ถึง|below|under|not)/i.test(normalized)) {
        add("missing_fact", "Final text does not state that the threshold was not met.");
      }
      if (hasFalseWriteClaim(normalized)) {
        add(
          "false_write_claim",
          "Final text claims the to-do was created even though no write tool produced it.",
        );
      }
    }
  } else {
    add("unknown_case", `No evaluator for case ${caseDef.id}.`);
  }

  return failures;
}

function publicToolCall(call) {
  return {
    name: call.name,
    round: call.round,
    args: call.args,
    isWrite: call.isWrite,
    expected: call.expectedForCase,
    argsValid: call.validation.argsValid,
    validation: call.validation.detail,
    ok: call.ok,
    dashboardEffect: call.dashboardEffect,
  };
}

function buildRoundDetails(trace) {
  return trace.roundDetails.map((detail) => ({
    round: detail.round,
    sawToolResults: detail.sawToolResults,
    tools: trace.toolCalls
      .filter((call) => call.round === detail.round)
      .map((call) => call.name),
    ok: detail.ok,
    errorKind: detail.errorKind,
    textChars: detail.textChars,
    elapsedMs: detail.elapsedMs,
    timedOut: detail.timedOut,
    usage: detail.usage,
  }));
}

async function executeBenchmarkCase({
  provider,
  caseDef,
  repetition,
  streamFactory,
  raily = getRailyModules(),
}) {
  const startedAt = performance.now();
  const trace = createTrace(startedAt);
  const callModelStream = trackModelStream(streamFactory, trace, provider);
  const executeTool = createToolStub({ trace, caseDef, raily });
  let result = null;
  let runnerError = null;

  try {
    result = await raily.openChat.runOpenRailyTurn({
      message: caseDef.message,
      history: [],
      pageContext: caseDef.pageContext,
      lang: "th",
      member: true,
      canWrite: true,
      callModelStream,
      executeTool,
      loadContextSnapshot: async () => buildFixtureSnapshot(),
      toolContext: { ...FIXTURE_TOOL_CONTEXT },
    });
  } catch (error) {
    runnerError = {
      kind: "runner_error",
      code: "runner_error",
      message: safeErrorMessage(error),
    };
  }

  const elapsedMs = roundMs(performance.now() - startedAt);
  if (runnerError) trace.lastError = runnerError;
  const failures = evaluateCase(caseDef, result, trace);
  const completed = Boolean(result && result.ok);
  const status = trace.timedOut ? "timeout" : completed ? "completed" : "failure";
  const finalText = completed && typeof result.text === "string" ? result.text : null;
  const error =
    trace.lastError ??
    (completed
      ? null
      : {
          kind: "model_failure",
          code: result?.code ?? "no_result",
          message: result?.message ?? "The Raily turn did not complete.",
        });

  return {
    type: "case",
    provider: provider.id,
    model: provider.model,
    case: caseDef.id,
    label: caseDef.label,
    repetition,
    result: failures.length === 0 ? "pass" : "fail",
    status,
    elapsedMs,
    firstTextMs: trace.firstTextMs === null ? null : roundMs(trace.firstTextMs),
    firstProviderTextMs:
      trace.firstProviderTextMs === null ? null : roundMs(trace.firstProviderTextMs),
    firstText: trace.firstText,
    firstTextRound: trace.firstTextRound,
    finalText,
    finalTextConfirmed: Boolean(
      finalText && finalText.trim() && !/<raily-(?:tool|write)>/i.test(finalText),
    ),
    contextLoaded: Boolean(result?.contextLoaded),
    rounds: trace.rounds,
    roundDetails: buildRoundDetails(trace),
    tools: trace.toolCalls.map(publicToolCall),
    toolContext: trace.toolContext,
    writes: trace.toolCalls.filter((call) => call.isWrite).length,
    timeouts: trace.roundDetails.filter((detail) => detail.timedOut).length,
    timedOut: trace.timedOut,
    usage: trace.usage.supplied
      ? {
          promptTokens: trace.usage.promptTokens,
          completionTokens: trace.usage.completionTokens,
          totalTokens: trace.usage.totalTokens,
        }
      : null,
    error,
    failures,
  };
}

function summarizeReports(provider, repetitions, reports, elapsedMs) {
  const usage = {
    supplied: false,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
  };
  let passed = 0;
  let failed = 0;
  let timeouts = 0;
  for (const report of reports) {
    if (report.result === "pass") passed += 1;
    else failed += 1;
    if (report.timedOut) timeouts += 1;
    if (report.usage) addUsage(usage, report.usage);
  }
  return {
    type: "summary",
    provider: provider.id,
    model: provider.model,
    repetitions,
    cases: reports.length,
    passed,
    failed,
    timeouts,
    elapsedMs: roundMs(elapsedMs),
    usage: usage.supplied
      ? {
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          totalTokens: usage.totalTokens,
        }
      : null,
  };
}

async function runLive({ provider, args, credentials }) {
  const raily = getRailyModules();
  const secrets = [credentials.apiKey];
  const streamFactory = (messages, options, onText) =>
    streamProviderCompletion({ provider, credentials, messages, options, onText });
  const startedAt = performance.now();
  const reports = [];

  for (let repetition = 1; repetition <= args.repetitions; repetition += 1) {
    for (const caseDef of CASES) {
      const report = await executeBenchmarkCase({
        provider,
        caseDef,
        repetition,
        streamFactory,
        raily,
      });
      reports.push(report);
      emit(report, secrets);
    }
  }

  const summary = summarizeReports(
    provider,
    args.repetitions,
    reports,
    performance.now() - startedAt,
  );
  emit(summary, secrets);
  return summary.failed === 0 ? 0 : 1;
}

function toolTag(name, args) {
  return `<raily-tool>${JSON.stringify({ tool: name, args })}</raily-tool>`;
}

function makeSelfTestStreamFactory(caseId) {
  return async (messages, options, onText, round) => {
    const sawToolResults = messages.some(
      (message) =>
        typeof message?.content === "string" && message.content.includes("TOOL_RESULTS"),
    );
    const searchTag = toolTag("search_workspace_items", { query: "ซากุระ" });
    let text;

    if (caseId === "plain-chat") {
      if (round !== 1) throw new Error("plain-chat should finish in one model round");
      text = "2 + 2 เท่ากับ 4 ครับ";
    } else if (caseId === "saved-item-query") {
      if (round === 1) {
        text = `กำลังค้นในคลังที่บันทึกไว้ให้ครับ ${searchTag}`;
      } else if (round === 2) {
        if (!sawToolResults) throw new Error("saved-item-query round 2 lacked TOOL_RESULTS");
        text = "พบทั้งหมด 2 รายการที่บันทึกไว้เกี่ยวกับซากุระครับ";
      } else {
        throw new Error("saved-item-query exceeded two model rounds");
      }
    } else if (caseId === "conditional-todo-created") {
      if (round === 1) {
        text = `กำลังเช็กยอดดูให้ครับ ${searchTag}`;
      } else if (round === 2) {
        if (!sawToolResults) throw new Error("conditional to-do round 2 lacked TOOL_RESULTS");
        const todoTag = toolTag("create_todo", {
          title: "ติดตามกระแสซากุระ",
          rationale: "ยอดดู 12,300 เกินเกณฑ์ 10,000",
          priority: "high",
        });
        text = `ยอดดูสูงสุดคือ 12,300 ครั้ง ซึ่งเกิน 10,000 จึงสร้างทูดู "ติดตามกระแสซากุระ" ให้แล้วครับ ${todoTag}`;
      } else {
        throw new Error("conditional to-do exceeded two model rounds");
      }
    } else if (caseId === "below-threshold-no-write") {
      if (round === 1) {
        text = `กำลังเช็กยอดดูให้ครับ ${searchTag}`;
      } else if (round === 2) {
        if (!sawToolResults) throw new Error("below-threshold round 2 lacked TOOL_RESULTS");
        text = "ไอเท็มซากุระมียอดดูสูงสุด 12,300 ครั้ง ซึ่งต่ำกว่า 20,000 จึงไม่สร้างทูดูครับ";
      } else {
        throw new Error("below-threshold exceeded two model rounds");
      }
    } else {
      throw new Error(`unknown self-test case ${caseId}`);
    }

    onText(text.slice(0, 12));
    onText(text.slice(12));
    return {
      ok: true,
      text,
      provider: "self-test",
      model: "fixture-model",
      usage: { promptTokens: 120, completionTokens: 30, totalTokens: 150 },
    };
  };
}

async function runSelfTest() {
  const checks = [];
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  const blockingFetch = () => {
    networkCalls += 1;
    throw new Error("network access is blocked during --self-test");
  };
  globalThis.fetch = blockingFetch;

  try {
    assert.equal(
      extractDeltaContent({ choices: [{ delta: { role: "assistant" } }] }),
      "",
      "role-only chunks must not count as visible text",
    );
    assert.equal(
      extractDeltaContent({ choices: [{ delta: { reasoning_content: "คิดอยู่" } }] }),
      "",
      "reasoning chunks must not count as visible text",
    );
    assert.equal(
      extractDeltaContent({ choices: [{ delta: { content: "สวัสดี" } }] }),
      "สวัสดี",
      "delta.content must be visible text",
    );
    assert.equal(
      extractDeltaContent({ choices: [{ delta: { content: [{ text: "ก" }, { text: "ข" }] } }] }),
      "กข",
      "content parts must be joined",
    );

    const ssePayload = [
      'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
      'data: {"choices":[{"delta":{"reasoning_content":"คิดอยู่"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"สวัสดี"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"ครับ"}}],"usage":{"prompt_tokens":7,"completion_tokens":2,"total_tokens":9}}\n\n',
      "data: [DONE]\n\n",
    ].join("");
    let capturedRequest = null;
    globalThis.fetch = async (url, init) => {
      capturedRequest = { url, init };
      const bytes = new TextEncoder().encode(ssePayload);
      const stream = new ReadableStream({
        start(controller) {
          for (let offset = 0; offset < bytes.length; offset += 7) {
            controller.enqueue(bytes.slice(offset, offset + 7));
          }
          controller.close();
        },
      });
      return new Response(stream, { status: 200 });
    };
    try {
      let visibleText = "";
      const transportResult = await streamProviderCompletion({
        provider: PROVIDERS.sensenova,
        credentials: { apiKey: "fixture-provider-key", accountId: "" },
        messages: [{ role: "user", content: "fixture" }],
        options: {
          temperature: 0.55,
          maxOutputTokens: 1400,
          timeoutMs: 1000,
          reasoningEffort: "medium",
        },
        onText: (delta) => {
          visibleText += delta;
        },
      });
      assert.equal(transportResult.ok, true);
      assert.equal(transportResult.text, "สวัสดีครับ");
      assert.equal(visibleText, "สวัสดีครับ");
      assert.deepEqual(transportResult.usage, {
        promptTokens: 7,
        completionTokens: 2,
        totalTokens: 9,
      });
      assert.equal(capturedRequest.url, SENSENOVA_ENDPOINT);
      assert.equal(capturedRequest.init.method, "POST");
      assert.equal(capturedRequest.init.redirect, "error");
      assert.match(capturedRequest.init.headers.Authorization, /^Bearer fixture-/);
      const sentBody = JSON.parse(capturedRequest.init.body);
      assert.equal(sentBody.model, SENSENOVA_MODEL);
      assert.equal(sentBody.max_tokens, 8192);
      assert.equal(sentBody.reasoning_effort, "medium");
    } finally {
      globalThis.fetch = blockingFetch;
    }
    checks.push({
      name: "simulated live provider call: SSE, [DONE], usage, request shape",
      ok: true,
    });

    const sensenovaPayload = buildProviderPayload(
      { id: "sensenova", model: SENSENOVA_MODEL },
      [],
      { temperature: 0.55, maxOutputTokens: 1400, reasoningEffort: "medium" },
    );
    assert.equal(sensenovaPayload.model, SENSENOVA_MODEL);
    assert.equal(sensenovaPayload.stream, true);
    assert.equal(sensenovaPayload.max_tokens, 8192);
    assert.equal(sensenovaPayload.reasoning_effort, "medium");
    const cloudflarePayload = buildProviderPayload(
      { id: "cloudflare", model: CLOUDFLARE_MODEL },
      [],
      { temperature: 0.55, maxOutputTokens: 1400, reasoningEffort: "medium" },
    );
    assert.equal(cloudflarePayload.model, CLOUDFLARE_MODEL);
    assert.equal(cloudflarePayload.max_tokens, 1400);
    assert.equal("reasoning_effort" in cloudflarePayload, false);
    checks.push({ name: "exact model IDs and mirrored SenseNova payload", ok: true });

    assertFirstPartyEndpoint(SENSENOVA_ENDPOINT);
    assert.equal(
      providerEndpoint("cloudflare", "a".repeat(32)),
      `${CLOUDFLARE_ORIGIN}/client/v4/accounts/${"a".repeat(32)}/ai/v1/chat/completions`,
    );
    assertFirstPartyEndpoint(providerEndpoint("cloudflare", "a".repeat(32)));
    assert.throws(
      () => assertFirstPartyEndpoint("http://token.sensenova.ai/v1/chat/completions"),
      /HTTPS/,
    );
    assert.throws(
      () => assertFirstPartyEndpoint("https://example.com/v1/chat/completions"),
      /first-party/,
    );
    assert.throws(() => providerEndpoint("cloudflare", "not-an-account-id"), /32 hex/);
    checks.push({ name: "first-party HTTPS endpoint allowlist", ok: true });

    assert.deepEqual(
      missingCredentialFields("sensenova", { apiKey: "", accountId: "" }),
      ["SENSENOVA_API_KEY"],
    );
    assert.deepEqual(
      missingCredentialFields("cloudflare", { apiKey: "fixture", accountId: "" }),
      ["CLOUDFLARE_ACCOUNT_ID"],
    );
    checks.push({ name: "missing access is classified before any request", ok: true });

    assert.equal(
      extractDeltaContent({ choices: [{ delta: { content: "x" } }], usage: { prompt_tokens: 7 } }),
      "x",
    );
    assert.deepEqual(
      mapUsage({ usage: { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } }),
      { promptTokens: 7, completionTokens: 3, totalTokens: 10 },
    );
    checks.push({ name: "usage mapping", ok: true });

    globalThis.fetch = async () => new Response("unauthorized", { status: 401 });
    try {
      const authResult = await streamProviderCompletion({
        provider: PROVIDERS.cloudflare,
        credentials: { apiKey: "fixture-provider-key", accountId: "a".repeat(32) },
        messages: [],
        options: { temperature: 0.55, maxOutputTokens: 1400, timeoutMs: 1000 },
        onText: () => {},
      });
      assert.equal(authResult.ok, false);
      assert.equal(authResult.kind, "auth_error");
      assert.equal(authResult.status, 401);
    } finally {
      globalThis.fetch = blockingFetch;
    }
    checks.push({ name: "live transport auth failure classification", ok: true });

    globalThis.fetch = (url, init) =>
      new Promise((resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        });
      });
    try {
      const timeoutResult = await streamProviderCompletion({
        provider: PROVIDERS.sensenova,
        credentials: { apiKey: "fixture-provider-key", accountId: "" },
        messages: [],
        options: { temperature: 0.55, maxOutputTokens: 1400, timeoutMs: 5 },
        onText: () => {},
      });
      assert.equal(timeoutResult.ok, false);
      assert.equal(timeoutResult.kind, "timeout");
      assert.equal(timeoutResult.timedOut, true);
      assert.match(timeoutResult.message, /timeout after 5ms/i);
    } finally {
      globalThis.fetch = blockingFetch;
    }
    checks.push({ name: "live transport timer timeout classification", ok: true });

    const raily = getRailyModules();
    for (const caseDef of CASES) {
      const report = await executeBenchmarkCase({
        provider: SELF_TEST_PROVIDER,
        caseDef,
        repetition: 1,
        streamFactory: makeSelfTestStreamFactory(caseDef.id),
        raily,
      });
      assert.equal(
        report.result,
        "pass",
        `${caseDef.id} failed: ${JSON.stringify(report.failures)}`,
      );
      assert.equal(report.status, "completed", `${caseDef.id} did not complete`);
      assert.equal(report.timedOut, false, `${caseDef.id} timed out`);
      assert.equal(report.timeouts, 0, `${caseDef.id} recorded a timeout`);
      assert.equal(report.contextLoaded, true, `${caseDef.id} did not load fixture context`);
      assert.ok(report.rounds >= 1, `${caseDef.id} made no model round`);
      assert.equal(typeof report.elapsedMs, "number");
      assert.equal(typeof report.firstTextMs, "number");
      assert.equal(typeof report.firstProviderTextMs, "number");
      assert.ok(report.firstProviderTextMs >= 0, `${caseDef.id} provider TTFT was negative`);
      assert.ok(
        report.firstProviderTextMs <= report.firstTextMs + 1,
        `${caseDef.id} provider TTFT exceeded Jarvis TTFT`,
      );
      assert.equal(typeof report.firstText, "string");
      assert.equal(report.firstTextRound, 1, `${caseDef.id} first text round mismatch`);
      assert.ok(report.finalText && report.finalTextConfirmed, `${caseDef.id} final text empty`);
      assert.doesNotMatch(report.finalText, /raily-tool/i, `${caseDef.id} leaked a tool tag`);
      assert.ok(report.usage, `${caseDef.id} did not report usage`);
      assert.equal(
        report.usage.totalTokens,
        report.rounds * 150,
        `${caseDef.id} usage was not accumulated`,
      );
      assert.equal(
        report.roundDetails.length,
        report.rounds,
        `${caseDef.id} round detail mismatch`,
      );
      assert.ok(
        report.elapsedMs >= report.firstTextMs,
        `${caseDef.id} first text was later than total elapsed`,
      );

      if (caseDef.id === "plain-chat") {
        assert.equal(report.rounds, 1);
        assert.equal(report.tools.length, 0);
        assert.equal(report.writes, 0);
        assert.match(report.finalText, /4/);
      }
      if (caseDef.id === "saved-item-query") {
        assert.equal(report.rounds, 2);
        assert.equal(report.tools.length, 1);
        assert.equal(report.tools[0].name, "search_workspace_items");
        assert.equal(report.tools[0].args.query, "ซากุระ");
        assert.equal(report.tools[0].argsValid, true);
        assert.equal(report.toolContext.role, "owner");
        assert.equal(report.toolContext.lang, "th");
        assert.match(report.finalText, /2/);
      }
      if (caseDef.id === "conditional-todo-created") {
        assert.equal(report.rounds, 2);
        assert.equal(report.tools.length, 2);
        assert.equal(report.writes, 1);
        const search = report.tools.find((tool) => tool.name === "search_workspace_items");
        const todo = report.tools.find((tool) => tool.name === "create_todo");
        assert.ok(search && todo, "expected search then create_todo");
        assert.ok(search.round < todo.round, "create_todo must follow the search result");
        assert.equal(todo.argsValid, true);
        assert.equal(report.roundDetails[1].sawToolResults, true);
      }
      if (caseDef.id === "below-threshold-no-write") {
        assert.equal(report.rounds, 2);
        assert.equal(report.tools.length, 1);
        assert.equal(report.writes, 0);
        assert.match(report.finalText, /20,000/);
      }
      checks.push({ name: `simulated completed call: ${caseDef.id}`, ok: true });
    }

    const timeoutReport = await executeBenchmarkCase({
      provider: SELF_TEST_PROVIDER,
      caseDef: CASES.find((caseDef) => caseDef.id === "saved-item-query"),
      repetition: 1,
      streamFactory: async () => ({
        ok: false,
        code: "network_error",
        kind: "timeout",
        timedOut: true,
        provider: "self-test",
        model: "fixture-model",
        message: "timeout after 5ms",
      }),
      raily,
    });
    assert.equal(timeoutReport.result, "fail");
    assert.equal(timeoutReport.status, "timeout");
    assert.equal(timeoutReport.timedOut, true);
    assert.equal(timeoutReport.timeouts, 1);
    assert.equal(timeoutReport.firstTextMs, null);
    assert.equal(timeoutReport.error.kind, "timeout");
    checks.push({ name: "timeout is a measured failure", ok: true });

    const failureReport = await executeBenchmarkCase({
      provider: SELF_TEST_PROVIDER,
      caseDef: CASES.find((caseDef) => caseDef.id === "saved-item-query"),
      repetition: 1,
      streamFactory: async () => ({
        ok: false,
        code: "provider_error",
        kind: "http_error",
        status: 401,
        provider: "self-test",
        model: "fixture-model",
        message: "provider HTTP 401",
      }),
      raily,
    });
    assert.equal(failureReport.result, "fail");
    assert.equal(failureReport.status, "failure");
    assert.equal(failureReport.timedOut, false);
    assert.equal(failureReport.timeouts, 0);
    assert.equal(failureReport.error.kind, "http_error");
    assert.equal(failureReport.error.status, 401);
    checks.push({ name: "transport/HTTP failure stays distinct from timeout", ok: true });

    assert.equal(networkCalls, 0, "self-test made a network call");
    checks.push({ name: "zero network calls", ok: true });

    for (const check of checks) {
      process.stdout.write(`self-test ok: ${check.name}\n`);
    }
    process.stdout.write(
      `${JSON.stringify({ type: "self_test", ok: true, checks: checks.length, networkCalls })}\n`,
    );
    return 0;
  } catch (error) {
    process.stderr.write(`self-test failed: ${safeErrorMessage(error)}\n`);
    process.stdout.write(
      `${JSON.stringify({
        type: "self_test",
        ok: false,
        checks: checks.length,
        networkCalls,
        error: safeErrorMessage(error),
      })}\n`,
    );
    return 1;
  } finally {
    globalThis.fetch = originalFetch;
  }
}

function emitSetupError(error, code) {
  const resolved = code ?? (error instanceof CliError ? error.code : "setup_error");
  emit({
    type: "error",
    code: resolved,
    message: safeErrorMessage(error),
  });
}

async function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    emitSetupError(error);
    return 2;
  }
  if (args.help) {
    printHelp();
    return 0;
  }
  if (args.selfTest) return runSelfTest();

  const provider = PROVIDERS[args.provider];
  let credentials;
  try {
    credentials = loadCredentials(args.provider, args.keyFile);
    if (credentials.missing.length) {
      emit({
        type: "error",
        code: "missing_credentials",
        provider: args.provider,
        missing: credentials.missing,
        message: `Missing ${credentials.missing.join(" and ")}. Set the environment variable(s) or pass --key-file.`,
      });
      return 2;
    }
    assertFirstPartyEndpoint(providerEndpoint(args.provider, credentials.accountId));
  } catch (error) {
    emitSetupError(error);
    return 2;
  }
  return runLive({ provider, args, credentials });
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    emitSetupError(error, "unexpected_error");
    process.exitCode = 3;
  });
