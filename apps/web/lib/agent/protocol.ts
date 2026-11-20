/** Single source of truth: backend/device_agent/protocol.json. */
import spec from "../../../../backend/device_agent/protocol.json";

export const AGENT_PROTOCOL = spec;
export const AGENT_PROTOCOL_VERSION = spec.protocol_version;
export const AGENT_LIMITS = spec.limits;
export type AgentSupportedSource = (typeof spec.supported_sources)[number];
