import { ANALYSIS_MAX_ROWS, itemRowsCsv } from "@/lib/data/analysis-export";
import { queryItems } from "@/lib/data/items-query";
import type { Item } from "@/lib/types";
import { lookupWorkspaceShare } from "@/lib/workspaces/shares";

export const maxDuration = 60;

const PAGE_SIZE = 1000;

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const share = await lookupWorkspaceShare(token);
  if (share?.state !== "valid") {
    return new Response("Not found", { status: 404 });
  }
  if (!share.allowDownloads) {
    return new Response("Downloads are disabled for this link", { status: 403 });
  }

  const items: Item[] = [];
  for (let page = 1; items.length < ANALYSIS_MAX_ROWS; page += 1) {
    const chunk = await queryItems({
      state: "active",
      keywords: share.keywords,
      workspaceId: share.workspaceId,
      sort: "score",
      dir: "desc",
      page,
      pageSize: PAGE_SIZE,
    });
    if (!chunk.items.length) break;
    items.push(...chunk.items);
    const total = chunk.total as number | undefined;
    if (total !== undefined ? items.length >= total : chunk.items.length < PAGE_SIZE) break;
  }
  const exported = items.slice(0, ANALYSIS_MAX_ROWS);

  return new Response(itemRowsCsv(exported), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="trendrail-client-share.csv"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
