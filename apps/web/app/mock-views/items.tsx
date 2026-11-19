import type { MockViewData } from "@/app/mock-home-data";
import { MockTable as Table } from "@/app/mock-home-table";
import { mockSourceLabel } from "@/lib/mock/fixtures";

// Extracted from page.tsx unchanged.
export default function ItemsView({ items, sources }: Pick<MockViewData, "items" | "sources">) {
  return (
    <section className="page active">
      <div className="card">
        <div className="card-head">
          <h3>All items ({items.length})</h3>
          <span className="chart-note">Mock table · no backend</span>
        </div>
        <div className="items-filters">
          <label>
            ค้นหา
            <input type="search" name="q" placeholder="Filter title/source…" />
          </label>
          <label>
            Source
            <select name="source" defaultValue="">
              <option value="">ทุกแหล่ง</option>
              {sources.map((source) => (
                <option key={source} value={source}>
                  {mockSourceLabel(source)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Sort
            <select name="sort" defaultValue="score">
              <option value="score">Score</option>
              <option value="published">Published</option>
              <option value="title">Title</option>
            </select>
          </label>
          {/* biome-ignore lint/a11y/useSemanticElements: styled grouping div; fieldset would change the filter grid layout */}
          <div className="quick-dates" role="group" aria-label="ช่วงเวลา">
            <span className="quick-dates-label">ช่วงเวลา</span>
            <span className="quick-dates-chips">
              <a className="chip qd active" href="?view=items" aria-current="true">
                ทั้งหมด
              </a>
              <a className="chip qd" href="?view=items">
                วันนี้
              </a>
              <a className="chip qd" href="?view=items">
                7 วัน
              </a>
              <a className="chip qd" href="?view=items">
                30 วัน
              </a>
            </span>
          </div>
          <div className="filter-actions">
            <button className="btn btn-primary" type="button">
              Filter
            </button>
            <button className="btn btn-ghost" type="button">
              Reset
            </button>
          </div>
        </div>
        <div className="tbl-head">
          <div className="tbl-tabs" role="tablist" aria-label="Items by source">
            <a className="active" href="?view=items" role="tab" aria-selected="true">
              All {items.length}
            </a>
            {sources.map((source) => (
              <a key={source} href="?view=items" role="tab" aria-selected="false">
                {mockSourceLabel(source)} {items.filter((item) => item.source === source).length}
              </a>
            ))}
          </div>
          <span className="chart-note">Page 1 / 1</span>
        </div>
        <div className="tbl-scroll">
          <Table rows={items} />
        </div>
        <div className="pager">
          <span>
            Showing 1–{items.length} of {items.length}
          </span>
          <a className="active" href="?view=items">
            1
          </a>
        </div>
      </div>
    </section>
  );
}
