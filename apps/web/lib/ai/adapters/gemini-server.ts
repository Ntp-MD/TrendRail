import "server-only";

export const DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
const DEFAULT_TIMEOUT_MS = 15_000;

export type GeminiCallErrorCode =
  | "missing_key"
  | "rate_limited"
  | "provider_error"
  | "network_error"
  | "empty_response";

export type GeminiCallResult =
  | { ok: true; text: string; model: string }
  | { ok: false; code: GeminiCallErrorCode; status?: number; model: string; message: string };

export function serverGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

export function hasServerGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function endpointForModel(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

function isAbortOrTimeoutError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = (error as { name?: unknown }).name;
  return name === "AbortError" || name === "TimeoutError";
}

function extractCandidateText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || !candidates.length) return null;
  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .map((part) => (part as { text?: unknown }).text)
    .filter((entry): entry is string => typeof entry === "string")
    .join("")
    .trim();
  return text || null;
}

/**
 * Shared server-only Google Gemini REST adapter for Owner mode.
 * Reads GEMINI_API_KEY/GEMINI_MODEL exclusively from server env, authenticates via
 * X-goog-api-key header (never query string), and retries transient 429/503/network errors once.
 * `responseMimeType` defaults to JSON for existing callers; pass null for natural prose.
 * A caller `signal` is combined with the per-attempt timeout, and aborts/timeouts are not retried.
 */
export async function callServerGemini(
  prompt: string,
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    model?: string;
    responseMimeType?: string | null;
    signal?: AbortSignal;
  } = {},
): Promise<GeminiCallResult> {
  const model = options.model?.trim() || serverGeminiModel();
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: "missing_key",
      model,
      message: "GEMINI_API_KEY missing",
    };
  }

  const responseMimeType =
    options.responseMimeType === undefined ? "application/json" : options.responseMimeType;
  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      ...(responseMimeType === null ? {} : { responseMimeType }),
      temperature: options.temperature ?? 0.4,
      maxOutputTokens: options.maxOutputTokens ?? 1024,
    },
  };
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let lastFailure: GeminiCallResult = {
    ok: false,
    code: "network_error",
    model,
    message: "gemini request failed",
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (options.signal?.aborted) {
      return { ok: false, code: "network_error", model, message: "gemini request aborted" };
    }

    let response: Response;
    try {
      const timeoutSignal = AbortSignal.timeout(timeoutMs);
      response = await fetch(endpointForModel(model), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": apiKey },
        body: JSON.stringify(body),
        signal: options.signal
          ? AbortSignal.any([options.signal, timeoutSignal])
          : timeoutSignal,
      });
    } catch (error) {
      lastFailure = {
        ok: false,
        code: "network_error",
        model,
        message: error instanceof Error ? error.message : "gemini network error",
      };
      if (options.signal?.aborted || isAbortOrTimeoutError(error)) return lastFailure;
      continue;
    }

    if (response.status === 429 || response.status === 503) {
      lastFailure = {
        ok: false,
        code: "rate_limited",
        status: response.status,
        model,
        message: `gemini ${response.status}`,
      };
      continue;
    }

    if (!response.ok) {
      return {
        ok: false,
        code: "provider_error",
        status: response.status,
        model,
        message: `gemini ${response.status}`,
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
        message: "gemini invalid json payload",
      };
    }
    const text = extractCandidateText(json);
    if (!text) {
      return {
        ok: false,
        code: "empty_response",
        model,
        message: "gemini response empty",
      };
    }
    return { ok: true, text, model };
  }

  return lastFailure;
}
