/**
 * Business Profile (task-6) local adapters: validation + quota parsing.
 *
 * Pure module — no server-only, Supabase, or network imports — so the Node
 * fixture tests can load it directly. The server actions in `./actions.ts`
 * reuse these helpers; `lib/ai/store.ts` (task-5 owned) stays untouched.
 */

import type { BusinessProfile } from "@/lib/ai/provider";

/** Tone options mirror the 4 content styles; empty input defaults to casual. */
export const BUSINESS_TONES = ["formal", "casual", "sales", "storytelling"] as const;

export type BusinessTone = (typeof BUSINESS_TONES)[number];

export const DEFAULT_BUSINESS_TONE: BusinessTone = "casual";

/** Length caps: name ~200 chars, longer free-text fields ~500 chars. */
export const BUSINESS_NAME_LIMIT = 200;
export const BUSINESS_FIELD_LIMIT = 500;
export const BUSINESS_MARKET_LIMIT = 200;

const MB = 1024 * 1024;

/** Minimum owner-set quota: 1 MB. Empty input means unlimited (null). */
export const MIN_QUOTA_MB = 1;

export type BusinessProfileInput = {
  business_name?: unknown;
  products?: unknown;
  audience?: unknown;
  goals?: unknown;
  market?: unknown;
  competitors?: unknown;
  tone?: unknown;
  excluded_topics?: unknown;
};

export type BusinessProfileValidation =
  | { ok: true; profile: BusinessProfile }
  | { ok: false; error: string };

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function isBusinessTone(value: unknown): value is BusinessTone {
  return typeof value === "string" && (BUSINESS_TONES as readonly string[]).includes(value);
}

/**
 * Validate raw Settings input into a storable BusinessProfile.
 * Never throws: failures return a clear Thai message for the toast.
 */
export function validateBusinessProfile(input: BusinessProfileInput): BusinessProfileValidation {
  const business_name = text(input.business_name);
  const products = text(input.products);
  const audience = text(input.audience);
  const goals = text(input.goals);
  const market = text(input.market);
  const competitors = text(input.competitors);
  const toneRaw = text(input.tone);
  const excludedTopicsRaw = text(input.excluded_topics);
  const excludedTopics = excludedTopicsRaw
    .split(/[,\n]/)
    .map((term) => term.trim().slice(0, 60))
    .filter(Boolean)
    .filter((term, index, all) => all.indexOf(term) === index)
    .slice(0, 20);

  if (business_name.length > BUSINESS_NAME_LIMIT) {
    return { ok: false, error: `ชื่อธุรกิจยาวเกินไป (ไม่เกิน ${BUSINESS_NAME_LIMIT} ตัวอักษร)` };
  }
  if (market.length > BUSINESS_MARKET_LIMIT) {
    return {
      ok: false,
      error: `ตลาด/พื้นที่ให้บริการยาวเกินไป (ไม่เกิน ${BUSINESS_MARKET_LIMIT} ตัวอักษร)`,
    };
  }
  const longFields: Array<[string, string]> = [
    ["สินค้า/บริการ", products],
    ["กลุ่มเป้าหมาย", audience],
    ["เป้าหมาย", goals],
    ["คู่แข่ง", competitors],
  ];
  for (const [label, value] of longFields) {
    if (value.length > BUSINESS_FIELD_LIMIT) {
      return { ok: false, error: `${label}ยาวเกินไป (ไม่เกิน ${BUSINESS_FIELD_LIMIT} ตัวอักษร)` };
    }
  }
  if (!products && !audience && !goals) {
    return {
      ok: false,
      error: "กรอกสินค้า/บริการ กลุ่มเป้าหมาย หรือเป้าหมายอย่างน้อยหนึ่งข้อ",
    };
  }
  if (toneRaw && !isBusinessTone(toneRaw)) {
    return { ok: false, error: "โทนเสียงไม่ถูกต้อง — เลือกจาก 4 แบบที่กำหนด" };
  }
  if (excludedTopicsRaw.length > BUSINESS_FIELD_LIMIT) {
    return { ok: false, error: `หัวข้อที่ยกเว้นยาวเกินไป (ไม่เกิน ${BUSINESS_FIELD_LIMIT} ตัวอักษร)` };
  }
  return {
    ok: true,
    profile: {
      business_name,
      products,
      audience,
      goals,
      ...(market ? { market } : {}),
      competitors: competitors || null,
      tone: toneRaw || DEFAULT_BUSINESS_TONE,
      ...(excludedTopics.length ? { excluded_topics: excludedTopics } : {}),
    },
  };
}

export type QuotaParse = { ok: true; maxBytes: number | null } | { ok: false; error: string };

/**
 * Parse the owner MB input: empty = unlimited (null), otherwise ≥1 MB.
 * Never throws: failures return a clear Thai message for the toast.
 */
export function parseQuotaMB(raw: unknown): QuotaParse {
  const value = typeof raw === "string" ? raw.trim() : raw == null ? "" : String(raw).trim();
  if (!value) return { ok: true, maxBytes: null };
  const mb = Number(value);
  if (!Number.isFinite(mb) || mb < MIN_QUOTA_MB) {
    return { ok: false, error: "โควตาต้องเป็นตัวเลขไม่ต่ำกว่า 1 MB (เว้นว่าง = ไม่จำกัด)" };
  }
  return { ok: true, maxBytes: Math.round(mb * MB) };
}

/** Bytes → display MB ("" when unlimited). */
export function quotaBytesToMB(maxBytes: number | null | undefined): string {
  if (typeof maxBytes !== "number" || !Number.isFinite(maxBytes) || maxBytes <= 0) return "";
  return String(Math.round((maxBytes / MB) * 100) / 100);
}
