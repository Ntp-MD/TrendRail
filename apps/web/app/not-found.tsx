import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";

export const metadata = {
  title: "Page not found · TrendRail",
};

export default function NotFound() {
  return (
    <main className="notice-shell route-not-found">
      <Link className="notice-brand" href="/">
        <BrandLogo />
      </Link>
      <section className="notice-document" aria-labelledby="not-found-title">
        <span className="notice-code" aria-hidden="true">
          404
        </span>
        <header className="notice-heading">
          <span className="notice-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              focusable="false"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="m15.5 8.5-2 5-5 2 2-5z" />
            </svg>
          </span>
          <h1 className="notice-title" id="not-found-title">
            This page doesn&rsquo;t exist
          </h1>
        </header>
        <p className="notice-copy">
          The link may be old or mistyped. Open the dashboard, or head back to the public home page.
        </p>
        <div className="notice-actions">
          <Link className="btn btn-primary" href="/live">
            Open dashboard
          </Link>
          <Link className="btn btn-ghost" href="/">
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
