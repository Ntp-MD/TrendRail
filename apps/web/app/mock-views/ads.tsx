import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_ADS } from "@/app/mock-home-data";
import { MockTable as Table } from "@/app/mock-home-table";

// Extracted from page.tsx unchanged.
export default function AdsView({ items }: Pick<MockViewData, "items">) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">ใช้จ่ายเดือนนี้</div>
          <div className="big">45,000</div>
          <div className="delta up">+15% จากเดือนก่อน</div>
        </div>
        <div className="card kpi">
          <div className="label">CPL เฉลี่ย</div>
          <div className="big">210</div>
          <div className="delta up">-12% ดีขึ้น</div>
        </div>
        <div className="card kpi">
          <div className="label">ROAS</div>
          <div className="big">3.4</div>
          <div className="delta up">ยังมีกำไร</div>
        </div>
        <div className="card kpi">
          <div className="label">Clicks</div>
          <div className="big">3,214</div>
          <div className="delta">
            <small>CTR 2.8% · 21 clicks/วัน</small>
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>แคมเปญตามช่องทาง</h3>
          <span className="chart-note">Mock data</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Ad campaigns</caption>
            <thead>
              <tr>
                <th scope="col">แคมเปญ</th>
                <th scope="col">ช่องทาง</th>
                <th scope="col">งบ</th>
                <th scope="col">Reach</th>
                <th scope="col">Clicks</th>
                <th scope="col">CPL</th>
                <th scope="col">ROAS</th>
                <th scope="col">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_ADS.map((ad) => (
                <tr key={ad.name}>
                  <td>
                    <b>{ad.name}</b>
                  </td>
                  <td>{ad.channel}</td>
                  <td>{ad.budget}</td>
                  <td>{ad.reach}</td>
                  <td>{ad.clicks}</td>
                  <td>{ad.cpl}</td>
                  <td>{ad.roas}</td>
                  <td>
                    <span className={`pill pill-${ad.tone}`}>{ad.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>Collected ads ({items.slice(0, 6).length})</h3>
          <span className="chart-note">Sample ads · FB Ads + TikTok Ads</span>
        </div>
        <div className="tbl-scroll">
          <Table rows={items.slice(0, 6)} />
        </div>
      </div>
    </section>
  );
}
