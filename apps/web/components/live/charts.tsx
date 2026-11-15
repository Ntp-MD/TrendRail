import { sourceLabel } from "@/lib/data/live";

// Tokens keep brand colours readable in both themes (TikTok is black on light).
const SOURCE_COLORS: Record<string, string> = {
  youtube: "--src-youtube",
  gnews: "--src-gnews",
  tiktok: "--src-tiktok",
  facebook: "--src-facebook",
  fbads: "--src-fbads",
  ttads: "--src-ttads",
};
const FALLBACK = ["--src-gnews", "--purple", "--green", "--yellow", "--red"];

function color(source: string, index: number): string {
  const token = SOURCE_COLORS[source] ?? FALLBACK[index % FALLBACK.length];
  return `var(${token})`;
}

export function Donut({ share }: { share: [string, number][] }) {
  const total = share.reduce((sum, [, value]) => sum + value, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div>
      <div className="donut-wrap">
        <svg className="donut" viewBox="0 0 140 140" role="img" aria-label="สัดส่วนรายการตามแหล่งข่าว">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--line-2)" strokeWidth="16" />
          {total > 0 &&
            share.map(([source, value], index) => {
              const length = (value / total) * circumference;
              const dash = `${length} ${circumference - length}`;
              const el = (
                <circle
                  key={source}
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke={color(source, index)}
                  strokeWidth="16"
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 70 70)"
                />
              );
              offset += length;
              return el;
            })}
        </svg>
        <div className="kpi-vals">
          <div className="big">{total.toLocaleString("en-US")}</div>
          <div className="delta">
            <small>สัดส่วนรายการตามแหล่งข่าว</small>
          </div>
        </div>
      </div>
      <div className="donut-legend">
        {share.map(([source, value], index) => (
          <span key={source} className="legend-item">
            <i style={{ background: color(source, index) }} />
            {sourceLabel(source)} {total ? Math.round((value / total) * 100) : 0}%
          </span>
        ))}
      </div>
    </div>
  );
}

export function Bars({ share }: { share: [string, number][] }) {
  const max = Math.max(1, ...share.map(([, value]) => value));
  if (!share.length) return <div className="empty">No data yet</div>;
  return (
    <div className="bars" role="img" aria-label="จำนวนรายการตามแหล่งข่าว">
      {share.map(([source, value], index) => (
        <div className="bar-col" key={source}>
          <div className="bar-val">{value.toLocaleString("en-US")}</div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{
                height: `${Math.max(3, Math.round((value / max) * 100))}%`,
                background: color(source, index),
              }}
              title={`${sourceLabel(source)}: ${value.toLocaleString("en-US")} รายการ`}
            />
          </div>
          <div className="bar-label">{sourceLabel(source)}</div>
        </div>
      ))}
    </div>
  );
}

export function LineChart({ values }: { values: number[] }) {
  const scored = values.filter((value) => value > 0).sort((a, b) => b - a);
  if (!scored.length) {
    return <div className="empty">No scored items yet.</div>;
  }

  const W = 760;
  const H = 220;
  const PL = 58;
  const PR = 14;
  const PT = 14;
  const PB = 14;
  const plotW = W - PL - PR;
  const plotH = H - PT - PB;
  const high = Math.max(...scored);
  const low = Math.min(...scored);
  const span = high - low || 1;
  const compact = (value: number) =>
    new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  const points = scored
    .map((value, index) => {
      const x = PL + (index * plotW) / Math.max(1, scored.length - 1);
      const y = PT + (1 - (value - low) / span) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const yTicks = [
    { key: "high", value: high },
    { key: "mid", value: (high + low) / 2 },
    { key: "low", value: low },
  ];
  const xTicks = [
    { key: "start", value: 1 },
    { key: "mid", value: Math.max(1, Math.ceil(scored.length / 2)) },
    { key: "end", value: scored.length },
  ];

  return (
    <>
      <svg
        className="chart-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Score distribution of ${scored.length} scored items, ${low} to ${high}`}
      >
        {yTicks.map((tick, index) => {
          const y = PT + (plotH * index) / 2;
          return (
            <g key={tick.key}>
              <line className="chart-grid-line" x1={PL} y1={y} x2={PL + plotW} y2={y} />
              <text className="chart-axis-text" x={PL - 8} y={y + 4} textAnchor="end">
                {compact(tick.value)}
              </text>
            </g>
          );
        })}
        <polygon
          className="chart-area"
          points={`${PL},${PT + plotH} ${points} ${PL + plotW},${PT + plotH}`}
        />
        <polyline className="chart-line" points={points} />
      </svg>
      <div className="chart-xaxis" aria-hidden="true">
        {xTicks.map((tick) => (
          <span key={tick.key}>#{tick.value}</span>
        ))}
      </div>
    </>
  );
}
