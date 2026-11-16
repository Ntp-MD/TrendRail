import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ContextBar } from "@/components/live/context-bar";
import { SavedViews } from "@/components/live/saved-views";
import { getSummary, sourceLabel } from "@/lib/data/live";
import { resolveScope } from "@/lib/data/scope";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { getWorkspaceContext } from "@/lib/workspaces/context";

export const dynamic = "force-dynamic";

const FORMATS = ["คลิปสั้น", "โพสต์ SEO", "FAQ 3 ข้อ"];

/** Ideas come from collected items, not invented prompts: top rows per keyword + a format. */
export default async function IdeasPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; keyword?: string; profile?: string; days?: string }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const scope = await resolveScope({
    keyword: sp.keyword ?? sp.q,
    profile: sp.profile,
    days: sp.days,
  });
  const workspaceContext = await getWorkspaceContext();
  const data = await getSummary({
    q: scope.keyword,
    days: scope.days,
    keywords: scope.keywords,
  });

  const byKeyword = new Map<string, typeof data.items>();
  for (const item of [...data.items].sort(
    (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0),
  )) {
    const list = byKeyword.get(item.keyword) ?? [];
    if (list.length < 3 && item.title) list.push(item);
    byKeyword.set(item.keyword, list);
  }
  const groups = [...byKeyword.entries()].slice(0, 5);

  const keywordOptions = [
    ...new Set([
      ...scope.profiles.flatMap((row) => row.keywords ?? []),
      ...data.items.map((item) => item.keyword),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  return (
    <section className="page active" id="page-ideas">
      <h2 className="visually-hidden">
        <T th="ไอเดียคอนเทนต์" />
      </h2>
      <ContextBar
        action="/live/ideas"
        scope={scope}
        keywordOptions={keywordOptions}
        total={data.total}
      />
      <SavedViews
        action="/live/ideas"
        workspaceId={workspaceContext.workspace?.workspaceId ?? ""}
      />
      {groups.length ? (
        groups.map(([keyword, items]) => (
          <div className="card" key={keyword} style={{ marginBottom: 12 }}>
            <div className="card-head">
              <h3>{keyword}</h3>
              <span className="chart-note">
                {scope.days ? `${tr(lang, "ช่วง")} ${scope.days} ${tr(lang, "วัน")} · ` : ""}
                {trTemplate(lang, "{count} รายการ · เลือกใช้ {top} อันดับแรก", {
                  count: String(data.items.filter((item) => item.keyword === keyword).length),
                  top: String(items.length),
                })}
              </span>
            </div>
            <ul className="latest-list">
              {[
                ...new Map(
                  items.map((item) => [item.id ?? item.url ?? item.title, item] as const),
                ).values(),
              ].map((item, index) => (
                <li key={`${item.id ?? item.url ?? item.title}`}>
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.title}
                  </a>
                  <span>
                    <b className="idea-format">{tr(lang, FORMATS[index % FORMATS.length])}</b>
                    {" · "}
                    {sourceLabel(item.source)}
                    {Number(item.score)
                      ? ` · ${Number(item.score).toLocaleString("en-US")} reach`
                      : ""}
                  </span>
                </li>
              ))}
            </ul>
            <div className="card-head" style={{ marginTop: 10, marginBottom: 0 }}>
              <Link
                className="btn btn-ghost"
                href={`/live/items?keyword=${encodeURIComponent(keyword)}`}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                {tr(lang, "เปิดในรายการทั้งหมด →")}
              </Link>
            </div>
          </div>
        ))
      ) : (
        <div className="card">
          <div className="empty">
            <T th="ยังไม่มีไอเดียในขอบเขตนี้ — เก็บข้อมูลหรือเปลี่ยนช่วงเวลา" />
          </div>
        </div>
      )}
    </section>
  );
}
