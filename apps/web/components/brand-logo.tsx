/**
 * Typographic wordmark styled via theme-aware CSS tokens (`--text` and `--brand`,
 * or dark-panel ink tokens on `.login-brand`), eliminating image/SVG assets so the
 * mark adapts automatically to Light and Dark themes.
 */
export function BrandLogo() {
  return (
    <span className="brand-wordmark">
      Trend<span className="brand-wordmark-accent">Rail</span>
    </span>
  );
}
