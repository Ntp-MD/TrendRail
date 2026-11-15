import Link from "next/link";

import { getSummary } from "@/lib/data/live";

export const dynamic = "force-dynamic";

export default async function TermsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; days?: string }>;
}) {
  const { q = "", days: daysParam } = await searchParams;
  const needle = q.trim().toLowerCase();
  const days = Math.max(0, Number(daysParam) || 0);
  const data = await getSummary({ days });

  const byKeyword = new Map<string, number>();
  for (const item of data.items) {
    byKeyword.set(item.keyword, (byKeyword.get(item.keyword) ?? 0) + 1);
  }

  const terms = needle
    ? data.topTerms.filter(([word]) => word.toLowerCase().includes(needle))
    : data.topTerms;
  const keywords = [...byKeyword.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([keyword]) => !needle || keyword.toLowerCase().includes(needle));

  return (
    <section className="page active" id="page-terms">
      <h2 className="visually-hidden">คำยอดนิยม</h2>
      <form className="items-filters" action="/live/terms" method="get">
        <label>
          ค้นหา
          <input type="search" name="q" defaultValue={q} placeholder="กรองคำ/คีย์เวิร์ด…" />
        </label>
        <button className="btn btn-primary" type="submit">
          กรอง
        </button>
        <Link className="btn btn-ghost" href="/live/terms">
          รีเซ็ต
        </Link>
      </form>
      <div className="card">
        <div className="card-head">
          <h3>
            คำยอดนิยม · {data.items.length.toLocaleString("en-US")} รายการ
            {days ? ` · ช่วง ${days} วัน` : ""}
            {needle ? ` · ตรงกัน ${terms.length} คำ` : ""}
          </h3>
          <span className="chart-note">คำไทย/อังกฤษ ตัด stopwords แล้ว</span>
        </div>
        <div className="terms">
          {terms.length ? (
            terms.map(([word, count]) => (
              <span className="term" key={word}>
                {word}
                <b>{count}</b>
              </span>
            ))
          ) : (
            <div className="empty">ไม่พบคำที่ตรงกับ “{q}”</div>
          )}
        </div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head">
          <h3>คีย์เวิร์ด</h3>
          <span className="chart-note">{keywords.length} คีย์เวิร์ด</span>
        </div>
        <div className="terms">
          {keywords.length ? (
            keywords.map(([keyword, count]) => (
              <span className="term" key={keyword}>
                {keyword}
                <b>{count}</b>
              </span>
            ))
          ) : (
            <div className="empty">ไม่พบคีย์เวิร์ดที่ตรงกับ “{q}”</div>
          )}
        </div>
      </div>
    </section>
  );
}
