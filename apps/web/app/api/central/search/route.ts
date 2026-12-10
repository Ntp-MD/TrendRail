import { searchCentralKnowledge } from "@/lib/central-rag/search";

export const runtime = "nodejs";

const CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=300";
const MAX_QUERY_CHARS = 300;
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 50;

function parseLimit(raw: string | null): number {
  if (raw === null || raw.trim() === "") return DEFAULT_LIMIT;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, parsed));
}

function parseIncludeEmerging(raw: string | null): boolean {
  if (raw === null) return false;
  const value = raw.trim().toLowerCase();
  return value === "1" || value === "true";
}

/**
 * Phase 1.3 hybrid central search: `GET /api/central/search?q=...&limit=8&includeEmerging=1`.
 * The query must be 1..300 characters after trimming. Successful responses are
 * briefly cacheable at the edge (60s fresh, 300s stale-while-revalidate).
 */
export async function GET(request: Request): Promise<Response> {
  const startedAt = Date.now();
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return Response.json(
      { ok: false, error: "invalid_query" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const query = (url.searchParams.get("q") ?? "").trim();
  if (query.length < 1 || query.length > MAX_QUERY_CHARS) {
    return Response.json(
      { ok: false, error: "invalid_query" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limit = parseLimit(url.searchParams.get("limit"));
  const includeEmerging = parseIncludeEmerging(url.searchParams.get("includeEmerging"));

  try {
    const found = await searchCentralKnowledge(query, { limit, includeEmerging });
    const results = (
      Array.isArray(found) ? found : ((found as { results?: unknown[] } | null)?.results ?? [])
    ) as unknown[];
    return Response.json(
      {
        ok: true,
        query,
        latencyMs: Math.max(0, Date.now() - startedAt),
        count: results.length,
        results,
      },
      { headers: { "Cache-Control": CACHE_CONTROL } },
    );
  } catch {
    return Response.json(
      { ok: false, error: "central_search_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
