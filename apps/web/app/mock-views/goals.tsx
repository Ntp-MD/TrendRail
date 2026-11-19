import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_GOALS_DETAIL } from "@/app/mock-home-data";

// Extracted from page.tsx unchanged.
export default function GoalsView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">à¹€à¸›à¹‰à¸²à¸«à¸¡à¸²à¸¢à¸—à¸±à¹‰à¸‡à¸«à¸¡à¸”</div>
          <div className="big">{MOCK_GOALS_DETAIL.length}</div>
          <div className="delta">
            <small>5 à¸•à¸±à¸§à¸Šà¸µà¹‰à¸§à¸±à¸”</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">On track</div>
          <div className="big">
            {MOCK_GOALS_DETAIL.filter((goal) => goal.status === "On track").length}
          </div>
          <div className="delta up">à¸•à¸²à¸¡à¹à¸œà¸™</div>
        </div>
        <div className="card kpi">
          <div className="label">At risk</div>
          <div className="big">
            {MOCK_GOALS_DETAIL.filter((goal) => goal.status === "At risk").length}
          </div>
          <div className="delta">
            <small>Leads à¸•à¹ˆà¸³à¸à¸§à¹ˆà¸²à¹€à¸›à¹‰à¸²</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Exceeded</div>
          <div className="big">
            {MOCK_GOALS_DETAIL.filter((goal) => goal.status === "Exceeded").length}
          </div>
          <div className="delta up">ROAS + Retention</div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>à¹€à¸›à¹‰à¸²à¸«à¸¡à¸²à¸¢à¸¥à¸¹à¸à¸„à¹‰à¸² vs à¸œà¸¥à¸ˆà¸£à¸´à¸‡</h3>
          <span className="chart-note">Mock data</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Goal tracker</caption>
            <thead>
              <tr>
                <th scope="col">Goal</th>
                <th scope="col">Owner</th>
                <th scope="col">Target</th>
                <th scope="col">Actual</th>
                <th scope="col">Progress</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_GOALS_DETAIL.map((goal) => (
                <tr key={goal.name}>
                  <td>
                    <b>{goal.name}</b>
                  </td>
                  <td>{goal.owner}</td>
                  <td>{goal.target}</td>
                  <td>{goal.actual}</td>
                  <td>
                    <span className="term-bar" style={{ display: "block", width: 140 }}>
                      <i style={{ width: `${Math.min(goal.pct, 100)}%` }} />
                    </span>
                  </td>
                  <td>
                    <span className={`pill pill-${goal.tone}`}>{goal.status}</span>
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
