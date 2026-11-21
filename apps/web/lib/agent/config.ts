import { appVariant } from "@/lib/variant-core";

/** Customer-device execution is available only when explicitly enabled on prod. */
export function isDeviceAgentEnabled(): boolean {
  return appVariant() === "prod" && process.env.DEVICE_AGENT_ENABLED === "1";
}
