import type { MockViewData } from "@/app/mock-home-data";
import { MockTable as Table } from "@/app/mock-home-table";
import { MOCK_ARCHIVE, mockSourceLabel } from "@/lib/mock/fixtures";

// Extracted from page.tsx unchanged.
export default function ArchiveView({ sources }: Pick<MockViewData, "sources">) {
  return (
    <section className="page active">
      <div className="card">
        <div className="card-head">
          <h3>Archived items ({MOCK_ARCHIVE.length})</h3>
          <span className="chart-note">Mock archive · saved for later</span>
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
          <button className="btn btn-primary" type="button">
            Filter
          </button>
          <button className="btn btn-ghost" type="button">
            Reset
          </button>
        </div>
        <div
          className="tbl-tabs"
          role="tablist"
          aria-label="Archive by source"
          style={{ marginBottom: 10 }}
        >
          <a className="active" href="?view=archive" role="tab" aria-selected="true">
            All {MOCK_ARCHIVE.length}
          </a>
          {sources.slice(0, 3).map((source) => (
            <a key={source} href="?view=archive" role="tab" aria-selected="false">
              {mockSourceLabel(source)}{" "}
              {MOCK_ARCHIVE.filter((item) => item.source === source).length}
            </a>
          ))}
        </div>
        <div className="tbl-scroll">
          <Table rows={MOCK_ARCHIVE} />
        </div>
        <div className="pager">
          <span>
            Showing 1–{MOCK_ARCHIVE.length} of {MOCK_ARCHIVE.length}
          </span>
          <a className="active" href="?view=archive">
            1
          </a>
        </div>
      </div>
    </section>
  );
}
