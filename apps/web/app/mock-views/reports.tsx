import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_REPORT, MOCK_REPORTS_HISTORY } from "@/app/mock-home-data";

// Extracted from page.tsx unchanged.
export default function ReportsView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="report-grid">
        <div className="card">
          <div className="card-head">
            <h3>ITOPPLUS overview (30 à¸§à¸±à¸™)</h3>
            <span className="chart-note">Mock report</span>
          </div>
          <div className="metric-grid">
            {MOCK_REPORT.map((row) => (
              <div className="m" key={row.label}>
                <b>{row.value}</b>
                <span>
                  {row.label} Â· {row.note}
                </span>
              </div>
            ))}
          </div>
          <button className="btn btn-primary" type="button" style={{ marginTop: 14 }}>
            Export PDF (demo)
          </button>
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Client progress</h3>
            <span className="chart-note">% à¸‚à¸­à¸‡à¹€à¸›à¹‰à¸²à¸«à¸¡à¸²à¸¢</span>
          </div>
          {MOCK_REPORT.map((row) => (
            <div className="progress-row" key={row.label}>
              <span className="lbl">{row.label}</span>
              <span className="bar">
                <i style={{ width: `${row.pct}%` }} />
              </span>
              <span className="pct">{row.pct}%</span>
            </div>
          ))}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>Report history</h3>
          <span className="chart-note">Mock archive</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Report history</caption>
            <thead>
              <tr>
                <th scope="col">Report</th>
                <th scope="col">Period</th>
                <th scope="col">Owner</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_REPORTS_HISTORY.map((report) => (
                <tr key={report.name}>
                  <td>
                    <b>{report.name}</b>
                  </td>
                  <td>{report.period}</td>
                  <td>{report.owner}</td>
                  <td>
                    <span className={`pill pill-${report.tone}`}>{report.status}</span>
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
