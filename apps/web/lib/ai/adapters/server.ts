import "server-only";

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

export type ServerLlmProvider = "sensenova" | "gemini";
export type ServerLlmErrorCode = GeminiCallErrorCode | SenseNovaCallErrorCode;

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
 * explicit AI_PROVIDER env ("sensenova" | "gemini") wins, else auto-detect
 * SENSENOVA_API_KEY first, then GEMINI_API_KEY (defaulting to sensenova when unconfigured).
 */
export function activeServerLlmProvider(): ServerLlmProvider {
  const configured = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (configured === "sensenova") return "sensenova";
  if (configured === "gemini") return "gemini";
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
  const res = await callServerSenseNova(prompt, {
    temperature: options.temperature,
    maxOutputTokens: options.maxOutputTokens,
    timeoutMs: options.timeoutMs,
    model: options.model,
    responseMimeType: options.responseMimeType,
    reasoningEffort: options.reasoningEffort,
  });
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
 * Provider-agnostic streaming dispatch. SenseNova streams tokens. Gemini has no streaming
 * adapter yet, so it is called once and the complete reply is delivered as one delta.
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
  const res = await callServerSenseNovaStream(messages, options);
  return { ...res, provider: "sensenova" };
}
