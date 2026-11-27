import "server-only";

export const DEFAULT_SENSENOVA_BASE_URL = "https://token.sensenova.ai/v1";
export const DEFAULT_SENSENOVA_MODEL = "sensenova-6.8-flash";
const DEFAULT_TIMEOUT_MS = 45_000;
const MIN_REASONING_MAX_TOKENS = 8_192;

export type SenseNovaCallErrorCode =
  | "missing_key"
  | "rate_limited"
  | "provider_error"
  | "network_error"
  | "empty_response";

export type SenseNovaCallResult =
  | { ok: true; text: string; model: string }
  | { ok: false; code: SenseNovaCallErrorCode; status?: number; model: string; message: string };

export function serverSenseNovaBaseUrl(): string {
  return process.env.SENSENOVA_BASE_URL?.trim() || DEFAULT_SENSENOVA_BASE_URL;
}

export function serverSenseNovaModel(): string {
  return process.env.SENSENOVA_MODEL?.trim() || DEFAULT_SENSENOVA_MODEL;
}

export function hasServerSenseNovaKey(): boolean {
  return Boolean(process.env.SENSENOVA_API_KEY?.trim());
}

function endpointForCompletions(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
}

function redactSecret(message: string, apiKey: string): string {
  const secret = apiKey.trim();
  if (!secret) return message;
  return message.split(secret).join("[redacted]");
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

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
  );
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
  } = {},
): Promise<SenseNovaCallResult> {
  const model = options.model?.trim() || serverSenseNovaModel();
  const baseUrl = options.baseUrl?.trim() || serverSenseNovaBaseUrl();
  const apiKey = process.env.SENSENOVA_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: "missing_key",
      model,
      message: "SENSENOVA_API_KEY missing",
    };
  }

  const body = {
    model,
    messages: [{ role: "user", content: prompt }],
    response_format: { type: "json_object" },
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

  for (let attempt = 0; attempt < 2; attempt += 1) {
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
      const msg = error instanceof Error ? redactSecret(error.message, apiKey) : "sensenova network error";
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
      continue;
    }

    if (!response.ok) {
      return {
        ok: false,
        code: "provider_error",
        status: response.status,
        model,
        message: `sensenova ${response.status}`,
      };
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
    return { ok: true, text, model };
  }

  return lastFailure;
}
