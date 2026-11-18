/** Shared expiry windows for client share links and account/workspace invites. */
import { EXPIRY_DAYS, type ExpiryDays } from "./rules";

export type { ExpiryDays };
export { EXPIRY_DAYS };

export function isExpiryDays(value: number): value is ExpiryDays {
  return (EXPIRY_DAYS as readonly number[]).includes(value);
}
