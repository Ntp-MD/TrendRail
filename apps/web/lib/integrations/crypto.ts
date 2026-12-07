import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const VERSION = "v1";
const IV_BYTES = 12;

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(secret).digest();
}

/** Encrypt a credential into a `v1:<iv>:<tag>:<data>` base64 envelope. */
export function encryptSecret(plaintext: string, secret: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(secret), iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const ivPart = iv.toString("base64");
  const tagPart = cipher.getAuthTag().toString("base64");
  const dataPart = data.toString("base64");
  return `${VERSION}:${ivPart}:${tagPart}:${dataPart}`;
}

/** Decrypt a v1 envelope; throws on a malformed envelope or failed authentication. */
export function decryptSecret(ciphertext: string, secret: string): string {
  const parts = ciphertext.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION || parts.slice(1).some((part) => !part)) {
    throw new Error("Invalid encrypted secret envelope");
  }
  const iv = Buffer.from(parts[1], "base64");
  const tag = Buffer.from(parts[2], "base64");
  const data = Buffer.from(parts[3], "base64");
  if (iv.length !== IV_BYTES || tag.length !== 16) {
    throw new Error("Invalid encrypted secret envelope");
  }
  const decipher = createDecipheriv("aes-256-gcm", deriveKey(secret), iv, {
    authTagLength: 16,
  });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

/** Non-secret display hint: the last four code points of the credential. */
export function keyHint(plaintext: string): string {
  // slice(-4) can split a surrogate pair and produce a broken half-character.
  return Array.from(plaintext).slice(-4).join("");
}
