# Site Architecture

**Status:** Proposed. The current product has no public marketing architecture.

## Current architecture

- `trendrail.vercel.app/` → app login (rewrite to `/live`, auth redirect).
- `/login`, `/join/*`, `/privacy`, `/share/[token]`, `/retired`, `/api/*`.
- `trendrail-mockup.vercel.app` → fixture dashboard, no login.
- `trendrail-live.vercel.app` → retired.
- No marketing pages, blog, pricing, docs, or sitemap.

## Recommended architecture (minimum viable)

Option A — same domain, path-based marketing:

- `/` — public landing page (instead of the app login).
- `/product` — product tour with screenshots.
- `/demo` — public mockup or a guided demo request.
- `/pricing` — when approved; otherwise a "pilot" page.
- `/for/agencies`, `/for/in-house-teams` — segment pages.
- `/guides/*` — cornerstone content and templates.
- `/compare/*` — fair comparisons (later).
- `/legal/privacy`, `/legal/terms`.
- `/app/*` or `/live/*` — authenticated app (keep the current app routes; redirect unauthenticated users to `/login`).
- `/share/*` — noindex read-only shares.
- `/login`, `/join/*` — existing auth routes.

Option B — marketing subdomain (`www.` or `marketing.`) with the app on `app.`:

- Cleaner separation, but splits brand authority and requires redirects.
- Recommended only if the app needs a different security/cookie boundary.

**Recommendation:** Option A for speed and brand consolidation. Keep the app under `/live`; make `/` a real landing page. This is a routing/product change that needs owner approval.

## URL rules

- Lowercase, hyphenated Thai transliteration or English; no dates in URLs.
- One canonical per page; no duplicate mockup/prod content.
- App, auth, API, share, and join routes: `noindex`.
- Marketing pages: indexable, in sitemap, with `lastmod`.
- Use `th` as the default content language; add `/en/*` only if English content is maintained.

## Internal linking

- Every guide links to one product page and one CTA.
- Every segment page links to the demo and one relevant guide.
- Comparison pages link to the category guide and the demo.
- The footer links privacy, terms, contact, and status.
- No orphan pages; no link farms.

## Navigation

- Top nav: Product, For agencies, Guides, Pricing (when approved), Demo.
- Utility: Language, Sign in, Request access.
- Mobile: same order, one primary CTA.

## Redirects

- Keep `/dashboard*.html` → `/live` for legacy.
- If `/` becomes marketing, redirect the old app entry to `/live` and update login links.
- Do not redirect the mockup to prod; keep it as a public demo with a clear banner.

## Technical requirements

- `robots.txt`, `sitemap.xml`, `llms.txt`.
- Canonical tags.
- Structured data: Organization, SoftwareApplication, FAQPage, Article.
- Search Console + analytics (consent-aware).
- OG images per page, not one global image.
- No auth cookies on marketing pages.
- No customer data in demo pages.

## Decision

The owner must choose Option A or B. Without a public surface, SEO, content, and acquisition have nowhere to land. See `03-decision-brief.md`.
