/**
 * Classify Supabase auth failures for the request gate.
 *
 * A stale or corrupted session cookie must send the visitor back to the login page. Only a
 * genuine provider/network failure should surface as "Authentication is unavailable" (503).
 */
export type AuthErrorLike = {
  name?: string;
  message?: string;
  code?: string;
  status?: number;
};

const API_KEY_PATTERN = /api key|invalid authentication credentials|no api key/i;
const STALE_SESSION_PATTERN =
  /refresh token|invalid jwt|jwt expired|jwt is invalid|invalid_grant|session missing|token has expired|user not found/i;
const STALE_SESSION_CODES = /refresh_token_not_found|invalid_grant|session_not_found|jwt_expired/i;

function asAuthError(error: unknown): AuthErrorLike {
  if (!error || typeof error !== "object") return {};
  return error as AuthErrorLike;
}

/** True when the stored session cannot be used and the visitor should sign in again. */
export function isStaleSessionError(error: unknown): boolean {
  const { name = "", message = "", code = "", status } = asAuthError(error);
  if (name === "AuthSessionMissingError") return true;
  // A bad server key is an environment problem, never a stale browser session.
  if (API_KEY_PATTERN.test(message)) return false;
  if (STALE_SESSION_PATTERN.test(message)) return true;
  if (code && STALE_SESSION_CODES.test(code)) return true;
  // Supabase answers 400/401 for unusable tokens; 5xx and network errors stay "unavailable".
  return status === 400 || status === 401;
}
