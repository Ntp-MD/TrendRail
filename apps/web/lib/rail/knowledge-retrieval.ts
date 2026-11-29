import "server-only";

import { searchRailGlobalKnowledge, searchRailWorkspaceKnowledge } from "./knowledge-rpc";
import type { RailEvidence, RailRetrievalScope } from "./knowledge-types";
import { buildPublicSearchQuery, classifyRailIntent, searchPublicWeb } from "./retrieval";
import { recordRailUsage } from "./usage";

type RetrievalResult =
  | {
      ok: true;
      evidence: RailEvidence[];
      diagnostics: { lexical: number; web: number; omitted: number };
    }
  | { ok: false; code: "scope_denied" | "unavailable" };

type RetrievalDeps = {
  searchWorkspace: typeof searchRailWorkspaceKnowledge;
  searchGlobal: typeof searchRailGlobalKnowledge;
  searchWeb: typeof searchPublicWeb;
  recordUsage: typeof recordRailUsage;
  classifyIntent?: typeof classifyRailIntent;
  buildPublicQuery?: typeof buildPublicSearchQuery;
  now: () => Date;
};

const CACHE_TTL_MS = 5 * 60_000;
const CACHE_LIMIT = 100;

export function decomposeRailQuery(message: string): string[] {
  return message
    .split(/\s+(?:and|plus|also|และ|กับ)\s+/iu)
    .map((part) => part.replace(/^[\s,;:.!?]+|[\s,;:.!?]+$/g, "").trim())
    .filter(Boolean)
    .slice(0, 3);
}

function webEvidence(source: {
  title: string;
  url: string;
  domain?: string;
  excerpt?: string;
  published?: string;
  checkedAt: string;
}): RailEvidence {
  return {
    id: `B:${source.url}`,
    kind: "web",
    sourceId: source.url,
    title: source.title,
    url: source.url,
    content: source.excerpt ?? "",
    publishedAt: source.published,
    checkedAt: source.checkedAt,
    metadata: { domain: source.domain },
  };
}

function groupKey(item: RailEvidence): string {
  if (item.kind === "web") {
    try {
      return new URL(item.url ?? "").hostname;
    } catch {
      return "web";
    }
  }
  if (item.kind === "workspace") {
    const source = item.metadata?.source;
    return typeof source === "string" ? source : "workspace";
  }
  return item.kind;
}

export function createRailKnowledgeRetriever(deps: RetrievalDeps) {
  const cache = new Map<string, { expiresAt: number; result: RetrievalResult }>();

  return {
    async retrieve(input: {
      scope: RailRetrievalScope;
      message: string;
      lang: "th" | "en";
      signal?: AbortSignal;
      allowWeb?: boolean;
    }): Promise<RetrievalResult> {
      if (input.signal?.aborted) return { ok: false, code: "unavailable" };
      if (input.scope.mode === "member" && (!input.scope.workspaceId || !input.scope.accountId)) {
        return { ok: false, code: "scope_denied" };
      }
      const subqueries = decomposeRailQuery(input.message);
      if (!subqueries.length) {
        return { ok: true, evidence: [], diagnostics: { lexical: 0, web: 0, omitted: 0 } };
      }
      const cacheKey = JSON.stringify([
        "lexical-v1",
        input.scope,
        input.message,
        input.lang,
        input.allowWeb !== false,
      ]);
      const cached = cache.get(cacheKey);
      if (cached && cached.expiresAt > deps.now().getTime()) {
        return cached.result;
      }

      const started = deps.now().getTime();
      const intent = (deps.classifyIntent ?? classifyRailIntent)(input.message);
      const publicQuery = intent.privateQuestion
        ? null
        : (deps.buildPublicQuery ?? buildPublicSearchQuery)(input.message);
      const workspaceQueries =
        input.scope.mode === "member" && input.scope.workspaceId ? subqueries : [];
      const [globalResults, workspaceResults, webResult] = await Promise.all([
        Promise.all(
          subqueries.map((query) => deps.searchGlobal({ query, limit: 12, signal: input.signal })),
        ),
        Promise.all(
          workspaceQueries.map((query) =>
            deps.searchWorkspace({
              workspaceId: input.scope.workspaceId as string,
              query,
              limit: 12,
              signal: input.signal,
            }),
          ),
        ),
        intent.wantsWeb && input.allowWeb !== false && publicQuery
          ? deps.searchWeb(publicQuery, { signal: input.signal })
          : Promise.resolve(null),
      ]);

      if (workspaceResults.some((result) => !result.ok && result.code === "unauthorized")) {
        return { ok: false, code: "scope_denied" };
      }
      if (workspaceResults.some((result) => !result.ok && result.code === "unavailable")) {
        return { ok: false, code: "unavailable" };
      }

      const ranked = new Map<string, { evidence: RailEvidence; score: number }>();
      const addLane = (items: RailEvidence[]) => {
        items.forEach((item, index) => {
          const current = ranked.get(item.id);
          if (current) {
            current.score += 1 / (60 + index);
          } else {
            ranked.set(item.id, { evidence: item, score: 1 / (60 + index) });
          }
        });
      };
      for (const result of globalResults) {
        if (result.ok) addLane(result.evidence);
      }
      for (const result of workspaceResults) {
        if (result.ok) addLane(result.evidence);
      }
      const webSources = webResult?.status === "ok" ? webResult.sources : [];
      addLane(webSources.map(webEvidence));

      const now = deps.now().getTime();
      const candidates = [...ranked.values()]
        .map(({ evidence, score }) => {
          const published = Date.parse(evidence.publishedAt ?? evidence.checkedAt);
          const stalePenalty =
            Number.isFinite(published) && now - published > 180 * 86_400_000 ? 0.01 : 0;
          const authorityBonus =
            evidence.kind === "workspace" || evidence.kind === "product" ? 0.02 : 0;
          return { evidence, score: score + authorityBonus - stalePenalty };
        })
        .sort((a, b) => b.score - a.score);

      const perGroup = new Map<string, number>();
      const evidence: RailEvidence[] = [];
      for (const candidate of candidates) {
        const group = groupKey(candidate.evidence);
        const count = perGroup.get(group) ?? 0;
        if (count >= 2) continue;
        perGroup.set(group, count + 1);
        evidence.push(candidate.evidence);
        if (evidence.length >= 12) break;
      }

      const result: RetrievalResult = {
        ok: true,
        evidence,
        diagnostics: {
          lexical:
            globalResults.reduce((sum, lane) => sum + (lane.ok ? lane.evidence.length : 0), 0) +
            workspaceResults.reduce((sum, lane) => sum + (lane.ok ? lane.evidence.length : 0), 0),
          web: webSources.length,
          omitted: 0,
        },
      };
      cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, result });
      if (cache.size > CACHE_LIMIT) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      await Promise.allSettled([
        deps.recordUsage({
          workspaceId: input.scope.workspaceId ?? undefined,
          accountId: input.scope.accountId ?? undefined,
          operation: "retrieval",
          units: evidence.length,
          latencyMs: Math.max(0, now - started),
          cacheHit: Boolean(cached),
        }),
        ...(webSources.length
          ? [
              deps.recordUsage({
                workspaceId: input.scope.workspaceId ?? undefined,
                accountId: input.scope.accountId ?? undefined,
                operation: "web",
                units: webSources.length,
                latencyMs: Math.max(0, now - started),
              }),
            ]
          : []),
      ]);
      return result;
    },
  };
}

export async function retrieveRailKnowledge(input: {
  scope: RailRetrievalScope;
  message: string;
  lang: "th" | "en";
  signal?: AbortSignal;
  allowWeb?: boolean;
}): Promise<RetrievalResult> {
  return createRailKnowledgeRetriever({
    searchWorkspace: searchRailWorkspaceKnowledge,
    searchGlobal: searchRailGlobalKnowledge,
    searchWeb: searchPublicWeb,
    recordUsage: recordRailUsage,
    classifyIntent: classifyRailIntent,
    buildPublicQuery: buildPublicSearchQuery,
    now: () => new Date(),
  }).retrieve(input);
}
