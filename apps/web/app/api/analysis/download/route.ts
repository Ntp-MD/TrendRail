import { buildExport } from "@/lib/analysis/document";
import { getAnalysis } from "@/lib/data/analysis-store";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download one saved revision as a portable, versioned JSON file. */
export async function GET(request: Request) {
  try {
    await requireWorkspacePermission("exports.run");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) return new Response("Missing analysis id", { status: 400 });
  const requested = Number(url.searchParams.get("revision") ?? 0);
  const stored = await getAnalysis(id, requested > 0 ? requested : undefined);
  if (!stored) return new Response("Not found", { status: 404 });

  const file = buildExport(stored.document, {
    exportedAt: new Date().toISOString(),
    analysisId: stored.id,
    revision: stored.revision,
  });
  return new Response(JSON.stringify(file), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="trendrail-analysis-${stored.id}-r${stored.revision}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
