import type { MarketPlan } from "./market-plan";
import type { MarketFinding, MarketRun } from "./market-run";
import { normalizeEvidenceUrl } from "./market-run";

/** News, social and directory hosts that never represent a candidate business on their own. */
export const CANDIDATE_SKIP_HOSTS = new Set([
  "google.com",
  "news.google.com",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "tiktok.com",
  "wikipedia.org",
  "reddit.com",
  "medium.com",
  "yelp.com",
  "tripadvisor.com",
  "pinterest.com",
  "threads.net",
  "line.me",
]);

export type MarketCandidate = {
  key: string;
  name: string;
  url: string;
  reason: string;
  findingId: string;
};

function hostnameOf(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return url.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return null;
  }
}

function skippedHost(hostname: string): boolean {
  for (const skipped of CANDIDATE_SKIP_HOSTS) {
    if (hostname === skipped || hostname.endsWith(`.${skipped}`)) return true;
  }
  return false;
}

/**
 * Suggest businesses from public web discovery results. Google News-only runs and
 * directory/news hosts never produce a candidate; the owner confirms the rest.
 */
export function discoverMarketCandidates(input: {
  plan: MarketPlan;
  run: MarketRun;
  knownUrls?: string[];
}): MarketCandidate[] {
  const discoveryQuestions = new Set(
    input.plan.questions
      .filter((question) => question.kind === "discovery")
      .map((question) => question.id),
  );
  if (!discoveryQuestions.size) return [];

  const knownHosts = new Set(
    (input.knownUrls ?? [])
      .map((url) => hostnameOf(url))
      .filter((host): host is string => Boolean(host)),
  );
  const byHost = new Map<string, MarketFinding>();
  for (const finding of input.run.findings) {
    if (!discoveryQuestions.has(finding.questionId) || finding.source !== "web") continue;
    const url = normalizeEvidenceUrl(finding.url);
    if (!url) continue;
    const host = hostnameOf(url);
    if (!host || host.length > 200 || skippedHost(host) || knownHosts.has(host)) continue;
    const existing = byHost.get(host);
    if (!existing || finding.matches.length > existing.matches.length) {
      byHost.set(host, finding);
    }
  }

  return [...byHost.entries()].slice(0, 6).map(([host, finding]) => {
    const author = finding.author?.trim() ?? "";
    const name = author && author.length <= 120 && author.toLowerCase() !== host ? author : host;
    return {
      key: host,
      name,
      url: normalizeEvidenceUrl(finding.url) ?? finding.url,
      reason: finding.matches.join(", "),
      findingId: finding.id,
    };
  });
}
