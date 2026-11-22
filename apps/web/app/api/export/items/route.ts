import { csvCell } from "@/lib/data/analysis-export";
import { queryItems, type SortKey } from "@/lib/data/items-query";
import { logEvent } from "@/lib/log-event";
import type { Item } from "@/lib/types";
import { requireWorkspacePermission } from "@/lib/workspaces/scoped";

const SORTS: SortKey[] = ["score", "published", "created_at", "source", "title"];

export async function GET(request: Request) {
  try {
    await requireWorkspacePermission("exports.run");
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const sp = new URL(request.url).searchParams;
  const q = sp.get("q") ?? "";
  const keyword = sp.get("keyword") ?? "";
  const keywords = (sp.get("keywords") ?? "")
    .split(",")
    .map((word) => word.trim())
    .filter(Boolean);
  const source = sp.get("source") ?? "";
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  const sortParam = sp.get("sort") as SortKey | null;
  // Match the All Items default: published descending. `score` stays selectable.
  const sort = sortParam && SORTS.includes(sortParam) ? sortParam : "published";
  const dir = sp.get("dir") === "asc" ? "asc" : "desc";

  const items: Item[] = [];
  for (let page = 1; ; page += 1) {
    const chunk = await queryItems({
      state: "active",
      q,
      keyword,
      keywords,
      source,
      from,
      savedSince: sp.get("savedSince") ?? "",
      to,
      sort,
      dir,
      page,
      pageSize: 1000,
    });
    items.push(...chunk.items);
    if (!chunk.items.length || items.length >= chunk.total) break;
  }

  logEvent("export_items", { rows: items.length, hasKeyword: Boolean(keyword), source, from, to });
  const header = [
    "keyword",
    "source",
    "title",
    "author",
    "url",
    "score",
    "metric",
    "published",
    "created_at",
  ];
  const rows = items.map((item) =>
    [
      item.keyword,
      item.source,
      item.title,
      item.author,
      item.url,
      item.score,
      item.metric,
      item.published,
      item.created_at,
    ]
      .map(csvCell)
      .join(","),
  );
  const csv = `\uFEFF${[header.join(","), ...rows].join("\r\n")}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="items.csv"',
    },
  });
}
