import "server-only";

import {
  callServerGemini,
  type GeminiCallErrorCode,
  hasServerGeminiKey,
  serverGeminiModel,
} from "@/lib/ai/adapters/gemini-server";
import {
  callServerSenseNova,
  hasServerSenseNovaKey,
  type SenseNovaCallErrorCode,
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

/** Unified server LLM dispatch for Overview, Ideas, Plan, SWOT, and Analysis Workbench. */
export async function callServerLlm(
  prompt: string,
  options: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    model?: string;
  } = {},
): Promise<ServerLlmCallResult> {
  const provider = activeServerLlmProvider();
  if (provider === "gemini") {
    const res = await callServerGemini(prompt, options);
    return { ...res, provider: "gemini" };
  }
  const res = await callServerSenseNova(prompt, options);
  return { ...res, provider: "sensenova" };
}
