import "server-only";

import { createHash, randomBytes } from "node:crypto";

/** Opaque, URL-safe token + the SHA-256 hash that is stored in Postgres. */
export function createOpaqueToken(): { token: string; tokenHash: string } {
  const token = randomBytes(24).toString("base64url");
  return { token, tokenHash: hashOpaqueToken(token) };
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Accept only URL-safe tokens before hashing to avoid log/DB surprises. */
export function isOpaqueToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{24,64}$/.test(token);
}
