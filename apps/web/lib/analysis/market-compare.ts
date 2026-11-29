import type { MarketFinding } from "./market-run";
import { normalizeEvidenceUrl } from "./market-run";

export type MarketChangeKind = "new" | "updated" | "unchanged";

export type MarketChange = {
  kind: MarketChangeKind;
  findingId: string;
  previousFindingId?: string;
};

export type MarketComparison = {
  baseline: boolean;
  changes: MarketChange[];
};

function matchKey(finding: MarketFinding): string {
  return normalizeEvidenceUrl(finding.url) ?? finding.url;
}

/** Compare the current findings with the previous comparable run (null starts a baseline). */
export function compareMarketRuns(
  previous: MarketFinding[] | null,
  current: MarketFinding[],
): MarketComparison {
  if (!previous) {
    return {
      baseline: true,
      changes: current.map((finding) => ({ kind: "new", findingId: finding.id })),
    };
  }
  const previousByUrl = new Map<string, MarketFinding>();
  for (const finding of previous) previousByUrl.set(matchKey(finding), finding);
  return {
    baseline: false,
    changes: current.map((finding) => {
      const before = previousByUrl.get(matchKey(finding));
      if (!before) return { kind: "new", findingId: finding.id };
      if (before.title !== finding.title || before.body !== finding.body) {
        return { kind: "updated", findingId: finding.id, previousFindingId: before.id };
      }
      return { kind: "unchanged", findingId: finding.id, previousFindingId: before.id };
    }),
  };
}
