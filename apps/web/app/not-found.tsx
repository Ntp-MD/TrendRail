import Link from "next/link";

import { BrandLogo } from "@/components/brand-logo";

export const metadata = {
  title: "Page not found · TrendRail",
};

export default function NotFound() {
  return (
    <>
      <link rel="stylesheet" href="/assets/css/variables.css" />
      <link rel="stylesheet" href="/assets/css/base.css" />
      <link rel="stylesheet" href="/assets/css/component.css" />
      <link rel="stylesheet" href="/assets/css/layout.css" />
      <main className="notice-shell">
        <Link className="notice-brand" href="/">
          <BrandLogo />
        </Link>
        <section className="card notice-card">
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
          <span className="notice-eyebrow">404 · Page not found</span>
          <h1 className="notice-title">This page doesn&rsquo;t exist</h1>
          <p className="notice-copy">
            The link may be old or mistyped. Open the dashboard, or head back to the public home
            page.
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
    </>
  );
}
