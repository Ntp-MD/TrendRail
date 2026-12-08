/**
 * Direct browser provider adapter for Client API mode (Google Gemini & OpenRouter).
 *
 * Pure browser-safe module: NO `server-only`, NO TrendRail `/api/` proxy calls,
 * NO silent fallback to Owner mode or Owner quota, and keys are never echoed in errors.
 */

import { type ClientApiProvider, DEFAULT_CLIENT_MODELS } from "@/lib/ai/browser-storage";
import {
  type BrainProvenance,
  type BrowserAiErrorCode,
  PROMPT_VERSION,
  stripJsonFences,
} from "@/lib/ai/contracts";
import { promptForAnalysisAssist } from "@/lib/ai/prompts";
import {
  type AnalysisAssistDraft,
  type AnalysisAssistInput,
  sanitizeAnalysisAssist,
} from "@/lib/analysis/assist";

export type BrowserProviderCallConfig = {
  provider: ClientApiProvider;
  apiKey: string;
  model?: string;
  origin?: string;
};

export type BrowserCallResult =
  | { ok: true; text: string; provider: ClientApiProvider; model: string }
  | {
      ok: false;
      code: BrowserAiErrorCode;
      status?: number;
      provider: ClientApiProvider;
      model: string;
      message: string;
    };

function redactSecret(message: string, apiKey: string): string {
  const secret = apiKey.trim();
  if (!secret) return message;
  return message.split(secret).join("[redacted]");
}

function mapHttpStatusToCode(status: number): BrowserAiErrorCode {
  if (status === 401 || status === 403) return "invalid_key";
  if (status === 402) return "quota_exceeded";
  if (status === 429) return "rate_limited";
  return "provider_error";
}

function extractGeminiText(payload: unknown): string | null {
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

function extractOpenRouterText(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length) return null;
  const content = (choices[0] as { message?: { content?: unknown } })?.message?.content;
  if (typeof content === "string") return content.trim() || null;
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

/**
 * Call Gemini or OpenRouter directly from the user's browser with their stored key.
 * Never calls TrendRail routes and never falls back silently to Owner mode.
 */
export async function callBrowserProvider(
  config: BrowserProviderCallConfig,
  prompt: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<BrowserCallResult> {
  const provider = config.provider;
  const model = config.model?.trim() || DEFAULT_CLIENT_MODELS[provider];
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: "missing_key",
      provider,
      model,
      message: "ยังไม่มี API key ในเบราว์เซอร์ — ตั้งค่าใน Settings → สมอง AI ก่อน",
    };
  }

  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options?.timeoutMs ?? 20_000;
  const origin =
    config.origin ??
    (typeof window !== "undefined" ? window.location.origin : "https://trendrail.vercel.app");

  const url =
    provider === "gemini"
      ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
      : "https://openrouter.ai/api/v1/chat/completions";

  const headers: Record<string, string> =
    provider === "gemini"
      ? { "Content-Type": "application/json", "X-goog-api-key": apiKey }
      : {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": origin,
          "X-Title": "TrendRail",
        };

  const body =
    provider === "gemini"
      ? {
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
        }
      : {
          model,
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_object" },
          temperature: 0.3,
        };

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal:
        typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
          ? AbortSignal.timeout(timeoutMs)
          : undefined,
    });
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : "network or CORS failure";
    return {
      ok: false,
      code: "cors_or_network",
      provider,
      model,
      message: redactSecret(rawMsg, apiKey),
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      code: mapHttpStatusToCode(response.status),
      status: response.status,
      provider,
      model,
      message: `${provider} HTTP ${response.status}`,
    };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return {
      ok: false,
      code: "unparseable",
      provider,
      model,
      message: `${provider} returned non-JSON response`,
    };
  }

  const text = provider === "gemini" ? extractGeminiText(json) : extractOpenRouterText(json);
  if (!text) {
    return {
      ok: false,
      code: "unparseable",
      provider,
      model,
      message: `${provider} returned empty output`,
    };
  }

  return { ok: true, text, provider, model };
}

/** Synthesize structured comparison rows, cited findings, and coverage gaps directly in the browser. */
export async function runBrowserAnalysisAssist(
  config: BrowserProviderCallConfig,
  input: AnalysisAssistInput,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<
  | {
      ok: true;
      draft: AnalysisAssistDraft;
      provenance: BrainProvenance;
    }
  | {
      ok: false;
      code: BrowserAiErrorCode;
      message: string;
    }
> {
  const res = await callBrowserProvider(config, promptForAnalysisAssist(input), options);
  if (!res.ok) return { ok: false, code: res.code, message: res.message };

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(stripJsonFences(res.text));
  } catch {
    parsed = null;
  }
  const validIds = new Set(input.snapshots.map((s) => s.id));
  const sanitized = sanitizeAnalysisAssist(parsed, validIds);
  if (!sanitized) {
    return {
      ok: false,
      code: "unparseable",
      message: "โมเดลไม่ได้ส่งผลลัพธ์ JSON ที่มีรหัสหลักฐานที่ถูกต้อง",
    };
  }

  return {
    ok: true,
    draft: sanitized,
    provenance: {
      mode: "client_api",
      provider: res.provider,
      model: res.model,
      promptVersion: PROMPT_VERSION,
      generatedAt: new Date().toISOString(),
    },
  };
}

/** Lightweight browser connection probe returning clear status without saving to server. */
export async function testBrowserConnection(
  config: BrowserProviderCallConfig,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<
  | { ok: true; provider: ClientApiProvider; model: string }
  | { ok: false; code: BrowserAiErrorCode; message: string }
> {
  const res = await callBrowserProvider(config, 'Return valid JSON only: {"ok":true}', options);
  if (!res.ok) return { ok: false, code: res.code, message: res.message };
  try {
    const parsed = JSON.parse(stripJsonFences(res.text)) as { ok?: unknown };
    if (parsed && typeof parsed === "object" && parsed.ok === true) {
      return { ok: true, provider: res.provider, model: res.model };
    }
    return { ok: false, code: "unparseable", message: 'คำตอบทดสอบไม่ใช่ {"ok":true}' };
  } catch {
    return { ok: false, code: "unparseable", message: "คำตอบทดสอบไม่ใช่ JSON" };
  }
}
