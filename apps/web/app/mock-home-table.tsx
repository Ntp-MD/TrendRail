import { SourceIcon } from "@/components/live/source-icon";
import { type MOCK_ITEMS, mockBand, mockSourceLabel } from "@/lib/mock/fixtures";

// Extracted from page.tsx unchanged.
function score(value: number): string {
  return value.toLocaleString("en-US");
}

function Table({ rows }: { rows: typeof MOCK_ITEMS }) {
  return (
    <table>
      <caption className="visually-hidden">Top items by score</caption>
      <thead>
        <tr>
          <th scope="col" className="col-source">
            Source
          </th>
          <th scope="col" className="col-title">
            Title
          </th>
          <th scope="col" className="col-metric">
            Metric
          </th>
          <th scope="col" className="col-signal">
            Signal
          </th>
          <th scope="col" className="col-link">
            Link
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((item) => (
          <tr key={item.id}>
            <td className="col-source">
              <span className="src-cell">
                <SourceIcon source={item.source} />
                <span className="src-name">{mockSourceLabel(item.source)}</span>
              </span>
            </td>
            <td className="col-title">
              <span className="row-title">{item.title}</span>
              <div className="row-channel-wrap">
                <span className="row-channel">{item.author}</span>
              </div>
            </td>
            <td className="col-metric">
              <b>{score(Number(item.score))}</b> <span className="metric-unit">{item.metric}</span>
            </td>
            <td className="col-signal">
              <span className={`pill ${mockBand(Number(item.score)).toLowerCase()}`}>
                {mockBand(Number(item.score))}
              </span>
            </td>
            <td className="col-link" style={{ whiteSpace: "nowrap" }}>
              Open →
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export { score as formatScore, Table as MockTable };
