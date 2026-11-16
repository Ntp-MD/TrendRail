/**
 * Two files, one logo: the CSS in layout.css shows the light or dark artwork based on
 * `data-theme` (and forces the dark one on dark-only surfaces like the login brand panel),
 * so the mark stays legible in both themes without a client-side swap after paint.
 *
 * Plain <img>, not next/image: these are local, already-correctly-sized static files, so
 * routing them through the /_next/image optimizer only adds a request that re-encodes the
 * PNG on every load (slow, and shows a broken image when the optimizer stalls). Serving the
 * file directly is faster and cannot break.
 */
export function BrandLogo() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- static local asset, no optimizer needed */}
      <img
        className="logo-img logo-img-light"
        src="/assets/trendrail-logo.png"
        alt="TrendRail"
        width={1080}
        height={360}
        fetchPriority="high"
      />
      {/* eslint-disable-next-line @next/next/no-img-element -- static local asset, no optimizer needed */}
      <img
        className="logo-img logo-img-dark"
        src="/assets/trendrail-logo-dark.png"
        alt="TrendRail"
        width={1080}
        height={360}
        loading="eager"
      />
    </>
  );
}
