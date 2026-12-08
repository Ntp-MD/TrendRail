import type { WorkspaceUsage } from "@/lib/data/usage-format";
import { formatBytes, usageShare } from "@/lib/data/usage-format";
import type { Lang } from "@/lib/i18n";
import { tr } from "@/lib/i18n";

/**
 * Bar fill basis: owner cap when set, otherwise share of all app tables.
 * The usage read happens with the rest of the shell data so the topbar renders at its
 * final width on first paint; this component only formats the result.
 */
function barShare(usage: WorkspaceUsage): number {
  if (usage.maxBytes !== null) return usageShare(usage.bytes, usage.maxBytes);
  return usageShare(usage.bytes, usage.total);
}

/** "3.6 MB / 100 MB" with a cap, plain "40 MB" without one. */
function barLabel(usage: WorkspaceUsage): string {
  if (usage.maxBytes !== null)
    return `${formatBytes(usage.bytes)} / ${formatBytes(usage.maxBytes)}`;
  return formatBytes(usage.bytes);
}

/**
 * Topbar data-usage bar: this workspace's bytes vs the owner-set cap
 * (or vs all app tables when uncapped).
 * Null-safe: renders nothing when the workspace or RPC is unavailable,
 * so it never breaks navigation or page content.
 */
export function UsageBar({ usage, lang }: { usage: WorkspaceUsage | null; lang: Lang }) {
  if (!usage || usage.total <= 0) return null;
  const share = barShare(usage);
  return (
    <span className="usage-bar" title={tr(lang, "ข้อมูลที่ใช้ใน workspace นี้")}>
      <span className="usage-track" aria-hidden="true">
        <span className="usage-fill" style={{ transform: `scaleX(${(share / 100).toFixed(3)})` }} />
      </span>
      <span className="usage-label">{barLabel(usage)}</span>
    </span>
  );
}
