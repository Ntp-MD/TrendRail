import "server-only";

export const DEFAULT_CLOUDFLARE_AI_MODEL = "@cf/google/gemma-4-26b-a4b-it";
export const DEFAULT_CLOUDFLARE_FAST_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const DEFAULT_TIMEOUT_MS = 35_000;

export type CloudflareCallErrorCode =
  | "missing_key"
  | "rate_limited"
  | "provider_error"
  | "network_error"
  | "empty_response";

export type CloudflareCallResult =
  | { ok: true; text: string; model: string }
  | { ok: false; code: CloudflareCallErrorCode; status?: number; model: string; message: string };

export type CloudflareStreamResult =
  | { ok: true; text: string; model: string }
  | { ok: false; code: CloudflareCallErrorCode; status?: number; model: string; message: string };

export type CloudflareChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type CloudflareCallOptions = {
  temperature?: number;
  maxOutputTokens?: number;
  /** Alias for `maxOutputTokens`. */
  requestedOutputTokens?: number;
  timeoutMs?: number;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high";
  responseMimeType?: string | null;
  signal?: AbortSignal;
};

type CloudflareStreamOptions = CloudflareCallOptions & {
  onDelta?: (text: string) => void;
};

export function serverCloudflareModel(): string {
  return process.env.CLOUDFLARE_AI_MODEL?.trim() || DEFAULT_CLOUDFLARE_AI_MODEL;
}

export function serverCloudflareFastModel(): string {
  return process.env.CLOUDFLARE_FAST_AI_MODEL?.trim() || DEFAULT_CLOUDFLARE_FAST_MODEL;
}

export function hasServerCloudflareKey(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim(),
  );
}

function endpointForCompletions(accountId: string): string {
  return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1/chat/completions`;
}

function redactSecrets(message: string, secrets: readonly string[]): string {
  let out = message;
  for (const raw of secrets) {
    const secret = raw.trim();
    if (secret) out = out.split(secret).join("[redacted]");
  }
  return out;
}

function resolveMaxTokens(
  requested?: number,
  reasoningEffort?: "low" | "medium" | "high",
): number {
  if (reasoningEffort === "low") {
    return Math.max(1024, Math.min(1500, Math.round((requested ?? 700) * 2)));
  }
  return Math.max(2048, Math.round((requested ?? 1024) * 4));
}

function toMessages(input: string | readonly CloudflareChatMessage[]): CloudflareChatMessage[] {
  if (typeof input === "string") return [{ role: "user", content: input }];
  if (Array.isArray(input)) {
    const messages = input
      .filter(
        (message): message is CloudflareChatMessage =>
          Boolean(message) &&
          typeof message === "object" &&
          typeof message.content === "string" &&
          (message.role === "system" || message.role === "user" || message.role === "assistant"),
      )
      .map((message) => ({ role: message.role, content: message.content }));
    if (messages.length > 0) return messages;
  }
  return [{ role: "user", content: typeof input === "string" ? input : "" }];
}

function reportedModel(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const model = (payload as { model?: unknown }).model;
  return typeof model === "string" && model.trim() ? model.trim() : null;
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : "",
      )
      .join("");
  }
  return "";
}

function extractChoiceContent(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length) return null;
  const text = contentText((choices[0] as { message?: { content?: unknown } })?.message?.content);
  const trimmed = text.trim();
  return trimmed || null;
}

function streamDeltaText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || !choices.length) return "";
  return contentText((choices[0] as { delta?: { content?: unknown } })?.delta?.content);
}

type CloudflareCredentials = { accountId: string; token: string };

function serverCloudflareCredentials(): CloudflareCredentials | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "";
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim() ?? "";
  if (!accountId || !token) return null;
  return { accountId, token };
}

function missingKeyResult(model: string): CloudflareCallResult {
  return {
    ok: false,
    code: "missing_key",
    model,
    message: "CLOUDFLARE_ACCOUNT_ID/CLOUDFLARE_API_TOKEN missing",
  };
}

/**
 * Server-only Cloudflare Workers AI OpenAI-compatible Chat Completions adapter.
 * Reads `CLOUDFLARE_ACCOUNT_ID`/`CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_AI_MODEL`
 * exclusively from server env, budgets `max_tokens` to at least 2048, and
 * surfaces only the completion content plus the server-reported model.
 */
export async function callServerCloudflare(
  prompt: string | readonly CloudflareChatMessage[],
  options: CloudflareCallOptions = {},
): Promise<CloudflareCallResult> {
  const model = options.model?.trim() || (options.reasoningEffort === "low" ? serverCloudflareFastModel() : serverCloudflareModel());
  const credentials = serverCloudflareCredentials();
  if (!credentials) return missingKeyResult(model);
  if (options.signal?.aborted) {
    return { ok: false, code: "network_error", model, message: "cloudflare request aborted" };
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await fetch(endpointForCompletions(credentials.accountId), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${credentials.token}`,
      },
      body: JSON.stringify({
        model,
        messages: toMessages(prompt),
        temperature: options.temperature ?? 0.4,
        max_tokens: resolveMaxTokens(
          options.maxOutputTokens ?? options.requestedOutputTokens,
          options.reasoningEffort,
        ),
      }),
      signal: options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal,
    });
  } catch (error) {
    return {
      ok: false,
      code: "network_error",
      model,
      message:
        error instanceof Error
          ? redactSecrets(error.message, [credentials.token])
          : "cloudflare network error",
    };
  }

  if (response.status === 429 || response.status === 503) {
    return {
      ok: false,
      code: "rate_limited",
      status: response.status,
      model,
      message: `cloudflare ${response.status}`,
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      code: "provider_error",
      status: response.status,
      model,
      message: `cloudflare ${response.status}`,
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
      message: "cloudflare invalid json payload",
    };
  }

  const text = extractChoiceContent(json);
  if (!text) {
    return {
      ok: false,
      code: "empty_response",
      model,
      message: "cloudflare response empty",
    };
  }
  return { ok: true, text, model: reportedModel(json) ?? model };
}

/**
 * Streaming variant for chat surfaces. Deltas are forwarded to `onDelta` as
 * they arrive; only `delta.content` text is surfaced.
 */
export async function callServerCloudflareStream(
  messages: readonly CloudflareChatMessage[] | string,
  options: CloudflareStreamOptions = {},
): Promise<CloudflareStreamResult> {
  const model = options.model?.trim() || (options.reasoningEffort === "low" ? serverCloudflareFastModel() : serverCloudflareModel());
  const credentials = serverCloudflareCredentials();
  if (!credentials) return missingKeyResult(model);

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener("abort", onExternalAbort, { once: true });
  if (options.signal?.aborted) controller.abort();

  let activeReader: ReadableStreamDefaultReader<Uint8Array> | undefined;

  try {
    let response: Response;
    try {
      response = await fetch(endpointForCompletions(credentials.accountId), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${credentials.token}`,
        },
        body: JSON.stringify({
          model,
          messages: toMessages(messages),
          stream: true,
          temperature: options.temperature ?? 0.5,
          max_tokens: resolveMaxTokens(
            options.maxOutputTokens ?? options.requestedOutputTokens,
            options.reasoningEffort,
          ),
        }),
        signal: controller.signal,
      });
    } catch (error) {
      return {
        ok: false,
        code: "network_error",
        model,
        message:
          error instanceof Error
            ? redactSecrets(error.message, [credentials.token])
            : "cloudflare stream error",
      };
    }

    if (response.status === 429 || response.status === 503) {
      return {
        ok: false,
        code: "rate_limited",
        status: response.status,
        model,
        message: `cloudflare ${response.status}`,
      };
    }
    if (!response.ok || !response.body) {
      return {
        ok: false,
        code: "provider_error",
        status: response.status,
        model,
        message: `cloudflare ${response.status}`,
      };
    }

    const reader = response.body.getReader();
    activeReader = reader;
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";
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
      serverModel = reportedModel(payload) ?? serverModel;
      const delta = streamDeltaText(payload);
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
      return { ok: false, code: "empty_response", model, message: "cloudflare stream empty" };
    }
    return { ok: true, text, model: serverModel ?? model };
  } catch (error) {
    const message =
      error instanceof Error && error.name === "AbortError"
        ? "cloudflare stream aborted"
        : error instanceof Error
          ? redactSecrets(error.message, [credentials.token])
          : "cloudflare stream error";
    return { ok: false, code: "network_error", model, message };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
    await activeReader?.cancel().catch(() => {});
  }
}
