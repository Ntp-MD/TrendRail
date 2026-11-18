/** Pure invite rules shared by the server helpers, pages and tests. */
import { EXPIRY_DAYS, isExpiryDays, type ExpiryDays } from "./expiry";

export const INVITE_EXPIRY_DAYS = EXPIRY_DAYS;
export type InviteExpiryDays = ExpiryDays;

export type InviteInvitation = {
  email: string | null;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
};

export type InviteState = "valid" | "expired" | "used" | "revoked";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const value = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function inviteExpiryAt(days: number, now = Date.now()): string | null {
  if (!isExpiryDays(days)) return null;
  return new Date(now + days * 86_400_000).toISOString();
}

export function inviteState(invite: InviteInvitation, now = Date.now()): InviteState {
  if (invite.revoked_at) return "revoked";
  if (invite.used_at) return "used";
  const expires = Date.parse(invite.expires_at);
  if (!Number.isFinite(expires) || expires <= now) return "expired";
  return "valid";
}

/** An invite is usable by this email when it is valid and either open or email-locked. */
export function inviteMatchesEmail(invite: InviteInvitation, email: string): boolean {
  if (inviteState(invite) !== "valid") return false;
  if (!invite.email) return true;
  return normalizeEmail(invite.email) === normalizeEmail(email);
}

/** An open invite accepts one email; a bound invite accepts only the same email. */
export function canBindInviteEmail(invite: InviteInvitation, rawEmail: string): boolean {
  if (inviteState(invite) !== "valid") return false;
  if (!invite.email) return isValidEmail(rawEmail);
  return normalizeEmail(invite.email) === normalizeEmail(rawEmail);
}

/** Used/expired/revoked or a different bound email cannot claim. */
export function canClaimInvite(invite: InviteInvitation, rawEmail: string): boolean {
  return inviteState(invite) === "valid" && inviteMatchesEmail(invite, rawEmail);
}

export function inviteExpiryLabel(days: InviteExpiryDays): string {
  return `${days} วัน`;
}
