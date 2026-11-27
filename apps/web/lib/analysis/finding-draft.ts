import type { AnalysisDocument } from "./document";
import { sourceLabel } from "@/lib/data/sources";

function formatShortDate(publishedAt?: string | null, observedAt?: string | null): string {
  if (publishedAt?.trim()) return `published ${publishedAt.trim().slice(0, 10)}`;
  if (observedAt?.trim()) return `observed ${observedAt.trim().slice(0, 10)}`;
  return "date unknown";
}

export function findingDraft(document: AnalysisDocument, findingId: string): string | null {
  const finding = document.findings.find((entry) => entry.id === findingId);
  if (!finding?.text.trim()) return null;
  const cited = document.snapshots.filter((snapshot) => finding.snapshotIds.includes(snapshot.id));
  if (!cited.length) return null;
  const lines = [
    finding.text.trim(),
    "",
    "Supporting passages:",
    ...cited.map(
      (s) =>
        `- ${sourceLabel(s.channel)} (${formatShortDate(s.publishedAt, s.observedAt)}): ${s.excerpt} (${s.url})`,
    ),
  ];
  const gaps = (document.gaps ?? []).map((g) => g.trim()).filter(Boolean);
  if (gaps.length) {
    lines.push("", "Still unknown:", ...gaps.map((g) => `- ${g}`));
  }
  return lines.join("\n");
}

export function findingIdeasHref(analysis: string, revision: number, finding: string) {
  return `/live/ideas?${new URLSearchParams({ analysis, revision: String(revision), finding })}#content-draft`;
}
