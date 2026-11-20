import spec from "../../../../backend/device_agent/protocol.json";

/** Source readiness vocabulary shared with backend/device_agent/protocol.json. */
export type SourceState = "ready" | "login_required" | "challenge" | "unsupported" | "unknown";

export const SOURCE_STATES: readonly SourceState[] = [
  "ready",
  "login_required",
  "challenge",
  "unsupported",
  "unknown",
];

export const SUPPORTED_AGENT_SOURCES: readonly string[] = spec.supported_sources;

export function isSupportedAgentSource(source: string): boolean {
  return SUPPORTED_AGENT_SOURCES.includes(source);
}

export function isSourceState(state: string): state is SourceState {
  return (SOURCE_STATES as readonly string[]).includes(state);
}

/** Sanitize a device-reported reason: bounded identifier, never free-form error text. */
export function sourceReasonCode(value: unknown): string {
  const reason =
    typeof value === "string" ? value.trim().slice(0, spec.limits.max_source_reason_chars) : "";
  return /^[a-z0-9_.:-]*$/.test(reason) ? reason : "";
}
