import type { WorkspaceUsage } from "@/lib/data/usage-format";
import { formatBytes, usageShare } from "@/lib/data/usage-format";
import type { Lang } from "@/lib/i18n";

/** Only a finite, non-negative byte count is displayable. A verified zero is valid. */
function validBytes(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** The owner cap is the only valid progress denominator; null or invalid means unlimited. */
function validQuota(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Topbar data-usage bar: the workspace's prorated database estimate.
 * The estimate never scales against the shared app-table total; only a valid owner-set
 * cap gets a progress bar. Invalid or unavailable numbers render nothing.
 */
export function UsageBar({ usage, lang }: { usage: WorkspaceUsage | null; lang: Lang }) {
  if (!usage || !validBytes(usage.bytes)) return null;
  const bytes = usage.bytes;
  const maxBytes = usage.maxBytes;
  const quota = validQuota(maxBytes) ? maxBytes : null;
  const share = quota === null ? 0 : usageShare(bytes, quota);
  const estimated = formatBytes(bytes);
  const cap = quota === null ? null : formatBytes(quota);
  const copy =
    lang === "th"
      ? {
          title:
            cap === null
              ? "พื้นที่ฐานข้อมูลโดยประมาณของ workspace นี้"
              : "พื้นที่ฐานข้อมูลโดยประมาณของ workspace นี้ เทียบกับโควตาที่เจ้าของกำหนด",
          label: cap === null ? `ใช้ประมาณ ${estimated}` : `ใช้ประมาณ ${estimated} จากโควตา ${cap}`,
        }
      : {
          title:
            cap === null
              ? "Estimated database footprint for this workspace"
              : "Estimated database footprint for this workspace against the owner-set quota",
          label:
            cap === null
              ? `Estimated ${estimated} used`
              : `Estimated ${estimated} used of ${cap} quota`,
        };

  return (
    <span className="usage-bar" title={copy.title}>
      {quota === null ? null : (
        <span className="usage-track" aria-hidden="true">
          <span
            className="usage-fill"
            style={{ transform: `scaleX(${(share / 100).toFixed(3)})` }}
          />
        </span>
      )}
      <span className="usage-label">{copy.label}</span>
    </span>
  );
}
