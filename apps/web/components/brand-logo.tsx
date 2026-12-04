/**
 * Typographic wordmark styled via neutral CSS tokens (`--text` and `--brand`,
 * or panel ink tokens on `.login-brand`), eliminating image/SVG assets.
 */
export function BrandLogo() {
  return (
    <span className="brand-wordmark">
      Trend<span className="brand-wordmark-accent">Rail</span>
    </span>
  );
}
