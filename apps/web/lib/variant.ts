import "server-only";

import { appVariant } from "./variant-core";

export type { AppVariant } from "./variant-core";
export { appVariant };

export function isWritable(): boolean {
  return appVariant() === "prod";
}

export function assertWritable(): void {
  if (!isWritable()) throw new Error("Read-only deployment: writes are disabled");
}
