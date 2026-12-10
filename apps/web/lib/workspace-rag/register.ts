/**
 * Unified Thai politeness register (Phase 2.4).
 *
 * Raily replies must never mix the masculine particle `ครับ` (khrap) with the
 * feminine particles `ค่ะ`/`คะ` (ka) in one reply. `normalizeThaiRegister`
 * rewrites every politeness particle in a reply to the single requested
 * register, so the output provably contains zero mixed markers. Pure module:
 * safe for server, client, and offline tests.
 */

export type ThaiRegister = "ka" | "khrap";

export const THAI_REGISTERS: readonly ThaiRegister[] = ["ka", "khrap"];

/** Marker families checked by tests and detectors: khrap = ครับ, ka = ค่ะ/คะ. */
export const KHARP_MARKERS: readonly string[] = ["ครับ"];
export const KHRAP_MARKERS: readonly string[] = KHARP_MARKERS;
export const KA_MARKERS: readonly string[] = ["ค่ะ", "คะ"];

export function isThaiRegister(value: unknown): value is ThaiRegister {
  return value === "ka" || value === "khrap";
}

/** Resolve an unknown register preference; anything unrecognized defaults to `khrap`. */
export function resolveThaiRegister(value: unknown): ThaiRegister {
  return value === "ka" ? "ka" : "khrap";
}

/**
 * Detect the politeness register(s) present in a text.
 * Returns `"mixed"` when both families appear — the state normalization removes.
 */
export function detectThaiRegister(text: string): ThaiRegister | "mixed" | null {
  const source = String(text ?? "");
  const hasKhrap = KHARP_MARKERS.some((marker) => source.includes(marker));
  const hasKa = KA_MARKERS.some((marker) => source.includes(marker));
  if (hasKhrap && hasKa) return "mixed";
  if (hasKhrap) return "khrap";
  if (hasKa) return "ka";
  return null;
}

/** True when a text contains both `ครับ` and (`ค่ะ` or `คะ`) — a mixed-register reply. */
export function hasMixedThaiRegister(text: string): boolean {
  return detectThaiRegister(text) === "mixed";
}

/**
 * Rewrite every Thai politeness particle in `text` to the requested register.
 *
 * - `"khrap"`: `ค่ะ`/`คะ` (and `ค่ะผม`/`ครับผม` compounds) become `ครับ`/`ครับผม`.
 * - `"ka"`: `ครับ` becomes `ค่ะ`; the question particle `คะ` is already
 *   ka-family and is preserved for grammatical questions, and `ครับผม`/`ค่ะผม`
 *   compounds collapse to plain `ค่ะ` (no gendered self-reference stays behind).
 *
 * The result contains markers of at most one family.
 */
export function normalizeThaiRegister(text: string, register: ThaiRegister = "khrap"): string {
  const target = resolveThaiRegister(register);
  let output = String(text ?? "");
  if (target === "khrap") {
    output = output.replace(/ค่ะผม/g, "ครับผม").replace(/ค่ะ/g, "ครับ").replace(/คะ/g, "ครับ");
  } else {
    output = output.replace(/ครับผม/g, "ค่ะ").replace(/ค่ะผม/g, "ค่ะ").replace(/ครับ/g, "ค่ะ");
  }
  return output;
}

/**
 * Convenience builder for short templated one-line replies in a single
 * register: appends the register's statement particle when the text has no
 * politeness marker yet, then normalizes any mixed markers already present.
 */
export function withThaiRegister(text: string, register: ThaiRegister = "khrap"): string {
  const target = resolveThaiRegister(register);
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return trimmed;
  const normalized = normalizeThaiRegister(trimmed, target);
  if (detectThaiRegister(normalized) !== null) return normalized;
  const particle = target === "khrap" ? "ครับ" : "ค่ะ";
  return `${normalized}${particle}`;
}

export { buildPersonaDraftFromPrompt } from "./handoff";
