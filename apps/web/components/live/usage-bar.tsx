import { getWorkspaceUsage } from "@/lib/data/usage";
import { formatBytes, usageShare } from "@/lib/data/usage-format";
import { tr } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

/** Bar fill basis: owner cap when set, otherwise share of all app tables. */
function barShare(usage: { bytes: number; total: number; maxBytes: number | null }): number {
  if (usage.maxBytes !== null) return usageShare(usage.bytes, usage.maxBytes);
  return usageShare(usage.bytes, usage.total);
}

/** "3.6 MB / 100 MB" with a cap, plain "40 MB" without one. */
function barLabel(usage: { bytes: number; maxBytes: number | null }): string {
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
export async function UsageBar() {
  const usage = await getWorkspaceUsage().catch(() => null);
  if (!usage || usage.total <= 0) return null;
  const lang = await getLang();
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
