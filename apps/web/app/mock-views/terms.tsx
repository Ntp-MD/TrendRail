import type { MockViewData } from "@/app/mock-home-data";

// Extracted from page.tsx unchanged.
export default function TermsView({
  items,
  terms,
  termTotal,
}: Pick<MockViewData, "items" | "terms" | "termTotal">) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">Unique terms</div>
          <div className="big">{terms.length}</div>
          <div className="delta">
            <small>จาก {items.length} sample items</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Top term</div>
          <div className="big">{terms[0]?.[0] ?? "—"}</div>
          <div className="delta up">{terms[0]?.[1] ?? 0} mentions</div>
        </div>
        <div className="card kpi">
          <div className="label">Mentions</div>
          <div className="big">{termTotal}</div>
          <div className="delta">
            <small>รวมทุก term</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Avg / item</div>
          <div className="big">{(termTotal / Math.max(items.length, 1)).toFixed(1)}</div>
          <div className="delta">
            <small>term ต่อ item</small>
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>Top terms · {items.length} sample items</h3>
          <span className="chart-note">Mock analysis</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Top terms</caption>
            <thead>
              <tr>
                <th scope="col">Term</th>
                <th scope="col">Mentions</th>
                <th scope="col">Share</th>
                <th scope="col">Trend</th>
              </tr>
            </thead>
            <tbody>
              {terms.map(([word, count], index) => (
                <tr key={word}>
                  <td>
                    <b>{word}</b>
                  </td>
                  <td>{count}</td>
                  <td>
                    <span className="term-bar" style={{ display: "block", width: 160 }}>
                      <i
                        style={{
                          width: `${Math.max(8, Math.round((count / Math.max(terms[0][1], 1)) * 100))}%`,
                        }}
                      />
                    </span>
                  </td>
                  <td>
                    <span className={`pill pill-${index < 3 ? "green" : "blue"}`}>
                      {index < 3 ? "Rising" : "Steady"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
