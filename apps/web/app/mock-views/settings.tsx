import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_JOBS, MOCK_SOURCE_HEALTH } from "@/app/mock-home-data";
import { SourceIcon } from "@/components/live/source-icon";
import { ThemeToggle } from "@/components/live/theme-toggle";
import { MOCK_PROFILES, mockSourceLabel } from "@/lib/mock/fixtures";

// Extracted from page.tsx unchanged.
export default function SettingsView({ items, sources }: Pick<MockViewData, "items" | "sources">) {
  return (
    <section className="page active">
      <div className="card account-card" id="account">
        <div className="card-head">
          <h3>Account</h3>
          <span className="chart-note">Read-only</span>
        </div>
        <div className="account-grid">
          <div>
            <span className="account-label">Name</span>
            <div className="account-value">ITOPPLUS</div>
          </div>
          <div>
            <span className="account-label">Email</span>
            <div className="account-value">demo@trendrail.app</div>
          </div>
          <div>
            <span className="account-label">Access</span>
            <div className="account-value">Owner</div>
          </div>
        </div>
        <p className="account-note">You own this workspace and its data.</p>
      </div>
      <div className="set-grid" style={{ marginTop: 12 }}>
        <div className="set-col">
          <div className="card">
            <div className="card-head">
              <h3>Keyword profiles</h3>
              <span className="chart-note">{MOCK_PROFILES.length} profiles</span>
            </div>
            {MOCK_PROFILES.map((profile) => (
              <div className="set-row" key={profile.name}>
                <div className="t">
                  <b>{profile.name}</b>
                  <span>{profile.keywords.join(" · ")}</span>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn btn-ghost"
                    type="button"
                    style={{ padding: "6px 12px", fontSize: 12 }}
                  >
                    Edit
                  </button>
                  <button
                    className="btn btn-ghost"
                    type="button"
                    style={{ padding: "6px 12px", fontSize: 12 }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
            <div className="set-row wide">
              <div className="t">
                <b>เพิ่ม profile</b>
                <span>Mock only — nothing is saved</span>
              </div>
              <input
                className="set-input"
                type="text"
                placeholder="ชื่อ profile"
                aria-label="Mock profile name"
              />
            </div>
            <div className="set-row wide">
              <div className="t">
                <b>Keywords</b>
                <span>คั่นด้วย comma</span>
              </div>
              <textarea
                rows={3}
                defaultValue="Local SEO, LINE OA, Facebook Ads"
                aria-label="Mock profile keywords"
              />
            </div>
            <button className="btn btn-primary" type="button" style={{ marginTop: 8 }}>
              Add profile
            </button>
          </div>
        </div>
        <div className="set-col">
          <div className="card">
            <div className="card-head">
              <h3>Sources</h3>
              <span className="chart-note">Mock toggles</span>
            </div>
            {MOCK_SOURCE_HEALTH.map((source) => (
              <div className="set-row" key={source.name}>
                <div className="t">
                  <b>
                    <SourceIcon source={source.name} size={16} /> {mockSourceLabel(source.name)}
                  </b>
                  <span>{source.note}</span>
                </div>
                <input type="checkbox" defaultChecked aria-label={`Enable ${source.name}`} />
              </div>
            ))}
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <div className="card-head">
              <h3>Data</h3>
              <span className="chart-note">Mock only</span>
            </div>
            <div className="set-row">
              <div className="t">
                <b>Export demo</b>
                <span>JSON snapshot</span>
              </div>
              <button className="btn btn-ghost" type="button">
                Export
              </button>
            </div>
            <div className="set-row">
              <div className="t">
                <b>Import demo</b>
                <span>JSON / ZIP</span>
              </div>
              <button className="btn btn-ghost" type="button">
                Import
              </button>
            </div>
            <div className="set-row">
              <div className="t">
                <b>Reset demo</b>
                <span>คืนค่า mock data</span>
              </div>
              <button className="btn btn-ghost" type="button">
                Reset
              </button>
            </div>
            <div className="metric-grid" style={{ marginTop: 12 }}>
              <div className="m">
                <b>{items.length}</b>
                <span>Sample items</span>
              </div>
              <div className="m">
                <b>{sources.length}</b>
                <span>Sample sources</span>
              </div>
            </div>
          </div>
          <div className="card" style={{ marginTop: 12 }}>
            <div className="card-head">
              <h3>Appearance</h3>
            </div>
            <div className="set-row">
              <div className="t">
                <b>Theme</b>
                <span>Light / Dark</span>
              </div>
              <ThemeToggle />
            </div>
            <div className="set-row">
              <div className="t">
                <b>ภาษา</b>
                <span>ไทย / English</span>
              </div>
              <select defaultValue="th" aria-label="Language">
                <option value="th">ไทย</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head">
          <h3>Recent collect jobs</h3>
          <span className="chart-note">Latest 5 · mock</span>
        </div>
        <div className="tbl-scroll">
          <table>
            <caption className="visually-hidden">Recent collect jobs</caption>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Status</th>
                <th scope="col">Progress</th>
                <th scope="col">Error</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_JOBS.map((job) => (
                <tr key={job.id}>
                  <td>{job.id}</td>
                  <td>
                    <span className={`pill pill-${job.tone}`}>{job.status}</span>
                  </td>
                  <td>{job.progress}</td>
                  <td className="job-error">{job.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
