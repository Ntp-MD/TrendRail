import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_IDEAS } from "@/app/mock-home-data";
import { MOCK_PROFILES } from "@/lib/mock/fixtures";

// Extracted from page.tsx unchanged.
export default function IdeasView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">Ideas à¸—à¸±à¹‰à¸‡à¸«à¸¡à¸”</div>
          <div className="big">{MOCK_IDEAS.length}</div>
          <div className="delta up">à¸žà¸£à¹‰à¸­à¸¡à¸œà¸¥à¸´à¸•</div>
        </div>
        <div className="card kpi">
          <div className="label">Approved</div>
          <div className="big">
            {MOCK_IDEAS.filter((idea) => idea.status === "Approved").length}
          </div>
          <div className="delta">
            <small>à¸£à¸­à¹€à¸‚à¹‰à¸² calendar</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Draft</div>
          <div className="big">{MOCK_IDEAS.filter((idea) => idea.status === "Draft").length}</div>
          <div className="delta">
            <small>à¸£à¸­à¸£à¸µà¸§à¸´à¸§</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Scheduled</div>
          <div className="big">
            {MOCK_IDEAS.filter((idea) => idea.status === "Scheduled").length}
          </div>
          <div className="delta">
            <small>à¸•à¸±à¹‰à¸‡à¹€à¸§à¸¥à¸²à¹à¸¥à¹‰à¸§</small>
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>Content ideas</h3>
          <span className="chart-note">Mock pipeline</span>
        </div>
        <div
          className="tbl-tabs"
          role="tablist"
          aria-label="Ideas by profile"
          style={{ marginBottom: 10 }}
        >
          {MOCK_PROFILES.map((profile, index) => (
            <a
              key={profile.name}
              className={index === 0 ? "active" : ""}
              href="?view=ideas"
              role="tab"
              aria-selected={index === 0}
            >
              {profile.name}
            </a>
          ))}
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Content ideas</caption>
            <thead>
              <tr>
                <th scope="col">Idea</th>
                <th scope="col">Keyword</th>
                <th scope="col">Format</th>
                <th scope="col">Owner</th>
                <th scope="col">Status</th>
                <th scope="col">Due</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_IDEAS.map((idea) => (
                <tr key={idea.title}>
                  <td>
                    <b>{idea.title}</b>
                  </td>
                  <td>{idea.keyword}</td>
                  <td>{idea.format}</td>
                  <td>{idea.owner}</td>
                  <td>
                    <span className={`pill pill-${idea.tone}`}>{idea.status}</span>
                  </td>
                  <td>{idea.due}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
