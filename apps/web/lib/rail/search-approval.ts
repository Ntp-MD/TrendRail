import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { RailSession } from "./session";

const APPROVAL_TTL_MS = 5 * 60_000;

function signature(payload: string, question: string, scope: RailSession, key: string): Buffer {
  return createHmac("sha256", key)
    .update("trendrail:rail:public-search-approval:v1:")
    .update(JSON.stringify([scope.accountId, scope.workspaceId, scope.role, question, payload]))
    .digest();
}

export function createRailSearchApproval(
  getSigningKey = () =>
    process.env.RAIL_APPROVAL_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY,
  now = Date.now,
) {
  return {
    issue(question: string, publicTerms: string, scope: RailSession): string | null {
      const key = getSigningKey();
      if (!key || !scope.accountId || !scope.workspaceId || !scope.role) return null;
      const payload = Buffer.from(JSON.stringify([now() + APPROVAL_TTL_MS, publicTerms])).toString(
        "base64url",
      );
      return `${payload}.${signature(payload, question, scope, key).toString("base64url")}`;
    },
    verify(ticket: string | undefined, question: string, scope: RailSession): string | null {
      const key = getSigningKey();
      if (!ticket || !key || !scope.accountId || !scope.workspaceId || !scope.role) return null;
      const parts = ticket.split(".");
      if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
      const [payload, encodedSignature] = parts;
      const supplied = Buffer.from(encodedSignature, "base64url");
      const expected = signature(payload, question, scope, key);
      if (
        encodedSignature !== supplied.toString("base64url") ||
        supplied.length !== expected.length
      ) {
        return null;
      }
      if (!timingSafeEqual(supplied, expected)) return null;
      const [expiresAt, publicTerms] = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8"),
      );
      return expiresAt > now() ? publicTerms : null;
    },
  };
}
