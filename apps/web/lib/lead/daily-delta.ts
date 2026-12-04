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

/**
 * L2-lite story fingerprint: character-trigram overlap without embeddings.
 * Near-verbatim press reprints share most trigrams, so Jaccard >= 0.4 marks a
 * syndicated copy while genuinely new stories that reuse a price or term stay
 * NEW. Paraphrases and cross-language reprints still need embedding similarity
 * (spec L2) and stay NEW.
 */
function storyTrigrams(signal: PreviousObservation): Set<string> {
  const text = `${signal.title} ${signal.summary}`
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  const out = new Set<string>();
  for (let i = 0; i + 3 <= text.length; i++) out.add(text.slice(i, i + 3));
  return out;
}

function trigramOverlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const tri of a) if (b.has(tri)) shared++;
  return shared / (a.size + b.size - shared);
}

/** History is newest first so a price returning to an earlier value is still an update. */
export function classifyDailySignals(signals: CollectedPublicSignal[], history: SnapshotHistory[]) {
  const latest = new Map<string, string>();
  const seenContent = new Set<string>();
  const seenStories: Array<{ trigrams: Set<string>; category: string }> = [];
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
      seenStories.push({
        trigrams: storyTrigrams(row),
        category: typeof row.category === "string" ? row.category : "",
      });
    }
  }
  return signals.map((signal) => {
    const url = canonicalUrl(signal.url);
    const key = contentKey(signal);
    const previous = latest.get(url);
    let deltaTag: NonNullable<CollectedPublicSignal["deltaTag"]> = "NEW";
    if (previous !== undefined) deltaTag = previous === key ? "ALREADY_COVERED" : "UPDATED";
    else if (seenContent.has(key)) deltaTag = "ALREADY_COVERED";
    else {
      const trigrams = storyTrigrams(signal);
      const syndicated = seenStories.some(
        (story) =>
          story.category === signal.category && trigramOverlap(story.trigrams, trigrams) >= 0.4,
      );
      if (syndicated) deltaTag = "ALREADY_COVERED";
    }
    latest.set(url, key);
    seenContent.add(key);
    seenStories.push({ trigrams: storyTrigrams(signal), category: signal.category });
    return { ...signal, deltaTag };
  });
}
