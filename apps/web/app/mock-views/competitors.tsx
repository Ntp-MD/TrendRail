import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_ALERTS, MOCK_COMP_SOV, MOCK_COMPETITORS } from "@/app/mock-home-data";
import { Bars } from "@/components/live/charts";

// Extracted from page.tsx unchanged.
export default function CompetitorsView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">SoV ITOPPLUS</div>
          <div className="big">38%</div>
          <div className="delta up">+5% à¸ˆà¸²à¸à¹€à¸”à¸·à¸­à¸™à¸à¹ˆà¸­à¸™</div>
        </div>
        <div className="card kpi">
          <div className="label">à¸•à¸´à¸”à¸•à¸²à¸¡à¸­à¸¢à¸¹à¹ˆ</div>
          <div className="big">{MOCK_COMPETITORS.length}</div>
          <div className="delta">
            <small>FB Â· TikTok Â· YouTube</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Alert à¹ƒà¸«à¸¡à¹ˆ</div>
          <div className="big">{MOCK_ALERTS.length}</div>
          <div className="delta">
            <small>à¸¡à¸µà¹à¸„à¸¡à¹€à¸›à¸/à¸£à¸²à¸„à¸²à¹ƒà¸«à¸¡à¹ˆ</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">à¹‚à¸­à¸à¸²à¸ªà¸§à¹ˆà¸²à¸‡</div>
          <div className="big">Local SEO</div>
          <div className="delta up">à¸„à¸¹à¹ˆà¹à¸‚à¹ˆà¸‡à¸¢à¸±à¸‡à¹„à¸¡à¹ˆà¸—à¸³</div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>Share of voice</h3>
          <span className="chart-note">Mock Â· 5 à¹à¸šà¸£à¸™à¸”à¹Œ</span>
        </div>
        <Bars share={MOCK_COMP_SOV} />
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>à¸ªà¸£à¸¸à¸›à¸„à¸¹à¹ˆà¹à¸‚à¹ˆà¸‡</h3>
          <span className="chart-note">Mock data</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Competitor summary</caption>
            <thead>
              <tr>
                <th scope="col">à¸„à¸¹à¹ˆà¹à¸‚à¹ˆà¸‡</th>
                <th scope="col">à¹à¸žà¸¥à¸•à¸Ÿà¸­à¸£à¹Œà¸¡</th>
                <th scope="col">Followers</th>
                <th scope="col">ER</th>
                <th scope="col">à¹‚à¸žà¸ªà¸•à¹Œ/à¸ªà¸±à¸›à¸”à¸²à¸«à¹Œ</th>
                <th scope="col">Reach/à¹‚à¸žà¸ªà¸•à¹Œ</th>
                <th scope="col">à¸ªà¸–à¸²à¸™à¸°</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_COMPETITORS.map((item) => (
                <tr key={item.name}>
                  <td>
                    <b>{item.name}</b>
                  </td>
                  <td>{item.platform}</td>
                  <td>{item.followers}</td>
                  <td>{item.er}</td>
                  <td>{item.posts}</td>
                  <td>{item.reach}</td>
                  <td>
                    <span className={`pill pill-${item.tone}`}>{item.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="comp-detail">
        <div className="card">
          <div className="card-head">
            <h3>à¸ˆà¸¸à¸”à¹à¸‚à¹‡à¸‡ / à¸ˆà¸¸à¸”à¸­à¹ˆà¸­à¸™</h3>
          </div>
          <div className="kv">
            <span>ITOPPLUS</span>
            <b>Local SEO + à¸›à¸´à¸”à¸à¸²à¸£à¸‚à¸²à¸¢à¹€à¸£à¹‡à¸§</b>
          </div>
          <div className="kv">
            <span>Agency A</span>
            <b>Ads + strategy à¹à¸•à¹ˆà¹à¸žà¸‡</b>
          </div>
          <div className="kv">
            <span>Agency B</span>
            <b>TikTok à¹à¸£à¸‡ à¹à¸•à¹ˆà¸œà¸¹à¸à¸à¸±à¸š influencer</b>
          </div>
          <div className="kv">
            <span>Agency C</span>
            <b>SEO à¸¥à¸¶à¸ à¹à¸•à¹ˆà¹„à¸¡à¹ˆà¸¡à¸µ TikTok</b>
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Alert à¸ªà¸±à¸›à¸”à¸²à¸«à¹Œà¸™à¸µà¹‰</h3>
            <span className="chart-note">Mock data</span>
          </div>
          {MOCK_ALERTS.map((alert) => (
            <div className="card alert" key={alert.title}>
              <b>{alert.title}</b>
              <div className="src-detail">{alert.detail}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
