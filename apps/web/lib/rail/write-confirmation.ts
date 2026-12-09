import "server-only";

import { randomBytes } from "node:crypto";

/**
 * Scoped, single-use confirmation for model-proposed writes in the Jarvis loop.
 *
 * A model-proposed mutation (a platform tool whose registry definition has
 * `requiresWrite: true`, or a legacy `<raily-write>` envelope) is never
 * executed in the turn that proposes it. Instead the loop stores an immutable
 * pending entry here and shows the exact proposed data plus an opaque random
 * token. The write runs only when the human later sends the exact chat text
 * `confirm <token>` (or `ยืนยัน <token>`); `cancel <token>` / `ยกเลิก <token>`
 * discards it with no effect. Confirmation text is read by the loop only from
 * the explicit trusted handler argument, never from chat history, model text,
 * or platform data.
 *
 * Storage is a bounded in-memory map: entries expire quickly, are consumed
 * before any awaited execution, and are bound to the server-verified
 * workspace, account, owner, and surface from the original turn. Only the
 * "lead"/"widget" surfaces with a complete binding and an owner/admin/editor
 * role may propose, cancel, or confirm; entries are frozen after creation.
 * Pending data is never exposed on a binding mismatch. Limitation: entries live in
 * this process only, so a restart or a different process loses them and the
 * change must be proposed again.
 */

export const WRITE_CONFIRMATION_TTL_MS = 10 * 60 * 1000;
export const MAX_PENDING_WRITES = 256;
export const MAX_PENDING_WRITES_PER_SCOPE = 16;
/** Proposed args/envelopes larger than this are refused, never truncated. */
export const MAX_PROPOSED_WRITE_CHARS = 8_000;
/** Total preview text returned for one turn; beyond this, refuse instead of truncating. */
export const MAX_CONFIRMATION_PREVIEW_CHARS = 8_000;

const ALLOWED_WRITE_SURFACES = new Set(["lead", "widget"]);

/** Only the explicit Lead or widget surfaces may propose, cancel, or confirm writes. */
export function isAllowedWriteSurface(surface: unknown): boolean {
  return typeof surface === "string" && ALLOWED_WRITE_SURFACES.has(surface.trim());
}

/** Only owner/admin/editor roles may propose, cancel, or confirm writes. */
export function isWritableWriteRole(role: unknown): boolean {
  return role === "owner" || role === "admin" || role === "editor";
}

const TOKEN_BYTES = 12; // 24 lowercase hex chars.
const TOKEN_RE = /^[0-9a-f]{24}$/;
const COMMAND_RE = /^(confirm|ยืนยัน|cancel|ยกเลิก)\s+(\S+)$/i;

export type WriteConfirmationCommand = {
  action: "confirm" | "cancel";
  token: string;
};

export type PendingWriteBinding = {
  workspaceId: string;
  accountId: string;
  ownerId: string;
  surface: string;
};

type PendingWriteBase = {
  token: string;
  binding: PendingWriteBinding;
  lang: "th" | "en";
  evidenceUrls: readonly string[];
  evidenceNumbers: readonly number[];
  createdAt: number;
  expiresAt: number;
};

export type PendingToolWrite = PendingWriteBase & {
  kind: "tool";
  tool: string;
  args: Readonly<Record<string, unknown>>;
  titleTh: string;
  titleEn: string;
};

export type PendingEnvelopeWrite = PendingWriteBase & {
  kind: "envelope";
  actionLabel: string;
  payloadJson: string;
  envelopeRaw: string;
};

export type PendingWrite = PendingToolWrite | PendingEnvelopeWrite;

export type TakePendingWriteResult =
  | { ok: true; pending: PendingWrite }
  | { ok: false; reason: "missing" | "expired" | "mismatch" };

const PENDING = new Map<string, PendingWrite>();

function normalizeBinding(binding: PendingWriteBinding): PendingWriteBinding {
  return {
    workspaceId: binding.workspaceId?.trim() ?? "",
    accountId: binding.accountId?.trim() ?? "",
    ownerId: binding.ownerId?.trim() ?? "",
    surface: binding.surface?.trim() ?? "",
  };
}

/** Current binding is usable only with nonempty verified ids and an allowed surface. */
export function hasCompleteWriteBinding(binding: PendingWriteBinding): boolean {
  const normalized = normalizeBinding(binding);
  return (
    Boolean(normalized.workspaceId && normalized.accountId && normalized.ownerId) &&
    isAllowedWriteSurface(normalized.surface)
  );
}

function bindingMatches(a: PendingWriteBinding, b: PendingWriteBinding): boolean {
  const left = normalizeBinding(a);
  const right = normalizeBinding(b);
  return (
    left.workspaceId === right.workspaceId &&
    left.accountId === right.accountId &&
    left.ownerId === right.ownerId &&
    left.surface === right.surface
  );
}

function pruneExpired(now: number): void {
  for (const [token, entry] of PENDING) {
    if (entry.expiresAt <= now) PENDING.delete(token);
  }
}

function scopeKey(binding: PendingWriteBinding): string {
  const normalized = normalizeBinding(binding);
  return [
    normalized.workspaceId,
    normalized.accountId,
    normalized.ownerId,
    normalized.surface,
  ].join("\u0000");
}

/** Deterministic JSON with sorted object keys, for exact previews and size checks. */
export function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}

/** Size of the exact proposed data; Infinity when it cannot be serialized. */
export function proposedWriteSize(value: unknown): number {
  try {
    return stableJson(value).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** Deep-copy JSON-safe proposed data so later mutation cannot alter a pending entry. */
export function cloneJsonValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function deepFreezeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    for (const item of value) deepFreezeJson(item);
    return Object.freeze(value);
  }
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) deepFreezeJson(child);
    return Object.freeze(value);
  }
  return value;
}

export type CreatePendingToolWriteInput = {
  kind: "tool";
  tool: string;
  args: Record<string, unknown>;
  titleTh: string;
  titleEn: string;
  binding: PendingWriteBinding;
  lang: "th" | "en";
  evidenceUrls: readonly string[];
  evidenceNumbers: readonly number[];
  now?: number;
};

export type CreatePendingEnvelopeWriteInput = {
  kind: "envelope";
  actionLabel: string;
  payloadJson: string;
  envelopeRaw: string;
  binding: PendingWriteBinding;
  lang: "th" | "en";
  evidenceUrls: readonly string[];
  evidenceNumbers: readonly number[];
  now?: number;
};

/**
 * Store an immutable pending write and return it (with its token), or null
 * when the bounded store is full for this scope/process after pruning.
 */
export function createPendingWrite(
  input: CreatePendingToolWriteInput | CreatePendingEnvelopeWriteInput,
): PendingWrite | null {
  const now = input.now ?? Date.now();
  pruneExpired(now);
  // Store-level size guard: never persist material that cannot be previewed whole.
  if (
    (input.kind === "tool" && proposedWriteSize(input.args) > MAX_PROPOSED_WRITE_CHARS) ||
    (input.kind === "envelope" &&
      (input.envelopeRaw.length > MAX_PROPOSED_WRITE_CHARS ||
        input.payloadJson.length > MAX_PROPOSED_WRITE_CHARS))
  ) {
    return null;
  }
  const binding = Object.freeze(normalizeBinding(input.binding)) as PendingWriteBinding;
  const scope = scopeKey(binding);
  let scopeCount = 0;
  for (const entry of PENDING.values()) {
    if (scopeKey(entry.binding) === scope) scopeCount += 1;
  }
  if (PENDING.size >= MAX_PENDING_WRITES || scopeCount >= MAX_PENDING_WRITES_PER_SCOPE) {
    return null;
  }

  let token = "";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    token = randomBytes(TOKEN_BYTES).toString("hex");
    if (!PENDING.has(token)) break;
    token = "";
  }
  if (!token || !TOKEN_RE.test(token)) return null;

  const base: PendingWriteBase = {
    token,
    binding,
    lang: input.lang,
    evidenceUrls: Object.freeze([...input.evidenceUrls]),
    evidenceNumbers: Object.freeze([...input.evidenceNumbers]),
    createdAt: now,
    expiresAt: now + WRITE_CONFIRMATION_TTL_MS,
  };

  // Freeze the whole entry (binding, evidence copies, args) so no caller can
  // mutate stored or taken state; executors receive fresh clones instead.
  const pending = deepFreezeJson(
    input.kind === "tool"
      ? {
          ...base,
          kind: "tool",
          tool: input.tool,
          args: cloneJsonValue(input.args),
          titleTh: input.titleTh,
          titleEn: input.titleEn,
        }
      : {
          ...base,
          kind: "envelope",
          actionLabel: input.actionLabel,
          payloadJson: input.payloadJson,
          envelopeRaw: input.envelopeRaw,
        },
  ) as PendingWrite;

  PENDING.set(token, pending);
  return pending;
}

/**
 * Consume a pending write by token and binding. A matching entry is deleted
 * before this returns (single-use, consume-before-await); a foreign or
 * replayed token reveals nothing and leaves the owner's entry untouched.
 */
export function takePendingWrite(
  token: string,
  binding: PendingWriteBinding,
  now: number = Date.now(),
): TakePendingWriteResult {
  const entry = PENDING.get(token);
  if (!entry) return { ok: false, reason: "missing" };
  if (entry.expiresAt <= now) {
    PENDING.delete(token);
    return { ok: false, reason: "expired" };
  }
  if (!bindingMatches(entry.binding, binding)) return { ok: false, reason: "mismatch" };
  PENDING.delete(token);
  return { ok: true, pending: entry };
}

/** Discard a pending write by exact cancel command; false reveals nothing on mismatch. */
export function cancelPendingWrite(
  token: string,
  binding: PendingWriteBinding,
  now: number = Date.now(),
): boolean {
  const entry = PENDING.get(token);
  if (!entry) return false;
  if (entry.expiresAt <= now) {
    PENDING.delete(token);
    return false;
  }
  if (!bindingMatches(entry.binding, binding)) return false;
  PENDING.delete(token);
  return true;
}

/**
 * Parse the exact ordinary-chat confirmation grammar from trusted current
 * user text: anchored `confirm <token>` / `ยืนยัน <token>` or
 * `cancel <token>` / `ยกเลิก <token>` with nothing else (no suffixes).
 */
export function parseWriteConfirmationCommand(text: unknown): WriteConfirmationCommand | null {
  if (typeof text !== "string") return null;
  const match = COMMAND_RE.exec(text.trim());
  if (!match) return null;
  const verb = (match[1] ?? "").toLowerCase();
  const token = match[2] ?? "";
  if (!token) return null;
  return {
    action: verb === "confirm" || verb === "ยืนยัน" ? "confirm" : "cancel",
    token,
  };
}

export type WriteRefusalReason = "unavailable" | "rejected" | "oversized";

/** Short deterministic preview showing the exact proposed data for every pending write. */
export function formatWriteConfirmationPreview(
  pendings: readonly PendingWrite[],
  lang: "th" | "en",
  refusalReason?: WriteRefusalReason | null,
): string {
  const isEn = lang === "en";
  const lines: string[] = [
    isEn
      ? "Please confirm before I apply this — nothing has been changed yet:"
      : "กรุณายืนยันก่อนดำเนินการ — ยังไม่มีอะไรถูกเปลี่ยนแปลง:",
  ];
  for (const pending of pendings) {
    if (pending.kind === "tool") {
      const title = (isEn ? pending.titleEn : pending.titleTh) || pending.tool;
      lines.push(`- ${pending.tool} (${title}): ${stableJson(pending.args)}`);
    } else {
      lines.push(
        isEn
          ? `- Legacy write "${pending.actionLabel}": ${pending.payloadJson}`
          : `- คำสั่งเขียนแบบเดิม "${pending.actionLabel}": ${pending.payloadJson}`,
      );
    }
    lines.push(
      isEn
        ? `  Reply exactly "confirm ${pending.token}" to apply it, or "cancel ${pending.token}" to discard it.`
        : `  พิมพ์ "ยืนยัน ${pending.token}" เพื่อยืนยัน หรือ "ยกเลิก ${pending.token}" เพื่อยกเลิก`,
    );
  }
  if (refusalReason) lines.push(formatWriteRefusal(lang, refusalReason));
  lines.push(
    isEn
      ? "Each confirmation works once and expires soon. If the server restarts before you reply, please ask me to propose it again."
      : "แต่ละการยืนยันใช้ได้ครั้งเดียวและหมดอายุเร็ว ๆ นี้ หากเซิร์ฟเวอร์รีสตาร์ทก่อนตอบ กรุณาให้ผมเสนอรายการนี้อีกครั้ง",
  );
  return lines.join("\n");
}

/** Generic refusal for unknown, expired, foreign, or replayed tokens. Never exposes pending data. */
export function formatWriteConfirmationRefusal(lang: "th" | "en"): string {
  return lang === "en"
    ? "That confirmation code is invalid or expired, so nothing was changed. Please ask me to propose the change again."
    : "รหัสยืนยันนั้นไม่ถูกต้องหรือหมดอายุ จึงไม่มีการเปลี่ยนแปลงใด ๆ กรุณาให้ผมเสนอรายการอีกครั้ง";
}

export function formatWriteCancelled(lang: "th" | "en"): string {
  return lang === "en" ? "Cancelled — nothing was changed." : "ยกเลิกแล้ว — ไม่มีการเปลี่ยนแปลงใด ๆ";
}

export function formatWriteRefusal(lang: "th" | "en", reason: WriteRefusalReason): string {
  if (lang === "en") {
    if (reason === "oversized") {
      return "That proposed change is too large to confirm safely, so nothing was changed. Please ask for a smaller change.";
    }
    if (reason === "rejected") {
      return "That proposed change was rejected, so nothing was changed.";
    }
    return "I can't prepare that change for confirmation here, so nothing was changed.";
  }
  if (reason === "oversized") {
    return "รายการที่เสนอนั้นใหญ่เกินกว่าจะยืนยันได้อย่างปลอดภัย จึงไม่มีการเปลี่ยนแปลงใด ๆ กรุณาขอรายการที่เล็กลง";
  }
  if (reason === "rejected") {
    return "รายการที่เสนอนั้นถูกปฏิเสธ จึงไม่มีการเปลี่ยนแปลงใด ๆ";
  }
  return "ผมไม่สามารถเตรียมรายการนั้นให้ยืนยันในที่นี้ได้ จึงไม่มีการเปลี่ยนแปลงใด ๆ";
}

/** Deterministic text shown when a confirmed legacy envelope is released to Lead. */
export function formatEnvelopeReleased(lang: "th" | "en", actionLabel: string): string {
  return lang === "en"
    ? `Confirmed — applying the "${actionLabel}" change now.`
    : `ยืนยันแล้ว — กำลังดำเนินการเปลี่ยนแปลง "${actionLabel}"`;
}
