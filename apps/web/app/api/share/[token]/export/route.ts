import { itemRowsCsv } from "@/lib/data/analysis-export";
import { queryItems } from "@/lib/data/items-query";
import type { Item } from "@/lib/types";
import { lookupWorkspaceShare } from "@/lib/workspaces/shares";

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
  for (let page = 1; ; page += 1) {
    const chunk = await queryItems({
      state: "active",
      keywords: share.keywords,
      workspaceId: share.workspaceId,
      sort: "score",
      dir: "desc",
      page,
      pageSize: 1000,
    });
    items.push(...chunk.items);
    if (!chunk.items.length || items.length >= chunk.total) break;
  }

  return new Response(itemRowsCsv(items), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="trendrail-client-share.csv"',
      "X-Robots-Tag": "noindex",
    },
  });
}
