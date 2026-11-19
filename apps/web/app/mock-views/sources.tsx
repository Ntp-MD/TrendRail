import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_SOURCE_HEALTH } from "@/app/mock-home-data";
import { SourceIcon } from "@/components/live/source-icon";
import { mockSourceLabel } from "@/lib/mock/fixtures";

// Extracted from page.tsx unchanged.
export default function SourcesView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="src-grid">
        {MOCK_SOURCE_HEALTH.map((source) => (
          <div className="card src-card" key={source.name}>
            <div className="card-head">
              <h3>
                <SourceIcon source={source.name} size={20} />
                {mockSourceLabel(source.name)}
              </h3>
              <span className={`pill pill-${source.status === "OK" ? "green" : "yellow"}`}>
                {source.status}
              </span>
            </div>
            <p className="src-detail">{source.note}</p>
            <div className="metric-grid" style={{ marginTop: 10 }}>
              <div className="m">
                <b>{source.count}</b>
                <span>items</span>
              </div>
              <div className="m">
                <b>{source.checked}</b>
                <span>last run</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
