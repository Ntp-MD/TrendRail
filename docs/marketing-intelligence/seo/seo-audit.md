# SEO Audit

**Observed:** 2026-11-27. **Scope:** production surface, repository routes, and live responses. No Search Console, Ahrefs, or analytics access was available.

## Executive finding

TrendRail has no public, indexable marketing surface. The production domain serves the app and redirects unauthenticated users to a login screen. There is no sitemap, robots policy, or AI-search file. The login page has basic metadata and an OG image, but it is not an acquisition page. Search and AI discovery are effectively zero by design, not by penalty.

## Technical findings

- **`/` behavior:** `next.config.ts` rewrites `/` to `/live`; the proxy redirects unauthenticated requests to `/login`. Verified in code and live fetch.
- **`robots.txt`:** 404 on `https://trendrail.vercel.app/robots.txt` (2026-11-27).
- **`sitemap.xml`:** 404 (2026-11-27).
- **`llms.txt`:** 404 (2026-11-27).
- **Login metadata:** title "Sign in · TrendRail"; description "Owner access to the TrendRail social intelligence console"; OG title/description/image; `th_TH` locale. Present but aimed at owners, not buyers.
- **Canonical:** no explicit canonical link observed in the login HTML.
- **Indexability:** no public marketing pages; the login page is not a page you want ranked for commercial queries.
- **Internal links:** none from public pages to product, pricing, demo, or content; the mockup link exists on the login screen but is not a crawlable marketing path.
- **Structured data:** no `SoftwareApplication`, `Organization`, `FAQPage`, or `BreadcrumbList` observed.
- **Performance:** not measured in this audit. The app uses server rendering, preloaded fonts, and a shared CSS architecture; a Lighthouse/CrUX run is required before claiming performance.
- **Mobile:** responsive shell and mobile screenshots exist; viewport metadata is present. No mobile usability audit of a public page exists because there is no public page.
- **Duplicates:** the mockup and prod share UI but different hosts; ensure canonical/noindex strategy before publishing both.
- **Auth/share pages:** share links are tokenized and should be `noindex`; ensure the share route does not leak into search.

## On-page assessment

- The login page's H1 "Every signal. One rail." is a brand line, not a keyword-bearing value proposition. It is fine for a login, wrong for a landing page.
- The Thai subcopy promises "leads", which is unsupported and weakens trust.
- There is no page targeting "social listening ไทย", "ติดตามเทรนด์", "ส่องโฆษณา Facebook", or "แผนคอนเทนต์".
- No FAQ, comparison, template, or glossary content exists.

## Search intent coverage

- **Informational:** no content.
- **Commercial investigation:** no comparison or alternatives pages.
- **Transactional:** no pricing or demo page.
- **Navigational:** brand search leads to the login; a prospect cannot learn what the product is.

## Priority fixes

1. Publish a public landing page on the primary domain or a marketing subdomain, with a clear H1 and a demo CTA.
2. Add `robots.txt`, `sitemap.xml`, and a canonical strategy; noindex auth/share/app routes.
3. Add structured data for the product and FAQ.
4. Publish 4 cornerstone pages (trend workflow, ad teardown, content plan, agency workflow).
5. Add Search Console and analytics before claiming any SEO result.
6. Decide the mockup host's indexing: demo indexable, app noindex.

## What cannot be claimed

- No keyword rankings, traffic, backlinks, domain authority, or Core Web Vitals were measured.
- No competitor SEO comparison was performed with a paid tool.
- No AI citation data exists.
- Do not present this audit as a full technical crawl; it is a surface and repository review.
