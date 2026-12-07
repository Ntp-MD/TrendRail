import { sourceLabel } from "@/lib/data/sources";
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

export type SignalSeriesPoint = {
  label: string;
  value: number;
};

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function BentoSignalSvg({
  points,
  activeIndex,
  onSelectIndex,
  variant = "market",
  ariaLabel,
}: {
  points: SignalSeriesPoint[];
  activeIndex: number;
  onSelectIndex?: (index: number) => void;
  variant?: "market" | "competitor";
  ariaLabel: string;
}) {
  const W = 380;
  const H = 150;
  const PL = 28;
  const PR = 14;
  const PT = 28;
  const PB = 24;
  const plotW = W - PL - PR;
  const plotH = H - PT - PB;
  const maxVal = Math.max(2, ...points.map((pt) => pt.value));
  const coords = points.map((pt, index) => {
    const x =
      points.length === 1
        ? PL + plotW / 2
        : PL + (index / Math.max(1, points.length - 1)) * plotW;
    const y = PT + plotH - (pt.value / maxVal) * plotH;
    return { ...pt, x, y };
  });
  const lineD = smoothPath(coords);
  const first = coords[0];
  const last = coords[coords.length - 1];
  const areaD =
    first && last
      ? `${lineD} L ${last.x.toFixed(1)} ${(PT + plotH).toFixed(1)} L ${first.x.toFixed(1)} ${(PT + plotH).toFixed(1)} Z`
      : "";
  const clamped = Math.min(Math.max(0, activeIndex), Math.max(0, coords.length - 1));
  const active = coords[clamped];
  const pillText = active ? `${active.label}: ${active.value}` : "";
  const pillW = Math.max(66, pillText.length * 6.5 + 16);
  const pillX = active
    ? Math.min(Math.max(PL, active.x - pillW / 2), W - PR - pillW)
    : PL;

  return (
    <svg
      className="bento-signal-svg"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={ariaLabel}
    >
      {[0, 0.5, 1].map((ratio) => {
        const y = PT + plotH * ratio;
        const val = Math.round(maxVal * (1 - ratio));
        return (
          <g key={ratio}>
            <line className="bento-signal-grid" x1={PL} y1={y} x2={W - PR} y2={y} />
            <text className="bento-signal-axis" x={PL - 6} y={y + 4} textAnchor="end">
              {val}
            </text>
          </g>
        );
      })}
      {areaD ? (
        <path
          className={
            variant === "competitor" ? "bento-signal-area-comp" : "bento-signal-area-market"
          }
          d={areaD}
        />
      ) : null}
      {lineD ? (
        <path
          className={
            variant === "competitor" ? "bento-signal-line-comp" : "bento-signal-line-market"
          }
          d={lineD}
        />
      ) : null}
      {active ? (
        <>
          <line
            className="bento-signal-crosshair"
            x1={active.x}
            y1={PT}
            x2={active.x}
            y2={PT + plotH}
          />
          <circle
            cx={active.x}
            cy={active.y}
            r="5"
            fill={variant === "competitor" ? "var(--bento-orange)" : "var(--bento-cobalt)"}
            stroke="var(--bento-card)"
            strokeWidth="2.5"
          />
          <rect
            x={pillX}
            y={4}
            width={pillW}
            height={20}
            rx={10}
            fill="var(--bento-pill-bg)"
          />
          <text
            x={pillX + pillW / 2}
            y={17.5}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="600"
            fill="var(--bento-pill-fg)"
          >
            {pillText}
          </text>
        </>
      ) : null}
      {coords.map((pt, index) => (
        <g key={`${pt.label}-${index}`}>
          <text
            className="bento-signal-axis"
            x={pt.x}
            y={H - 4}
            textAnchor="middle"
          >
            {pt.label}
          </text>
          {onSelectIndex ? (
            <rect
              x={pt.x - Math.max(14, plotW / Math.max(2, coords.length * 2))}
              y={PT}
              width={Math.max(28, plotW / Math.max(1, coords.length))}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => onSelectIndex(index)}
              onClick={() => onSelectIndex(index)}
            />
          ) : null}
        </g>
      ))}
    </svg>
  );
}
