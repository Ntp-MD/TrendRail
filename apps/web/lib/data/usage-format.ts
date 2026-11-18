/** Pure helpers + fixture for the topbar data-usage bar (no imports: unit-tested via node). */

export type WorkspaceUsage = {
  /** This workspace's estimated share of the app tables, in bytes. */
  bytes: number;
  /** Total size of the app tables, in bytes (the bar denominator). */
  total: number;
  /** Owner-set cap, null = unlimited. */
  maxBytes: number | null;
};

/** Fixed usage shown in mockup instead of calling the RPC. */
export const MOCK_USAGE: Omit<WorkspaceUsage, "maxBytes"> = {
  bytes: 41_800_000,
  total: 384_000_000,
};

const UNITS = ["B", "KB", "MB", "GB", "TB"];

/** Human size: 41_800_000 -> "39.9 MB". Never throws, never empty. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 100 ? String(Math.round(value)) : value.toFixed(value >= 10 ? 0 : 1);
  return `${rounded} ${UNITS[unit]}`;
}

/** Bar fill percent, clamped to 0-100; 0 when the total is unknown. */
export function usageShare(used: number, total: number): number {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, Math.max(0, (used / total) * 100));
}
