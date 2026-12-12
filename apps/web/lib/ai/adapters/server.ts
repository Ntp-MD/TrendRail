import "server-only";

import {
  type CloudflareCallErrorCode,
  callServerCloudflare,
  callServerCloudflareStream,
  hasServerCloudflareKey,
  serverCloudflareModel,
} from "@/lib/ai/adapters/cloudflare-server";
import {
  callServerGemini,
  type GeminiCallErrorCode,
  hasServerGeminiKey,
  serverGeminiModel,
} from "@/lib/ai/adapters/gemini-server";
import {
  callServerSenseNova,
  callServerSenseNovaStream,
  hasServerSenseNovaKey,
  type SenseNovaCallErrorCode,
  type SenseNovaUsage,
  serverSenseNovaModel,
} from "@/lib/ai/adapters/sensenova-server";

export type ServerLlmProvider = "sensenova" | "gemini" | "cloudflare";
export type ServerLlmErrorCode =
  | GeminiCallErrorCode
  | SenseNovaCallErrorCode
  | CloudflareCallErrorCode;

export type ServerLlmCallResult =
  | { ok: true; text: string; provider: ServerLlmProvider; model: string }
  | {
      ok: false;
      code: ServerLlmErrorCode;
      status?: number;
      provider: ServerLlmProvider;
      model: string;
      message: string;
    };

/**
 * Determine active server-side AI provider:
 * explicit AI_PROVIDER env ("sensenova" | "gemini" | "cloudflare") wins, else auto-detect
 * SENSENOVA_API_KEY first, then GEMINI_API_KEY (defaulting to sensenova when unconfigured).
 */
export function activeServerLlmProvider(): ServerLlmProvider {
  const configured = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (configured === "sensenova") return "sensenova";
  if (configured === "gemini") return "gemini";
  if (configured === "cloudflare") return "cloudflare";
  if (hasServerSenseNovaKey()) return "sensenova";
  if (hasServerGeminiKey()) return "gemini";
  return "sensenova";
}

/** Non-secret description of the active server AI provider and model for Settings UI. */
export function describeServerLlm(): {
  provider: ServerLlmProvider;
  model: string;
  configured: boolean;
} {
  const provider = activeServerLlmProvider();
  if (provider === "gemini") {
    return {
      provider,
      model: serverGeminiModel(),
      configured: hasServerGeminiKey(),
    };
  }
  if (provider === "cloudflare") {
    return {
      provider,
      model: serverCloudflareModel(),
      configured: hasServerCloudflareKey(),
    };
  }
  return {
    provider,
    model: serverSenseNovaModel(),
    configured: hasServerSenseNovaKey(),
  };
}

/** Unified server LLM dispatch for Raily and shared AI operations. */
export async function callServerLlm(
  prompt: string,
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    model?: string;
    responseMimeType?: string | null;
    reasoningEffort?: "low" | "medium" | "high";
    signal?: AbortSignal;
  } = {},
): Promise<ServerLlmCallResult> {
  const provider = activeServerLlmProvider();
  if (provider === "gemini") {
    const res = await callServerGemini(prompt, options);
    return { ...res, provider: "gemini" };
  }
  if (provider === "cloudflare") {
    const res = await callServerCloudflare(prompt, {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      timeoutMs: options.timeoutMs,
      model: options.model,
      responseMimeType: options.responseMimeType,
      reasoningEffort: options.reasoningEffort,
      signal: options.signal,
    });
    return { ...res, provider: "cloudflare" };
  }
  const hasCloudflareFallback = hasServerCloudflareKey();
  const startedAt = Date.now();
  const budgetMs = options.timeoutMs ?? 55_000;
  // Fast mode: try Cloudflare's non-thinking fast model first for a genuinely
  // fast answer, then fall back to SenseNova within the shared budget.
  if (options.reasoningEffort === "low" && hasCloudflareFallback) {
    const cloudflareRes = await callServerCloudflare(prompt, {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      reasoningEffort: "low",
      timeoutMs: Math.min(budgetMs, 15_000),
      signal: options.signal,
    });
    if (cloudflareRes.ok) {
      return { ok: true, text: cloudflareRes.text, provider: "cloudflare", model: cloudflareRes.model };
    }
    if (options.signal?.aborted) {
      return { ...cloudflareRes, provider: "cloudflare" };
    }
    const elapsed = Date.now() - startedAt;
    const fallback = await callServerSenseNova(prompt, {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      timeoutMs: Math.max(10_000, budgetMs - elapsed),
      model: options.model,
      responseMimeType: options.responseMimeType,
      reasoningEffort: options.reasoningEffort,
    });
    return { ...fallback, provider: "sensenova" };
  }
  const primaryTimeoutMs =
    hasCloudflareFallback && options.reasoningEffort === "low"
      ? Math.min(budgetMs, Math.max(10_000, Math.floor(budgetMs * 0.4)))
      : options.timeoutMs;
  const res = await callServerSenseNova(prompt, {
    temperature: options.temperature,
    maxOutputTokens: options.maxOutputTokens,
    timeoutMs: primaryTimeoutMs,
    model: options.model,
    responseMimeType: options.responseMimeType,
    reasoningEffort: options.reasoningEffort,
  });
  if (res.ok) return { ...res, provider: "sensenova" };
  // SenseNova is the primary provider: fall back to Cloudflare Workers AI
  // (Gemma) when configured, but never after the caller aborts.
  if (!options.signal?.aborted && hasCloudflareFallback) {
    const elapsed = Date.now() - startedAt;
    const fallback = await callServerCloudflare(prompt, {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      reasoningEffort: options.reasoningEffort,
      timeoutMs: Math.min(35_000, Math.max(15_000, budgetMs - elapsed)),
      signal: options.signal,
    });
    if (fallback.ok) {
      return { ok: true, text: fallback.text, provider: "cloudflare", model: fallback.model };
    }
  }
  return { ...res, provider: "sensenova" };
}

export type ServerLlmChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type ServerLlmStreamResult =
  | { ok: true; text: string; provider: ServerLlmProvider; model: string; usage?: SenseNovaUsage }
  | {
      ok: false;
      code: ServerLlmErrorCode;
      status?: number;
      provider: ServerLlmProvider;
      model: string;
      message: string;
    };

function messagesToPrompt(messages: ServerLlmChatMessage[]): string {
  return messages
    .map((message) => `${message.role.toUpperCase()}: ${message.content}`)
    .join("\n\n");
}

/**
 * Provider-agnostic streaming dispatch. SenseNova streams tokens and falls back to
 * Cloudflare on failure; Gemini has no streaming adapter yet, so it is called once and
 * the complete reply is delivered as one delta.
 */
export async function callServerLlmStream(
  messages: ServerLlmChatMessage[],
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    model?: string;
    signal?: AbortSignal;
    reasoningEffort?: "low" | "medium" | "high";
    onDelta?: (text: string) => void;
  } = {},
): Promise<ServerLlmStreamResult> {
  const provider = activeServerLlmProvider();
  if (provider === "gemini") {
    const res = await callServerLlm(messagesToPrompt(messages), {
      ...options,
      responseMimeType: null,
      signal: options.signal,
    });
    if (res.ok) options.onDelta?.(res.text);
    return { ...res, provider: "gemini" };
  }
  if (provider === "cloudflare") {
    const res = await callServerCloudflareStream(messages, options);
    return { ...res, provider: "cloudflare" };
  }
  const hasCloudflareFallback = hasServerCloudflareKey();
  const startedAt = Date.now();
  const budgetMs = options.timeoutMs ?? 55_000;
  // Fast mode: try Cloudflare's non-thinking fast model first; fall back to
  // SenseNova only before any delta has been emitted and without an abort.
  if (options.reasoningEffort === "low" && hasCloudflareFallback) {
    let emittedDeltas = 0;
    const cloudflareRes = await callServerCloudflareStream(messages, {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      reasoningEffort: "low",
      timeoutMs: Math.min(budgetMs, 15_000),
      signal: options.signal,
      onDelta: (text) => {
        emittedDeltas += 1;
        options.onDelta?.(text);
      },
    });
    if (cloudflareRes.ok) {
      return { ok: true, text: cloudflareRes.text, provider: "cloudflare", model: cloudflareRes.model };
    }
    if (options.signal?.aborted || emittedDeltas > 0) {
      return { ...cloudflareRes, provider: "cloudflare" };
    }
    const elapsed = Date.now() - startedAt;
    const fallback = await callServerSenseNovaStream(messages, {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      timeoutMs: Math.max(10_000, budgetMs - elapsed),
      model: options.model,
      reasoningEffort: options.reasoningEffort,
      signal: options.signal,
      onDelta: options.onDelta,
    });
    return { ...fallback, provider: "sensenova" };
  }
  const primaryTimeoutMs =
    hasCloudflareFallback && options.reasoningEffort === "low"
      ? Math.min(budgetMs, Math.max(10_000, Math.floor(budgetMs * 0.4)))
      : options.timeoutMs;
  let emittedDeltas = 0;
  const res = await callServerSenseNovaStream(messages, {
    ...options,
    timeoutMs: primaryTimeoutMs,
    onDelta: (text) => {
      emittedDeltas += 1;
      options.onDelta?.(text);
    },
  });
  if (res.ok) return { ...res, provider: "sensenova" };
  // SenseNova is the primary provider: fall back to Cloudflare Workers AI
  // (Gemma) when configured, but never after the caller aborts, and in
  // streaming only before any delta has been emitted.
  if (!options.signal?.aborted && hasCloudflareFallback && emittedDeltas === 0) {
    const elapsed = Date.now() - startedAt;
    const fallback = await callServerCloudflareStream(messages, {
      temperature: options.temperature,
      maxOutputTokens: options.maxOutputTokens,
      reasoningEffort: options.reasoningEffort,
      timeoutMs: Math.min(35_000, Math.max(15_000, budgetMs - elapsed)),
      signal: options.signal,
      onDelta: options.onDelta,
    });
    if (fallback.ok) {
      return { ok: true, text: fallback.text, provider: "cloudflare", model: fallback.model };
    }
  }
  return { ...res, provider: "sensenova" };
}
