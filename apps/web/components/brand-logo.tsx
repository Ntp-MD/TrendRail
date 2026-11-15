import Image from "next/image";

/**
 * Two files, one logo: the CSS in layout.css shows the light or dark artwork based on
 * `data-theme` (and forces the dark one on dark-only surfaces like the login brand panel),
 * so the mark stays legible in both themes without a client-side swap after paint.
 */
export function BrandLogo() {
  return (
    <>
      <Image
        className="logo-img logo-img-light"
        src="/assets/trendrail-logo.png"
        alt="TrendRail"
        width={1080}
        height={360}
        sizes="(max-width: 640px) 160px, 220px"
        priority
      />
      <Image
        className="logo-img logo-img-dark"
        src="/assets/trendrail-logo-dark.png"
        alt="TrendRail"
        width={1080}
        height={360}
        sizes="(max-width: 640px) 160px, 220px"
        loading="eager"
      />
    </>
  );
}
