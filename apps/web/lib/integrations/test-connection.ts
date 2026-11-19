import "server-only";

import type { SetupMode } from "@/lib/integrations/source-help";

export type ConnectionResult = { ok: boolean; message: string };

type ApiEndpoint = {
  url: string;
  /** Header used to send the transient key to the provider. */
  header: string;
  /** Prefix before the key; CKAN-style APIs take the raw key. */
  prefix: string;
};

/**
 * Single source of truth for real key-test endpoints. Only sources whose mode is
 * `api` in SETUP_HELP belong here; a source without an endpoint must fail closed
 * rather than report a fake success.
 */
const API_ENDPOINTS: Record<string, ApiEndpoint> = {
  // Bluesky AppView: documented read endpoint that accepts the app token as a bearer.
  S01: {
    url: "https://api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=bsky.app",
    header: "Authorization",
    prefix: "Bearer ",
  },
  // Mastodon: per-instance; verify_credentials on the flagship instance is the
  // documented way to check that an access token works.
  S05: {
    url: "https://mastodon.social/api/v1/accounts/verify_credentials",
    header: "Authorization",
    prefix: "Bearer ",
  },
  // data.go.th exposes a CKAN action API; a raw key goes in the Authorization header.
  S09: {
    url: "https://data.go.th/api/3/action/package_list",
    header: "Authorization",
    prefix: "",
  },
  // RSSHub is self-hosted; the official public instance is the only fixed URL.
  S10: {
    url: "https://rsshub.app/",
    header: "Authorization",
    prefix: "",
  },
};

const MIN_KEY_LENGTH = 16;
const TIMEOUT_MS = 8000;

/**
 * Test a credential in-process. The key is used once as an outbound header and is
 * never returned, logged, echoed in a message, or persisted here.
 */
export async function testProviderConnection(
  sourceId: string,
  key: string,
  mode: SetupMode,
): Promise<ConnectionResult> {
  if (mode === "format") {
    if (key.trim().length < MIN_KEY_LENGTH) {
      return { ok: false, message: `Key too short — minimum ${MIN_KEY_LENGTH} characters` };
    }
    // Shape is plausible but there is no collector to prove the key works. This is
    // deliberately not a success: the UI must show "awaiting collector".
    return { ok: false, message: "Key format accepted — awaiting collector" };
  }

  if (mode === "api") {
    const endpoint = API_ENDPOINTS[sourceId];
    if (!endpoint) return { ok: false, message: "No test endpoint configured for this source" };
    try {
      const response = await fetch(endpoint.url, {
        method: "GET",
        headers: { [endpoint.header]: `${endpoint.prefix}${key}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      return response.ok
        ? { ok: true, message: "Connection successful" }
        : { ok: false, message: `Provider rejected the key (${response.status})` };
    } catch {
      return { ok: false, message: "Connection check failed" };
    }
  }

  return { ok: false, message: "No connection test for this source" };
}
