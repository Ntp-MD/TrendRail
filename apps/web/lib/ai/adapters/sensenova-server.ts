import "server-only";

export const DEFAULT_SENSENOVA_BASE_URL = "https://token.sensenova.ai/v1";
export const DEFAULT_SENSENOVA_MODEL = "sensenova-6.8-flash";
const DEFAULT_TIMEOUT_MS = 55_000;
const MIN_REASONING_MAX_TOKENS = 8_192;

export type SenseNovaCallErrorCode =
  | "missing_key"
  | "rate_limited"
  | "provider_error"
  | "network_error"
  | "empty_response";

export type SenseNovaUsage = {
  promptTokens: number;
  completionTokens?: number;
  totalTokens?: number;
};

export type SenseNovaCallResult =
  | { ok: true; text: string; model: string; usage?: SenseNovaUsage }
  | { ok: false; code: SenseNovaCallErrorCode; status?: number; model: string; message: string };

export function serverSenseNovaBaseUrl(): string {
  return process.env.SENSENOVA_BASE_URL?.trim() || DEFAULT_SENSENOVA_BASE_URL;
}

export function serverSenseNovaModel(): string {
  return process.env.SENSENOVA_MODEL?.trim() || DEFAULT_SENSENOVA_MODEL;
}

export function serverSenseNovaApiKeys(): string[] {
  const keys = [
    process.env.SENSENOVA_API_KEY?.trim(),
    process.env.SENSENOVA_BACKUP_API_KEY?.trim(),
  ].filter((value): value is string => Boolean(value));
  return [...new Set(keys)];
}

export function hasServerSenseNovaKey(): boolean {
  return serverSenseNovaApiKeys().length > 0;
}

function endpointForCompletions(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
}

function redactSecrets(message: string, keys: readonly string[]): string {
  let out = message;
  for (const raw of keys) {
    const secret = raw.trim();
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return out;
}

function shouldFailoverKey(status: number | undefined, code: SenseNovaCallErrorCode): boolean {
  if (code === "rate_limited") return true;
  return status !== undefined && [401, 402, 403, 429, 503].includes(status);
}

function resolveMaxTokens(requestedOutputTokens?: number): number {
  const envRaw = process.env.SENSENOVA_MAX_TOKENS?.trim();
  if (envRaw) {
    const parsed = Number(envRaw);
    if (Number.isInteger(parsed) && parsed >= 256) return parsed;
  }
  const scaled = Math.round((requestedOutputTokens ?? 1024) * 4);
  return Math.max(MIN_REASONING_MAX_TOKENS, scaled);
}

function extractChoiceContent(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length) return null;
  const content = (choices[0] as { message?: { content?: unknown } })?.message?.content;
  if (typeof content === "string") {
    const trimmed = content.trim();
    return trimmed || null;
  }
  if (Array.isArray(content)) {
    const joined = content
      .map((part) =>
        part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : "",
      )
      .join("")
      .trim();
    return joined || null;
  }
  return null;
}

/** Server-reported model from a completion payload, when it is a non-empty string. */
function serverReportedModel(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const model = (payload as { model?: unknown }).model;
  return typeof model === "string" && model.trim() ? model.trim() : null;
}

function extractUsage(payload: unknown): SenseNovaUsage | undefined {
  const usage = (payload as { usage?: unknown })?.usage;
  if (!usage || typeof usage !== "object") return undefined;
  const value = usage as {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
    total_tokens?: unknown;
  };
  const promptTokens = typeof value.prompt_tokens === "number" ? value.prompt_tokens : 0;
  const completionTokens =
    typeof value.completion_tokens === "number" ? value.completion_tokens : undefined;
  const totalTokens = typeof value.total_tokens === "number" ? value.total_tokens : undefined;
  if (!promptTokens && !completionTokens && !totalTokens) return undefined;
  return { promptTokens, completionTokens, totalTokens };
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
}

/**
 * Shared server-only SenseNova OpenAI-compatible Chat Completions adapter for Owner mode.
 * Reads SENSENOVA_API_KEY/SENSENOVA_BASE_URL/SENSENOVA_MODEL exclusively from server env,
 * budgets reasoning + JSON output tokens via `max_tokens >= 8192`, and retries 429/503 or
 * fast non-timeout transport failures once without retrying timeouts.
 */
export async function callServerSenseNova(
  prompt: string,
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    model?: string;
    baseUrl?: string;
    responseMimeType?: string | null;
    reasoningEffort?: "low" | "medium" | "high";
  } = {},
): Promise<SenseNovaCallResult> {
  return callServerSenseNovaMessages([{ role: "user", content: prompt }], {
    temperature: options.temperature,
    maxOutputTokens: options.maxOutputTokens,
    timeoutMs: options.timeoutMs,
    model: options.model,
    baseUrl: options.baseUrl,
    reasoningEffort: options.reasoningEffort,
    responseFormat:
      options.responseMimeType !== null && options.responseMimeType !== "text/plain"
        ? { type: "json_object" }
        : undefined,
  });
}

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

async function callServerSenseNovaMessages(
  messages: ChatMessage[],
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    model?: string;
    baseUrl?: string;
    responseFormat?: { type: "json_object" };
    reasoningEffort?: "low" | "medium" | "high";
  } = {},
): Promise<SenseNovaCallResult> {
  const model = options.model?.trim() || serverSenseNovaModel();
  const baseUrl = options.baseUrl?.trim() || serverSenseNovaBaseUrl();
  const keys = serverSenseNovaApiKeys();
  if (keys.length === 0) {
    return {
      ok: false,
      code: "missing_key",
      model,
      message: "SENSENOVA_API_KEY missing",
    };
  }

  const body = {
    model,
    messages,
    ...(options.responseFormat ? { response_format: { type: "json_object" } } : {}),
    ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
    temperature: options.temperature ?? 0.4,
    max_tokens: resolveMaxTokens(options.maxOutputTokens),
  };
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let lastFailure: SenseNovaCallResult = {
    ok: false,
    code: "network_error",
    model,
    message: "sensenova request failed",
  };

  for (let keyIdx = 0; keyIdx < keys.length; keyIdx += 1) {
    const apiKey = keys[keyIdx]!;
    const hasBackup = keyIdx < keys.length - 1;
    const maxAttempts = hasBackup ? 1 : 2;
    let shouldFailover = false;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      let response: Response;
      try {
        response = await fetch(endpointForCompletions(baseUrl), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const msg =
          error instanceof Error ? redactSecrets(error.message, keys) : "sensenova network error";
        lastFailure = {
          ok: false,
          code: "network_error",
          model,
          message: msg,
        };
        if (isTimeoutError(error)) return lastFailure;
        continue;
      }

      if (response.status === 429 || response.status === 503) {
        lastFailure = {
          ok: false,
          code: "rate_limited",
          status: response.status,
          model,
          message: `sensenova ${response.status}`,
        };
        if (hasBackup) {
          shouldFailover = true;
          break;
        }
        continue;
      }

      if (!response.ok) {
        lastFailure = {
          ok: false,
          code: "provider_error",
          status: response.status,
          model,
          message: `sensenova ${response.status}`,
        };
        if (hasBackup && shouldFailoverKey(response.status, lastFailure.code)) {
          shouldFailover = true;
          break;
        }
        return lastFailure;
      }

      let json: unknown;
      try {
        json = await response.json();
      } catch {
        return {
          ok: false,
          code: "empty_response",
          model,
          message: "sensenova invalid json payload",
        };
      }

      const text = extractChoiceContent(json);
      if (!text) {
        return {
          ok: false,
          code: "empty_response",
          model,
          message: "sensenova response empty",
        };
      }
      return {
        ok: true,
        text,
        model: serverReportedModel(json) ?? model,
        usage: extractUsage(json),
      };
    }

    if (!shouldFailover && hasBackup) {
      return lastFailure;
    }
  }

  return lastFailure;
}

function streamDeltaText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length) return "";
  const delta = (choices[0] as { delta?: { content?: unknown } })?.delta?.content;
  if (typeof delta === "string") return delta;
  if (Array.isArray(delta)) {
    return delta
      .map((part) =>
        part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : "",
      )
      .join("");
  }
  return "";
}

export type SenseNovaStreamResult =
  | { ok: true; text: string; model: string; usage?: SenseNovaUsage }
  | { ok: false; code: SenseNovaCallErrorCode; status?: number; model: string; message: string };

/** Rail output budget: raw-data looks are small, analysis gets more room to reason. */
function outputTokensForEffort(effort?: "low" | "medium" | "high"): number {
  if (effort === "low") return 700;
  if (effort === "high") return 1600;
  return 900;
}

/**
 * Streaming chat completion for Rail. Server owns roles/model; deltas are surfaced to the
 * caller as they arrive. The non-streaming JSON path above is unchanged for current callers.
 */
export async function callServerSenseNovaStream(
  messages: ChatMessage[],
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    model?: string;
    baseUrl?: string;
    signal?: AbortSignal;
    reasoningEffort?: "low" | "medium" | "high";
    onDelta?: (text: string) => void;
  } = {},
): Promise<SenseNovaStreamResult> {
  const model = options.model?.trim() || serverSenseNovaModel();
  const baseUrl = options.baseUrl?.trim() || serverSenseNovaBaseUrl();
  const keys = serverSenseNovaApiKeys();
  if (keys.length === 0)
    return { ok: false, code: "missing_key", model, message: "SENSENOVA_API_KEY missing" };

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onExternalAbort, { once: true });
  if (options.signal?.aborted) controller.abort();

  let activeReader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  try {
    let lastFailure: SenseNovaStreamResult = {
      ok: false,
      code: "network_error",
      model,
      message: "sensenova stream error",
    };

    for (let keyIdx = 0; keyIdx < keys.length; keyIdx += 1) {
      const apiKey = keys[keyIdx]!;
      const hasBackup = keyIdx < keys.length - 1;
      let response: Response;
      try {
        response = await fetch(endpointForCompletions(baseUrl), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages,
            stream: true,
            temperature: options.temperature ?? 0.5,
            max_tokens: resolveMaxTokens(
              options.maxOutputTokens ?? outputTokensForEffort(options.reasoningEffort),
            ),
            ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}),
          }),
          signal: controller.signal,
        });
      } catch (error) {
        lastFailure = {
          ok: false,
          code: "network_error",
          model,
          message:
            error instanceof Error ? redactSecrets(error.message, keys) : "sensenova stream error",
        };
        if (isTimeoutError(error) || options.signal?.aborted || !hasBackup) return lastFailure;
        continue;
      }

      if (response.status === 429 || response.status === 503) {
        lastFailure = {
          ok: false,
          code: "rate_limited",
          status: response.status,
          model,
          message: `sensenova ${response.status}`,
        };
        if (hasBackup) {
          try {
            await response.body?.cancel();
          } catch {
            // Ignore body cancellation failures so key failover can continue.
          }
          continue;
        }
        return lastFailure;
      }
      if (!response.ok || !response.body) {
        lastFailure = {
          ok: false,
          code: "provider_error",
          status: response.status,
          model,
          message: `sensenova ${response.status}`,
        };
        if (hasBackup && shouldFailoverKey(response.status, lastFailure.code)) {
          try {
            await response.body?.cancel();
          } catch {
            // Ignore body cancellation failures so key failover can continue.
          }
          continue;
        }
        return lastFailure;
      }

      const reader = response.body.getReader();
      activeReader = reader;
      const decoder = new TextDecoder();
      let buffer = "";
      let text = "";
      let usage: SenseNovaUsage | undefined;
      let serverModel: string | null = null;
      let finished = false;

      const consumeLine = (line: string): void => {
        if (finished || !line.startsWith("data:")) return;
        const data = line.slice(5).trim();
        if (!data) return;
        if (data === "[DONE]") {
          finished = true;
          return;
        }
        let payload: unknown;
        try {
          payload = JSON.parse(data);
        } catch {
          return;
        }
        const delta = streamDeltaText(payload);
        serverModel = serverReportedModel(payload) ?? serverModel;
        usage = extractUsage(payload) ?? usage;
        if (!delta) return;
        text += delta;
        options.onDelta?.(delta);
      };

      while (!finished) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          consumeLine(line);
          if (finished) break;
        }
      }

      if (!finished) {
        buffer += decoder.decode();
        if (buffer.trim()) consumeLine(buffer);
      }

      if (!text.trim()) {
        return { ok: false, code: "empty_response", model, message: "sensenova stream empty" };
      }
      return { ok: true, text, model: serverModel ?? model, usage };
    }

    return lastFailure;
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "sensenova stream aborted"
        : error instanceof Error
          ? redactSecrets(error.message, keys)
          : "sensenova stream error";
    return { ok: false, code: "network_error", model, message };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
    await activeReader?.cancel().catch(() => {});
  }
}
