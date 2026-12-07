import { sourceLabel } from "@/lib/data/live";
import { type Lang, tr, trTemplate } from "@/lib/i18n";

// Source bar color tokens.
const SOURCE_COLORS: Record<string, string> = {
  youtube: "--src-youtube",
  gnews: "--src-gnews",
  tiktok: "--src-tiktok",
  facebook: "--src-facebook",
  fbads: "--src-fbads",
  ttads: "--src-ttads",
};
const FALLBACK = ["--src-gnews", "--chart-2", "--info", "--warning", "--danger"];

function color(source: string, index: number): string {
  const token = SOURCE_COLORS[source] ?? FALLBACK[index % FALLBACK.length];
  return `var(${token})`;
}

export function Bars({ share, lang = "en" }: { share: [string, number][]; lang?: Lang }) {
  const max = Math.max(1, ...share.map(([, value]) => value));
  if (!share.length) return <div className="empty">No data yet</div>;
  return (
    <div className="bars" role="img" aria-label={tr(lang, "จำนวนรายการตามแหล่งข่าว")}>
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
              title={`${sourceLabel(source)}: ${trTemplate(lang, "{count} รายการ", {
                count: value.toLocaleString("en-US"),
              })}`}
            />
          </div>
          <div className="bar-label">{sourceLabel(source)}</div>
        </div>
      ))}
    </div>
  );
}

export function LineChart({ values, lang = "en" }: { values: number[]; lang?: Lang }) {
  const scored = values.filter((value) => value > 0).sort((a, b) => b - a);
  if (!scored.length) {
    return <div className="empty">{tr(lang, "ยังไม่มีรายการที่ให้คะแนน")}</div>;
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
  const singleX = PL + plotW / 2;
  const singleY = PT + plotH / 2;
  const points = scored
    .map((value, index) => {
      if (scored.length === 1) return `${singleX.toFixed(1)},${singleY.toFixed(1)}`;
      const x = PL + (index * plotW) / Math.max(1, scored.length - 1);
      const y = PT + (1 - (value - low) / span) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const ariaLabel = trTemplate(
    lang,
    "การกระจายคะแนนของ {count} รายการที่ให้คะแนน {low} ถึง {high}",
    {
      count: String(scored.length),
      low: compact(low),
      high: compact(high),
    },
  );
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
        aria-label={ariaLabel}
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
        {scored.length >= 2 && (
          <>
            <polygon
              className="chart-area"
              points={`${PL},${PT + plotH} ${points} ${PL + plotW},${PT + plotH}`}
            />
            <polyline className="chart-line" points={points} />
          </>
        )}
        {scored.length === 1 && (
          <circle className="chart-dot" cx={singleX} cy={singleY} r={5} fill="currentColor" />
        )}
      </svg>
      <div className="chart-xaxis" aria-hidden="true">
        {xTicks.map((tick) => (
          <span key={tick.key}>#{tick.value}</span>
        ))}
      </div>
    </>
  );
}
