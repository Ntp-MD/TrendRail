import { queryItems } from "@/lib/data/items-query";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

export const maxDuration = 60;

const PAGE_SIZE = 1000;
const FALLBACK_ANALYSIS_MAX_ROWS = 10_000;

/** Load the shared cap without eagerly pulling the CSV helpers into the backup route. */
async function analysisMaxRows(): Promise<number> {
  try {
    const { ANALYSIS_MAX_ROWS } = await import("@/lib/data/analysis-export");
    return ANALYSIS_MAX_ROWS;
  } catch {
    return FALLBACK_ANALYSIS_MAX_ROWS;
  }
}

export async function GET() {
  try {
    await requireWorkspacePermission("exports.run");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }

  const maxRows = await analysisMaxRows();
  const items: Awaited<ReturnType<typeof queryItems>>["items"] = [];
  for (let page = 1; items.length < maxRows; page += 1) {
    const chunk = await queryItems({
      page,
      pageSize: PAGE_SIZE,
      includeBody: true,
    });
    if (!chunk.items.length) break;
    items.push(...chunk.items);
    const total = chunk.total as number | undefined;
    if (total !== undefined ? items.length >= total : chunk.items.length < PAGE_SIZE) break;
  }
  const exported = items.slice(0, maxRows);
  const payload = {
    format: "social-tracker.items",
    version: 1,
    app_version: "0.3",
    exported_at: new Date().toISOString(),
    count: exported.length,
    items: exported,
  };
  return new Response(JSON.stringify(payload, null, 1), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="social-tracker-export.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
