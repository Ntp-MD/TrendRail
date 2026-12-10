/**
 * Deterministic, offline claim-evidence decision for one already-grouped claim.
 * Pure classifier over structured records: no scraping, LLM calls, semantic
 * matching, or authority assignment. There is deliberately no confirmed tier.
 */

export type MarketClaimEvidenceStance = "support" | "contradict";

export type MarketClaimEvidence = {
  id: string;
  publisherKey: string;
  authoritative?: boolean;
  stance: MarketClaimEvidenceStance;
  syndicationKey?: string | null;
  contentFingerprint?: string | null;
};

export type MarketClaimEvidenceTier =
  | "no_evidence"
  | "emerging"
  | "unconfirmed"
  | "corroborated"
  | "high_consensus";

export type MarketClaimEvidenceDecision = {
  tier: MarketClaimEvidenceTier;
  evidenceIds: string[];
  contradictoryEvidenceIds: string[];
  conflictingDuplicateIds: string[];
  independentSupportingGroups: number;
  hasIndependentAuthority: boolean;
  hasContradiction: boolean;
  hasConflictingDuplicate: boolean;
};

type NormalizedEvidence = {
  id: string;
  publisherKey: string;
  authoritative: boolean;
  stance: MarketClaimEvidenceStance;
  syndicationKey?: string;
  contentFingerprint?: string;
};

function cleanKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

/**
 * Accept only the canonical fields above. Records without a known ID, publisher,
 * or exact support/contradict stance are ignored; non-boolean authority counts
 * as false and non-string optional keys count as absent.
 */
function normalizeEvidence(value: unknown): NormalizedEvidence | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const id = cleanKey(record.id);
  const publisherKey = cleanKey(record.publisherKey);
  const stance =
    record.stance === "support" || record.stance === "contradict" ? record.stance : undefined;
  if (!id || !publisherKey || !stance) return undefined;
  const syndicationKey = cleanKey(record.syndicationKey);
  const contentFingerprint = cleanKey(record.contentFingerprint);
  return {
    id,
    publisherKey,
    authoritative: record.authoritative === true,
    stance,
    ...(syndicationKey ? { syndicationKey } : {}),
    ...(contentFingerprint ? { contentFingerprint } : {}),
  };
}

function sameRecord(a: NormalizedEvidence, b: NormalizedEvidence): boolean {
  return (
    a.publisherKey === b.publisherKey &&
    a.stance === b.stance &&
    a.authoritative === b.authoritative &&
    a.syndicationKey === b.syndicationKey &&
    a.contentFingerprint === b.contentFingerprint
  );
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Supporting records sharing a publisher, syndication key, or fingerprint are
 * one group, transitively. A group has independent authority only when it has a
 * single publisher and an authoritative record; authority inside a
 * multi-publisher copied cluster does not count. Exact duplicate IDs collapse;
 * an ID whose versions disagree on any known field is excluded from support and
 * blocks promotion, as does any credible contradiction. Tiers: no support ->
 * no_evidence; one group -> emerging; blocked or no independent authority ->
 * unconfirmed; two groups with independent authority -> corroborated; three or
 * more -> high_consensus.
 */
export function classifyClaimEvidence(
  entries: readonly MarketClaimEvidence[],
): MarketClaimEvidenceDecision {
  const usable = (Array.isArray(entries) ? entries : [])
    .map(normalizeEvidence)
    .filter((entry): entry is NormalizedEvidence => entry !== undefined);

  const byId = new Map<string, NormalizedEvidence[]>();
  for (const entry of usable) {
    const group = byId.get(entry.id);
    if (group) group.push(entry);
    else byId.set(entry.id, [entry]);
  }
  const supporting: NormalizedEvidence[] = [];
  const contradictoryIds = new Set<string>();
  const conflictingDuplicateIds = new Set<string>();
  for (const [id, group] of byId) {
    const first = group[0] as NormalizedEvidence;
    if (group.every((entry) => sameRecord(entry, first))) {
      if (first.stance === "support") supporting.push(first);
      else contradictoryIds.add(id);
    } else {
      conflictingDuplicateIds.add(id);
      if (group.some((entry) => entry.stance === "contradict")) contradictoryIds.add(id);
    }
  }

  // Union-find over supporting records, linked by publisher / syndication /
  // fingerprint (namespaced so values from different kinds cannot collide).
  const parent = supporting.map((_, index) => index);
  const find = (index: number): number => {
    let root = index;
    while ((parent[root] as number) !== root) root = parent[root] as number;
    let current = index;
    while ((parent[current] as number) !== root) {
      const next = parent[current] as number;
      parent[current] = root;
      current = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };
  const firstSeenByLink = new Map<string, number>();
  supporting.forEach((entry, index) => {
    const links = [`publisher:${entry.publisherKey}`];
    if (entry.syndicationKey) links.push(`syndication:${entry.syndicationKey}`);
    if (entry.contentFingerprint) links.push(`fingerprint:${entry.contentFingerprint}`);
    for (const link of links) {
      const seen = firstSeenByLink.get(link);
      if (seen === undefined) firstSeenByLink.set(link, index);
      else union(index, seen);
    }
  });

  const groupsByRoot = new Map<number, NormalizedEvidence[]>();
  supporting.forEach((entry, index) => {
    const root = find(index);
    const group = groupsByRoot.get(root);
    if (group) group.push(entry);
    else groupsByRoot.set(root, [entry]);
  });
  const independentSupportingGroups = groupsByRoot.size;

  let hasIndependentAuthority = false;
  for (const group of groupsByRoot.values()) {
    const publishers = new Set(group.map((entry) => entry.publisherKey));
    if (publishers.size === 1 && group.some((entry) => entry.authoritative)) {
      hasIndependentAuthority = true;
      break;
    }
  }

  const hasContradiction = contradictoryIds.size > 0;
  const hasConflictingDuplicate = conflictingDuplicateIds.size > 0;
  const blocked = hasContradiction || hasConflictingDuplicate;

  let tier: MarketClaimEvidenceTier;
  if (independentSupportingGroups === 0) tier = "no_evidence";
  else if (blocked) tier = "unconfirmed";
  else if (independentSupportingGroups === 1) tier = "emerging";
  else if (!hasIndependentAuthority) tier = "unconfirmed";
  else if (independentSupportingGroups >= 3) tier = "high_consensus";
  else tier = "corroborated";

  return {
    tier,
    evidenceIds: supporting.map((entry) => entry.id).sort(compareIds),
    contradictoryEvidenceIds: [...contradictoryIds].sort(compareIds),
    conflictingDuplicateIds: [...conflictingDuplicateIds].sort(compareIds),
    independentSupportingGroups,
    hasIndependentAuthority,
    hasContradiction,
    hasConflictingDuplicate,
  };
}
