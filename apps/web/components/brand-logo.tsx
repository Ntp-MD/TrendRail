/**
 * Chronicle-inspired brand lockup: cobalt monogram tile + two-line TrendRail workspace label.
 */
export function BrandLogo() {
  return (
    <span className="brand-wordmark">
      <span className="brand-mark" aria-hidden="true">
        TR
      </span>
      <span className="brand-copy">
        <span className="brand-name">
          Trend<span className="brand-wordmark-accent">Rail</span>
        </span>
        <span className="brand-sub">Social Intelligence</span>
      </span>
    </span>
  );
}
