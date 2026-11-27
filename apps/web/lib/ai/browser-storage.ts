/**
 * Browser-only storage and OpenRouter PKCE helpers for Client API & Client MCP modes.
 *
 * Security invariant: Browser API keys live ONLY in `sessionStorage` (default) or
 * `localStorage` (explicit user opt-in) and NEVER leave this browser toward TrendRail.
 */

import { type BrainMode, isBrainMode } from "@/lib/ai/contracts";

export type ClientApiProvider = "gemini" | "openrouter";

export type BrowserBrainPrefs = {
  mode: BrainMode;
  provider: ClientApiProvider;
  model: string;
  rememberOnDevice: boolean;
};

export type BrowserBrainConfig = BrowserBrainPrefs & {
  apiKey: string;
};

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const DEFAULT_CLIENT_MODELS: Record<ClientApiProvider, string> = {
  gemini: "gemini-2.5-flash",
  openrouter: "google/gemini-2.5-flash",
};

export const BRAIN_PREFS_STORAGE_KEY = "trendrail.brain.prefs.v1";
export const BRAIN_API_KEY_STORAGE_KEY = "trendrail.brain.key.v1";
export const OPENROUTER_PKCE_VERIFIER_KEY = "trendrail.brain.or_pkce_verifier";

const DEFAULT_PREFS: BrowserBrainPrefs = {
  mode: "owner",
  provider: "gemini",
  model: DEFAULT_CLIENT_MODELS.gemini,
  rememberOnDevice: false,
};

function defaultStores(): { session: StorageLike | null; local: StorageLike | null } {
  if (typeof window === "undefined") return { session: null, local: null };
  return {
    session: window.sessionStorage ?? null,
    local: window.localStorage ?? null,
  };
}

export function isClientApiProvider(value: unknown): value is ClientApiProvider {
  return value === "gemini" || value === "openrouter";
}

function safeGet(store: StorageLike | null | undefined, key: string): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(store: StorageLike | null | undefined, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Ignore quota/private-mode storage errors without crashing UI.
  }
}

function safeRemove(store: StorageLike | null | undefined, key: string): void {
  try {
    store?.removeItem(key);
  } catch {
    // Ignore storage removal errors.
  }
}

/** Read non-secret Brain preferences plus the browser-held API key (session first). */
export function readBrainConfig(stores?: {
  session?: StorageLike | null;
  local?: StorageLike | null;
}): BrowserBrainConfig {
  const active = stores
    ? { session: stores.session ?? null, local: stores.local ?? null }
    : defaultStores();
  let prefs: BrowserBrainPrefs = { ...DEFAULT_PREFS };
  const rawPrefs = safeGet(active.local, BRAIN_PREFS_STORAGE_KEY);
  if (rawPrefs) {
    try {
      const parsed = JSON.parse(rawPrefs) as Partial<BrowserBrainPrefs>;
      const provider = isClientApiProvider(parsed.provider) ? parsed.provider : DEFAULT_PREFS.provider;
      const mode = isBrainMode(parsed.mode) ? parsed.mode : DEFAULT_PREFS.mode;
      const model =
        typeof parsed.model === "string" && parsed.model.trim()
          ? parsed.model.trim().slice(0, 120)
          : DEFAULT_CLIENT_MODELS[provider];
      prefs = {
        mode,
        provider,
        model,
        rememberOnDevice: Boolean(parsed.rememberOnDevice),
      };
    } catch {
      prefs = { ...DEFAULT_PREFS };
    }
  }

  const sessionKey = safeGet(active.session, BRAIN_API_KEY_STORAGE_KEY)?.trim() ?? "";
  const localKey = prefs.rememberOnDevice
    ? (safeGet(active.local, BRAIN_API_KEY_STORAGE_KEY)?.trim() ?? "")
    : "";
  return {
    ...prefs,
    apiKey: sessionKey || localKey,
  };
}

/** Save non-secret Brain preferences; strips persistent key when remember-on-device is turned off. */
export function saveBrainPrefs(
  patch: Partial<BrowserBrainPrefs>,
  stores?: { session?: StorageLike | null; local?: StorageLike | null },
): BrowserBrainPrefs {
  const active = stores
    ? { session: stores.session ?? null, local: stores.local ?? null }
    : defaultStores();
  const current = readBrainConfig(active);
  const provider = isClientApiProvider(patch.provider) ? patch.provider : current.provider;
  const mode = isBrainMode(patch.mode) ? patch.mode : current.mode;
  const modelInput = typeof patch.model === "string" ? patch.model.trim() : current.model;
  const model =
    patch.provider && patch.provider !== current.provider && !patch.model
      ? DEFAULT_CLIENT_MODELS[provider]
      : modelInput || DEFAULT_CLIENT_MODELS[provider];
  const rememberOnDevice =
    typeof patch.rememberOnDevice === "boolean" ? patch.rememberOnDevice : current.rememberOnDevice;

  const next: BrowserBrainPrefs = { mode, provider, model, rememberOnDevice };
  safeSet(active.local, BRAIN_PREFS_STORAGE_KEY, JSON.stringify(next));

  if (!rememberOnDevice) {
    // Move any persistent key to sessionStorage before removing from localStorage.
    if (current.apiKey && !safeGet(active.session, BRAIN_API_KEY_STORAGE_KEY)) {
      safeSet(active.session, BRAIN_API_KEY_STORAGE_KEY, current.apiKey);
    }
    safeRemove(active.local, BRAIN_API_KEY_STORAGE_KEY);
  } else if (current.apiKey) {
    safeSet(active.local, BRAIN_API_KEY_STORAGE_KEY, current.apiKey);
  }

  return next;
}

/** Store API key in sessionStorage (default) and optionally in localStorage on explicit opt-in. */
export function saveBrowserApiKey(
  rawKey: string,
  rememberOnDevice: boolean,
  stores?: { session?: StorageLike | null; local?: StorageLike | null },
): string {
  const active = stores
    ? { session: stores.session ?? null, local: stores.local ?? null }
    : defaultStores();
  const key = rawKey.trim();
  if (!key) {
    clearBrowserApiKey(active);
    return "";
  }
  safeSet(active.session, BRAIN_API_KEY_STORAGE_KEY, key);
  if (rememberOnDevice) {
    safeSet(active.local, BRAIN_API_KEY_STORAGE_KEY, key);
  } else {
    safeRemove(active.local, BRAIN_API_KEY_STORAGE_KEY);
  }
  return key;
}

/** Clear API keys from both sessionStorage and localStorage. */
export function clearBrowserApiKey(stores?: {
  session?: StorageLike | null;
  local?: StorageLike | null;
}): void {
  const active = stores
    ? { session: stores.session ?? null, local: stores.local ?? null }
    : defaultStores();
  safeRemove(active.session, BRAIN_API_KEY_STORAGE_KEY);
  safeRemove(active.local, BRAIN_API_KEY_STORAGE_KEY);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const encoded =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Generate a S256 PKCE verifier + challenge directly in Web Crypto. */
export async function createPkcePair(cryptoImpl?: Crypto): Promise<{
  verifier: string;
  challenge: string;
}> {
  const c = cryptoImpl ?? globalThis.crypto;
  if (!c?.getRandomValues || !c?.subtle?.digest) {
    throw new Error("Web Crypto PKCE unavailable in this environment");
  }
  const random = new Uint8Array(32);
  c.getRandomValues(random);
  const verifier = toBase64Url(random);
  const encoded = new TextEncoder().encode(verifier);
  const digest = await c.subtle.digest("SHA-256", encoded);
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

/** Start OpenRouter OAuth PKCE flow, storing the verifier strictly in sessionStorage. */
export async function startOpenRouterPkce(
  callbackUrl: string,
  options?: {
    session?: StorageLike | null;
    cryptoImpl?: Crypto;
  },
): Promise<string> {
  const session = options?.session ?? defaultStores().session;
  const { verifier, challenge } = await createPkcePair(options?.cryptoImpl);
  safeSet(session, OPENROUTER_PKCE_VERIFIER_KEY, verifier);
  const params = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `https://openrouter.ai/auth?${params.toString()}`;
}

/**
 * Exchange OpenRouter PKCE ?code= directly from browser to https://openrouter.ai/api/v1/auth/keys
 * and store the resulting API key strictly in browser storage. Never sends keys to TrendRail.
 */
export async function exchangeOpenRouterCode(
  code: string,
  options?: {
    fetchImpl?: typeof fetch;
    session?: StorageLike | null;
    local?: StorageLike | null;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const stores = {
    session: options?.session ?? defaultStores().session,
    local: options?.local ?? defaultStores().local,
  };
  const verifier = safeGet(stores.session, OPENROUTER_PKCE_VERIFIER_KEY)?.trim() ?? "";
  safeRemove(stores.session, OPENROUTER_PKCE_VERIFIER_KEY);
  const trimmedCode = code.trim();
  if (!trimmedCode || !verifier) {
    return {
      ok: false,
      error: "ไม่พบ session PKCE สำหรับ OpenRouter — กดเชื่อมต่อใหม่อีกครั้ง",
    };
  }

  const fetchFn = options?.fetchImpl ?? globalThis.fetch;
  let response: Response;
  try {
    response = await fetchFn("https://openrouter.ai/api/v1/auth/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: trimmedCode,
        code_verifier: verifier,
        code_challenge_method: "S256",
      }),
    });
  } catch {
    return {
      ok: false,
      error: "เชื่อมต่อ OpenRouter ไม่สำเร็จ (ปัญหาเครือข่ายหรือ CORS)",
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      error: `OpenRouter ปฏิเสธรหัสเชื่อมต่อ (${response.status})`,
    };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: "ข้อมูลตอบกลับจาก OpenRouter ไม่ใช่ JSON" };
  }
  const key =
    data && typeof data === "object" && typeof (data as { key?: unknown }).key === "string"
      ? (data as { key: string }).key.trim()
      : "";
  if (!key) {
    return { ok: false, error: "ไม่พบ API key ในคำตอบของ OpenRouter" };
  }

  const current = readBrainConfig(stores);
  saveBrainPrefs({ provider: "openrouter", mode: "client_api" }, stores);
  saveBrowserApiKey(key, current.rememberOnDevice, stores);
  return { ok: true };
}
