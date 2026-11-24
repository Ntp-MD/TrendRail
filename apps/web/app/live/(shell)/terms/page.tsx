import Form from "next/form";
import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ContextBar } from "@/components/live/context-bar";
import { getSummary } from "@/lib/data/live";
import { researchItemsHref } from "@/lib/data/research-links";
import { resolveScope } from "@/lib/data/scope";
import { termTrendsFromCounts } from "@/lib/data/top-terms";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = { new: "ใหม่", rising: "กำลังมา" };

export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    keyword?: string;
    profile?: string;
    days?: string;
    term?: string;
  }>;
}) {
  const sp = await searchParams;
  const lang = await getLang();
  const scope = await resolveScope({
    keyword: sp.keyword ?? sp.q,
    profile: sp.profile,
    days: sp.days,
  });
  const term = (sp.term ?? "").trim();
  const needle = term.toLowerCase();

  // P1c: getSummary returns top-500 term counts (one tokenization pass per window); compare
  // those instead of re-counting title/body in termTrends. Sorting/order are unchanged.
  const [data, previous] = await Promise.all([
    getSummary({
      q: scope.keyword,
      days: scope.days,
      keywords: scope.keywords,
      topTermsLimit: 500,
    }),
    scope.days > 0
      ? getSummary({
          q: scope.keyword,
          days: scope.days,
          keywords: scope.keywords,
          offsetDays: scope.days,
          topTermsLimit: 500,
        })
      : Promise.resolve(null),
  ]);

  const comparable = Boolean(previous && previous.total > 0);
  const trends = termTrendsFromCounts(data.topTerms, previous?.topTerms ?? [], 200);
  const terms = needle ? trends.filter((row) => row.word.toLowerCase().includes(needle)) : trends;

  const byKeyword = new Map<string, number>();
  for (const item of data.items) {
    byKeyword.set(item.keyword, (byKeyword.get(item.keyword) ?? 0) + 1);
  }
  const keywords = [...byKeyword.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([keyword]) => !needle || keyword.toLowerCase().includes(needle));

  const keywordOptions = [
    ...new Set([
      ...scope.profiles.flatMap((row) => row.keywords ?? []),
      ...data.items.map((item) => item.keyword),
    ]),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  const scopeHidden: Record<string, string> = {};
  if (scope.keyword) scopeHidden.keyword = scope.keyword;
  if (scope.days) scopeHidden.days = String(scope.days);
  if (scope.profile) scopeHidden.profile = String(scope.profile.id ?? scope.profile.name);

  const scopeQuery = new URLSearchParams(scopeHidden).toString();

  return (
    <section className="page active" id="page-terms">
      <h2 className="visually-hidden">
        <T th="คำยอดนิยม" />
      </h2>
      <ContextBar
        action="/live/terms"
        scope={scope}
        keywordOptions={keywordOptions}
        total={data.total}
        hidden={term ? { term } : {}}
      />
      {/* next/form: term filter submits as a client navigation after hydration; native GET
          without JS. Query names, hidden scope and clear behavior are unchanged. */}
      <Form className="items-filters" action="/live/terms">
        {Object.entries(scopeHidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label>
          <T th="ค้นหาในคำ" />
          <input
            type="search"
            name="term"
            defaultValue={term}
            placeholder={tr(lang, "กรองคำ/คีย์เวิร์ด…")}
          />
        </label>
        <button className="btn btn-primary" type="submit">
          <T th="กรอง" />
        </button>
        <Link className="btn btn-ghost" href={`/live/terms${scopeQuery ? `?${scopeQuery}` : ""}`}>
          <T th="ล้าง" />
        </Link>
      </Form>
      <div className="card">
        <div className="card-head">
          <h3>
            <T th="คำยอดนิยม" /> ·{" "}
            {trTemplate(lang, "{count} รายการ", {
              count: data.items.length.toLocaleString("en-US"),
            })}
            {scope.days ? ` · ${tr(lang, "ช่วง")} ${scope.days} ${tr(lang, "วัน")}` : ""}
            {needle ? ` · ${tr(lang, "ตรงกัน")} ${terms.length} ${tr(lang, "คำ")}` : ""}
          </h3>
          <span className="chart-note">
            {comparable
              ? tr(lang, "เทียบกับช่วงก่อนหน้าที่ความยาวเท่ากัน")
              : scope.days
                ? tr(lang, "ยังไม่มีข้อมูลช่วงก่อนหน้าให้เทียบ")
                : tr(lang, "เลือกช่วง 7 หรือ 30 วันเพื่อดูคำใหม่/กำลังมา")}
          </span>
        </div>
        <div className="terms">
          {terms.length ? (
            terms.map((row) => (
              <Link
                prefetch={false}
                href={researchItemsHref(scope.params, { q: row.word })}
                aria-label={trTemplate(lang, "ดูรายการที่มีคำว่า {word}", { word: row.word })}
                className="term"
                key={row.word}
                title={trTemplate(lang, "{count} ครั้ง · ก่อนหน้า {previous}", {
                  count: String(row.count),
                  previous: String(row.previous),
                })}
              >
                {row.word}
                <b>{row.count}</b>
                {comparable && STATUS_LABEL[row.status] ? (
                  <span className={`trend-badge ${row.status}`}>
                    {tr(lang, STATUS_LABEL[row.status])}
                  </span>
                ) : null}
              </Link>
            ))
          ) : (
            <div className="empty">
              {tr(lang, "ไม่พบคำที่ตรงกับ")} “{term}”
            </div>
          )}
        </div>
        <section className="card-section" aria-labelledby="tracked-keywords-title">
          <div className="card-head">
            <h3 id="tracked-keywords-title">
              <T th="คีย์เวิร์ด" />
            </h3>
            <span className="chart-note">
              {keywords.length} <T th="คีย์เวิร์ด" />
            </span>
          </div>
          <div className="terms">
            {keywords.length ? (
              keywords.map(([keyword, count]) => (
                <Link
                  prefetch={false}
                  className="term"
                  key={keyword}
                  href={researchItemsHref(scope.params, { keyword })}
                >
                  {keyword}
                  <b>{count}</b>
                </Link>
              ))
            ) : (
              <div className="empty">
                {tr(lang, "ไม่พบคีย์เวิร์ดที่ตรงกับ")} “{term}”
              </div>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
