import "server-only";

import { AGENT_PROTOCOL } from "./protocol";

export type DeviceScopeInput = {
  executionTarget?: "server" | "device";
  kind?: string;
  keyword?: string;
  profileId?: string;
  sources: string[];
};

export type ScopeValidation = { ok: true } | { ok: false; reason: string };

/**
 * Server-side authority for the first-release device flow. The web form may offer more,
 * but a device job is only ever one keyword and one supported browser source.
 */
export function validateDeviceScope(input: DeviceScopeInput): ScopeValidation {
  if (input.executionTarget !== "device") return { ok: true };
  if (input.kind && input.kind !== "fetch") return { ok: false, reason: "unsupported_kind" };
  if (!input.keyword?.trim()) return { ok: false, reason: "keyword_required" };
  if (input.profileId) return { ok: false, reason: "keyword_only" };
  if (input.sources.length !== 1) return { ok: false, reason: "single_source" };
  const supported = new Set<string>(AGENT_PROTOCOL.supported_sources);
  if (!supported.has(input.sources[0])) return { ok: false, reason: "unsupported_source" };
  return { ok: true };
}
