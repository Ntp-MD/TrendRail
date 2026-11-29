import { marketEvidence } from "@/lib/analysis/market-brief";
import type { Item } from "@/lib/types";

export function MarketBrief({
  products,
  audience,
  items,
  th,
}: {
  products: string;
  audience: string;
  items: Item[];
  th: boolean;
}) {
  const evidence = marketEvidence(products, audience, items);
  return (
    <details className="card stack">
      <summary>{th ? "ดูรายงานตลาดจากข้อมูลที่เก็บไว้" : "View market brief from saved evidence"}</summary>
      {evidence.length ? (
        <ul className="stack">
          {evidence.map((row) => (
            <li key={JSON.stringify([row.url, row.title, row.body, row.published])}>
              <article className="stack">
                <h3>
                  <a href={row.url}>{row.title}</a>
                </h3>
                <p>{row.body.slice(0, 320)}</p>
                <small>
                  {row.matches.join(", ")} ·{" "}
                  {row.published || (th ? "ไม่ระบุวันที่" : "Publication date unknown")}
                </small>
              </article>
            </li>
          ))}
        </ul>
      ) : (
        <p>
          {th
            ? "ยังไม่มีหลักฐานในรายการที่แสดงซึ่งตรงกับสินค้าและกลุ่มลูกค้าของคุณ"
            : "No evidence in the displayed records matches your products or audience."}
        </p>
      )}
    </details>
  );
}
