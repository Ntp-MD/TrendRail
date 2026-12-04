import { canonicalUrl } from "@/lib/collect/dedup";
import { isSafeQuickLinkUrl } from "@/lib/lead/contracts";
import type { CollectedPublicSignal } from "@/lib/lead/monitor";

type PreviousObservation = Pick<CollectedPublicSignal, "title" | "summary" | "url">;
type SnapshotHistory = { meta?: unknown; news_highlights?: unknown };

export function readDailyObservations(meta: unknown): CollectedPublicSignal[] | undefined {
  const rows = (meta as { dailyObservations?: unknown } | null)?.dailyObservations;
  if (!Array.isArray(rows)) return undefined;
  return rows.filter(
    (row): row is CollectedPublicSignal =>
      row &&
      typeof row.title === "string" &&
      typeof row.summary === "string" &&
      isSafeQuickLinkUrl(row.url) &&
      typeof row.sourceLabel === "string" &&
      (row.category === "market" || row.category === "competitor"),
  );
}

function contentKey(signal: PreviousObservation): string {
  return JSON.stringify(
    [signal.title, signal.summary].map((text) =>
      text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim(),
    ),
  );
}

/** History is newest first so a price returning to an earlier value is still an update. */
export function classifyDailySignals(signals: CollectedPublicSignal[], history: SnapshotHistory[]) {
  const latest = new Map<string, string>();
  const seenContent = new Set<string>();
  for (const snapshot of history) {
    const rows = readDailyObservations(snapshot.meta) ?? snapshot.news_highlights;
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (
        !row ||
        typeof row.title !== "string" ||
        typeof row.summary !== "string" ||
        !isSafeQuickLinkUrl(row.url)
      )
        continue;
      const url = canonicalUrl(row.url);
      const key = contentKey(row);
      if (!latest.has(url)) latest.set(url, key);
      seenContent.add(key);
    }
  }
  return signals.map((signal) => {
    const url = canonicalUrl(signal.url);
    const key = contentKey(signal);
    const previous = latest.get(url);
    let deltaTag: NonNullable<CollectedPublicSignal["deltaTag"]> = "NEW";
    if (previous !== undefined) deltaTag = previous === key ? "ALREADY_COVERED" : "UPDATED";
    else if (seenContent.has(key)) deltaTag = "ALREADY_COVERED";
    latest.set(url, key);
    seenContent.add(key);
    return { ...signal, deltaTag };
  });
}
