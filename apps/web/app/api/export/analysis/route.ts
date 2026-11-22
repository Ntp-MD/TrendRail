import {
  ANALYSIS_FORMAT,
  ANALYSIS_MAX_ROWS,
  type AnalysisPage,
  type AnalysisScope,
  analysisCsv,
  analysisFilename,
  analysisGuide,
  analysisGuideFilename,
  collectAnalysisRows,
} from "@/lib/data/analysis-export";
import { queryItems, type SortKey } from "@/lib/data/items-query";
import { logEvent } from "@/lib/log-event";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

const SORTS: SortKey[] = ["score", "published", "created_at", "source", "title"];

function scopeFrom(sp: URLSearchParams): AnalysisScope {
  const sortParam = sp.get("sort") as SortKey | null;
  const keywords = (sp.get("keywords") ?? "")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
  return {
    q: sp.get("q") ?? "",
    keyword: sp.get("keyword") ?? "",
    keywords,
    source: sp.get("source") ?? "",
    from: sp.get("from") ?? "",
    savedSince: sp.get("savedSince") ?? "",
    to: sp.get("to") ?? "",
    // Match the All Items default: published descending. `score` stays selectable.
    sort: sortParam && SORTS.includes(sortParam) ? sortParam : "published",
    dir: sp.get("dir") === "asc" ? "asc" : "desc",
  };
}

async function pageOf(scope: AnalysisScope, page: number, pageSize: number): Promise<AnalysisPage> {
  return queryItems({ state: "active", ...scope, page, pageSize });
}

type Counts = { rows: number; matching: number; truncated: boolean };

function responseHeaders(
  name: string,
  type: string,
  at: string,
  counts: Counts,
): Record<string, string> {
  return {
    "Content-Type": type,
    "Content-Disposition": `attachment; filename="${name}"`,
    "X-TrendRail-Export-Format": ANALYSIS_FORMAT,
    "X-TrendRail-Export-At": at,
    "X-TrendRail-Export-Rows": String(counts.rows),
    "X-TrendRail-Export-Total": String(counts.matching),
    "X-TrendRail-Export-Truncated": counts.truncated ? "1" : "0",
  };
}

export async function GET(request: Request) {
  try {
    await requireWorkspacePermission("exports.run");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const sp = new URL(request.url).searchParams;
  const scope = scopeFrom(sp);
  const exportedAt = new Date().toISOString();
  logEvent("export_analysis", {
    format: sp.get("format") === "guide" ? "guide" : "csv",
    hasKeyword: Boolean(scope.keyword),
    source: scope.source,
  });

  if (sp.get("format") === "guide") {
    // The guide reports the current filter count only; the CSV states its own row count.
    const { total } = await pageOf(scope, 1, 1);
    const guide = {
      scope,
      generatedAt: exportedAt,
      matching: total,
      truncated: total > ANALYSIS_MAX_ROWS,
    };
    return new Response(analysisGuide(guide), {
      headers: responseHeaders(
        analysisGuideFilename(guide),
        "text/markdown; charset=utf-8",
        exportedAt,
        { rows: 0, matching: total, truncated: guide.truncated },
      ),
    });
  }

  const { items, total, truncated } = await collectAnalysisRows((page, pageSize) =>
    pageOf(scope, page, pageSize),
  );
  const counts = { rows: items.length, matching: total, truncated };
  return new Response(analysisCsv(items, { scope, exportedAt, ...counts }), {
    headers: responseHeaders(
      analysisFilename({ scope, exportedAt, ...counts }),
      "text/csv; charset=utf-8",
      exportedAt,
      counts,
    ),
  });
}
