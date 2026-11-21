import { type AnalysisDocument, csvProjection, validateDocument } from "@/lib/analysis/document";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Export the selected comparison table; notes not marked for sharing stay private. */
export async function POST(request: Request) {
  try {
    await requireWorkspacePermission("exports.run");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const errors = validateDocument(body);
  if (errors.length) return new Response(errors.join("; "), { status: 400 });

  const csv = csvProjection(body as AnalysisDocument);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="trendrail-analysis-table.csv"',
      "Cache-Control": "no-store",
    },
  });
}
