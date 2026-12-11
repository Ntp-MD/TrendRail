import Link from "next/link";
import { T } from "@/components/i18n/language-provider";
import { ContextBar } from "@/components/live/context-bar";
import { getSummary } from "@/lib/data/live";
import { researchItemsHref } from "@/lib/data/research-links";
import { resolveScope, type Scope } from "@/lib/data/scope";
import { termTrendsFromCounts } from "@/lib/data/top-terms";
import { tr, trTemplate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";

const STATUS_LABEL: Record<string, string> = { new: "ใหม่", rising: "กำลังมา" };

type SummaryData = Awaited<ReturnType<typeof getSummary>>;

export type TopTermsData = {
  lang: "th" | "en";
  scope: Scope;
  data: SummaryData;
  previous: SummaryData | null;
  term: string;
};

/**
 * Load the Top Terms data for one scope. Shared by `/live/terms`
 * (compatibility route) and the unified market hub (`/live/items?view=terms`)
 * so both routes read identical counts.
 */
export async function loadTopTermsData(input: {
  q?: string;
  keyword?: string;
  profile?: string;
  days?: string;
  term?: string;
}): Promise<TopTermsData> {
  const lang = await getLang();
  const scope = await resolveScope({
    keyword: input.keyword ?? input.q,
    profile: input.profile,
    days: input.days,
  });
  const term = (input.term ?? "").trim();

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

  return { lang, scope, data, previous, term };
}

/**
 * Top Terms panel shared by `/live/terms` and `/live/items?view=terms`.
 * Scope (`keyword`/`q`, `profile`, `days`) and the `term` filter ride the
 * URL in both places; clicking a term routes to `/live/items?q=<word>`.
 */
export function TopTermsPanel({
  lang,
  scope,
  data,
  previous,
  term,
  action = "/live/terms",
  hidden,
}: TopTermsData & {
  action?: string;
  hidden?: Record<string, string>;
}) {
  const needle = term.toLowerCase();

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

  const maxCount = Math.max(1, terms[0]?.count ?? 1);
  const delta = new Intl.NumberFormat(lang, { signDisplay: "exceptZero" });

  function termRank(row: (typeof terms)[number], index: number) {
    const count = row.count.toLocaleString(lang);
    const unit = lang === "th" ? "ครั้ง" : "mentions";
    const destination = trTemplate(lang, "ดูรายการที่มีคำว่า {word}", { word: row.word });
    const statusLabel =
      comparable && STATUS_LABEL[row.status] ? tr(lang, STATUS_LABEL[row.status]) : null;
    const showComparison = index === 0 && comparable && row.previous > 0;
    const comparison = showComparison
      ? `${lang === "th" ? "ช่วงก่อน" : "Previous period"} ${row.previous.toLocaleString(lang)}, ${delta.format(row.count - row.previous)}`
      : null;
    const label = [`${destination}. ${count} ${unit}`, comparison, statusLabel]
      .filter(Boolean)
      .join(". ");
    return (
      <Link
        prefetch={false}
        href={researchItemsHref(scope.params, { q: row.word })}
        aria-label={label}
        className="term-rank"
        key={row.word}
        title={
          comparable
            ? `${lang === "th" ? "ช่วงก่อน" : "Previous period"} ${row.previous.toLocaleString(lang)}`
            : undefined
        }
      >
        <span className="term-rank-num" aria-hidden="true">
          {index + 1}
        </span>
        <span className="stack stack-xs">
          {index === 0 && (
            <small className="term-leader-label">
              {needle
                ? lang === "th"
                  ? "คำที่ตรงตัวกรองมากที่สุด"
                  : "Most frequent match"
                : lang === "th"
                  ? "คำที่พบมากที่สุด"
                  : "Most frequent term"}
            </small>
          )}
          <span className="term-rank-word">{row.word}</span>
          {showComparison && (
            <small className="term-previous">
              <span>
                {lang === "th" ? "ช่วงก่อน" : "Previous period"} {row.previous.toLocaleString(lang)}
              </span>
              <b>{delta.format(row.count - row.previous)}</b>
            </small>
          )}
          <span className="term-rank-bar" aria-hidden="true">
            <span style={{ width: `${Math.round((row.count / maxCount) * 100)}%` }} />
          </span>
        </span>
        {statusLabel ? <span className={`trend-badge ${row.status}`}>{statusLabel}</span> : null}
        <b className="term-rank-count">
          {count}
          {index === 0 && <small>{unit}</small>}
        </b>
      </Link>
    );
  }

  const ranked = needle ? terms : terms.slice(0, 12);
  const rest = needle ? [] : terms.slice(12);

  return (
    <>
      <h2 className="visually-hidden">
        <T th="คำยอดนิยม" />
      </h2>
      <div className="term-controls">
        <ContextBar
          action={action}
          hidden={hidden}
          scope={scope}
          keywordOptions={keywordOptions}
          total={data.total}
          termFilter={{
            label: tr(lang, "ค้นหาในคำ"),
            value: term,
            placeholder: tr(lang, "กรองคำ/คีย์เวิร์ด…"),
          }}
        />
      </div>
      <div className="term-ledger">
        <section className="term-ranking" aria-labelledby="term-ranking-title">
          <div className="card-head">
            <h3 id="term-ranking-title">{tr(lang, "อันดับคำที่ถูกกล่าวถึง")}</h3>
            <p className="term-reading-scope chart-note">
              <span>{trTemplate(lang, "{count} คำ", { count: String(terms.length) })}</span>
              {scope.days ? (
                <span>
                  {tr(lang, "ช่วง")} {scope.days} {tr(lang, "วัน")}
                </span>
              ) : null}
            </p>
          </div>
          <p className="chart-note">
            {comparable
              ? tr(lang, "เทียบกับช่วงก่อนหน้าที่ความยาวเท่ากัน")
              : scope.days
                ? tr(lang, "ยังไม่มีข้อมูลช่วงก่อนหน้าให้เทียบ")
                : tr(lang, "เลือกช่วง 7 หรือ 30 วันเพื่อดูคำใหม่/กำลังมา")}
          </p>
          {terms.length ? (
            <>
              <div className="term-rank-grid">{ranked.map(termRank)}</div>
              {rest.length ? (
                <details className="compact-disclosure term-all">
                  <summary>
                    {trTemplate(lang, "คำทั้งหมด {count} คำ", {
                      count: terms.length.toLocaleString("en-US"),
                    })}
                  </summary>
                  <div className="term-rank-rest">
                    {rest.map((row, index) => termRank(row, ranked.length + index))}
                  </div>
                </details>
              ) : null}
            </>
          ) : (
            <div className="empty">
              {needle
                ? `${tr(lang, "ไม่พบคำที่ตรงกับ")} “${term}”`
                : tr(lang, "ยังไม่มีคำที่พบบ่อยในขอบเขตนี้")}
            </div>
          )}
        </section>
        <section className="term-keywords" aria-labelledby="tracked-keywords-title">
          <div className="card-head">
            <h3 id="tracked-keywords-title">
              <T th="คีย์เวิร์ด" />
            </h3>
            <span className="chart-note">
              {keywords.length} <T th="คีย์เวิร์ด" />
            </span>
          </div>
          {keywords.length ? (
            <ul className="term-keyword-list">
              {keywords.map(([keyword, count]) => (
                <li key={keyword}>
                  <Link
                    prefetch={false}
                    className="term"
                    href={researchItemsHref(scope.params, { keyword })}
                  >
                    {keyword}
                    <b>{count.toLocaleString(lang)}</b>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">
              {needle
                ? `${tr(lang, "ไม่พบคีย์เวิร์ดที่ตรงกับ")} “${term}”`
                : lang === "th"
                  ? "ไม่มีคีย์เวิร์ดในช่วงนี้"
                  : "No keywords in this range."}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
