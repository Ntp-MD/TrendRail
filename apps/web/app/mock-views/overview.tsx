import Link from "next/link";
import type { MockViewData } from "@/app/mock-home-data";
import { formatScore as score, MockTable as Table } from "@/app/mock-home-table";
import { MOCK_PROFILES, mockSourceLabel } from "@/lib/mock/fixtures";

// Extracted from page.tsx unchanged.
export default function OverviewView({
  items,
  sources,
  terms,
  totalScore,
}: Pick<MockViewData, "items" | "sources" | "terms" | "totalScore">) {
  return (
    <section className="page active">
      <form className="context-bar" action="/" method="get">
        <input type="hidden" name="view" value="overview" />
        <label>
          โปรไฟล์
          <select name="profile" defaultValue="">
            <option value="">ทุกโปรไฟล์</option>
            {MOCK_PROFILES.map((profile) => (
              <option key={profile.name}>{profile.name}</option>
            ))}
          </select>
        </label>
        <label>
          คีย์เวิร์ด
          <input name="keyword" defaultValue="Digital Marketing" placeholder="ทุกคีย์เวิร์ด" />
        </label>
        <label>
          ช่วงเวลา
          <select name="days" defaultValue="30">
            <option value="7">7 วัน</option>
            <option value="30">30 วัน</option>
            <option value="0">ทั้งหมด</option>
          </select>
        </label>
        <button className="btn btn-primary" type="button">
          ใช้ตัวกรอง
        </button>
        <Link className="btn btn-ghost" href="/?view=overview">
          ล้าง
        </Link>
        <span className="context-scope">
          กำลังดู <b>Digital Marketing</b> · 30 วัน · {items.length} รายการ
        </span>
      </form>
      <div className="kpis">
        <div className="card kpi">
          <div className="label">
            <span>Items saved</span>
          </div>
          <div className="big">{items.length}</div>
          <div className="delta">
            <small>Sample data · unique URL</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">
            <span>Sources</span>
          </div>
          <div className="big">{sources.length}</div>
          <div className="delta">
            <small>{sources.slice(0, 3).map(mockSourceLabel).join(" · ")}</small>
          </div>
        </div>
        <div className="card kpi kpi-donut">
          <div className="label">
            <span>Total score</span>
          </div>
          <div className="big">{score(totalScore)}</div>
          <div className="delta">
            <small>score share by source</small>
          </div>
        </div>
        <div className="card kpi kpi-top">
          <div className="label">
            <span>Top item</span>
          </div>
          <div className="big">{score(Number(items[0].score))}</div>
          <div className="top-title">{items[0].title}</div>
          <div className="delta">
            <small>{mockSourceLabel(items[0].source)} · highest score</small>
          </div>
        </div>
      </div>

      <div className="bottom">
        <div className="card">
          <div className="tbl-head">
            <h3>Top items (8)</h3>
            <Link
              className="btn btn-ghost"
              href="/?view=items"
              style={{ padding: "6px 12px", fontSize: 12 }}
            >
              View all →
            </Link>
          </div>
          <div className="tbl-scroll">
            <Table rows={items.slice(0, 8)} />
          </div>
        </div>
        <div className="side-stack">
          <div className="card">
            <div className="card-head">
              <h3>Top terms (summary)</h3>
            </div>
            <div className="terms">
              {terms.map(([word, count]) => (
                <span className="term" key={word}>
                  {word}
                  <b>{count}</b>
                </span>
              ))}
            </div>
          </div>
          <div className="card">
            <div className="card-head">
              <h3>Content ideas (summary)</h3>
            </div>
            <ul className="suggest">
              <li>
                30-sec clip: open on the pain behind Digital Marketing, demo the fix, close with one
                LINE CTA.
              </li>
              <li>
                SEO post: answer &quot;Digital Marketing&quot; in one clear headline + hashtags + a
                single CTA.
              </li>
              <li>
                3-part FAQ: three shorts answering the most-asked questions about Digital Marketing.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
