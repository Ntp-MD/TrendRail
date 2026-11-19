import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_CRM, MOCK_LEADS } from "@/app/mock-home-data";

// Extracted from page.tsx unchanged.
export default function CrmView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">Leads (30 à¸§à¸±à¸™)</div>
          <div className="big">8</div>
          <div className="delta up">+3 à¸ˆà¸²à¸à¹€à¸”à¸·à¸­à¸™à¸à¹ˆà¸­à¸™</div>
        </div>
        <div className="card kpi">
          <div className="label">à¸à¸³à¸¥à¸±à¸‡à¸„à¸¸à¸¢</div>
          <div className="big">2</div>
          <div className="delta">
            <small>à¸£à¸­à¹€à¸­à¸à¸ªà¸²à¸£</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">à¹€à¸ªà¸™à¸­à¸£à¸²à¸„à¸²</div>
          <div className="big">1</div>
          <div className="delta">
            <small>à¸£à¸­ 7 à¸§à¸±à¸™</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">à¸›à¸´à¸”à¹„à¸”à¹‰</div>
          <div className="big">1</div>
          <div className="delta up">85,000 à¸šà¸²à¸—</div>
        </div>
      </div>
      <div className="kanban" style={{ marginTop: 16 }}>
        {MOCK_CRM.map((column) => (
          <div className="card kcol" key={column.stage}>
            <h4>
              {column.stage}
              <span className="badge-n kcount">{column.leads.length}</span>
            </h4>
            {column.leads.map((lead) => (
              <div className="card lead" key={lead.name}>
                <b>{lead.name}</b>
                <span>{lead.need}</span>
                <span className={`pill pill-${column.tone} lead-src`}>{lead.src}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <h3>Lead pipeline</h3>
          <span className="chart-note">{MOCK_LEADS.length} leads Â· mock</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Lead pipeline</caption>
            <thead>
              <tr>
                <th scope="col">Lead</th>
                <th scope="col">Source</th>
                <th scope="col">Owner</th>
                <th scope="col">Value</th>
                <th scope="col">Stage</th>
                <th scope="col">Next action</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_LEADS.map((lead) => (
                <tr key={lead.name}>
                  <td>
                    <b>{lead.name}</b>
                  </td>
                  <td>{lead.source}</td>
                  <td>{lead.owner}</td>
                  <td>{lead.value}</td>
                  <td>
                    <span className="pill pill-blue">{lead.stage}</span>
                  </td>
                  <td>{lead.next}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
