# AI Search Readiness

**Observed:** 2026-11-27. **Scope:** public surface, content structure, and machine-readable files. No AI citation monitoring was available.

## Finding

TrendRail is not readable or citable by AI answer engines today. The public surface is a login screen; there is no explanatory content, no `llms.txt`, no structured data, and no crawlable product narrative. The app's content is behind auth. AI systems can mention the brand only if they have seen it elsewhere; there is no evidence of citations.

## AEO/GEO checklist

- **Crawl access:** no `robots.txt`; no explicit policy for GPTBot, ClaudeBot, PerplexityBot, Google-Extended. Decide and publish.
- **`llms.txt`:** 404. Create a concise file listing the product, key pages, and canonical descriptions.
- **Answer-shaped content:** none. Publish pages that answer specific questions in the first 100 words, with a source and a date.
- **Entity clarity:** define TrendRail, its category, audience, and differences in one paragraph on the homepage and in structured data.
- **Citations:** every factual claim links to a primary source (product docs, public data, ad library link).
- **Freshness:** show "last updated" and the collection date on data examples.
- **Original data:** the strongest AI-citation asset is original Thai trend analysis with a transparent method; generic listicles will not be cited.
- **Structured data:** add `Organization`, `SoftwareApplication`, `FAQPage`, and `Article` for content.
- **Internal links:** connect question pages to the demo and to related evidence pages.
- **No cloaking:** do not serve different content to AI crawlers.

## Recommended machine-readable files

- `/robots.txt`: allow the marketing site; disallow `/live`, `/api`, `/share`, `/join`, `/login`; optionally allow `Google-Extended` for AI Overviews, decide on GPTBot/ClaudeBot/PerplexityBot based on strategy.
- `/sitemap.xml`: only public marketing URLs, with lastmod.
- `/llms.txt`: product summary, audience, key pages, pricing status, limitations, contact.
- `/llms-full.txt` (optional): full text of key pages for retrieval.

## Content formats that earn citations

- "What is X?" definitions with a clear one-sentence answer.
- "X vs Y" comparisons with a fair table/list and a date.
- "How to do X in Thailand" step-by-step guides with local sources.
- Original trend reports with a method and a date.
- Glossaries of Thai marketing terms.

## What not to do

- Do not stuff keywords into the login page.
- Do not publish AI-generated trend claims without a source.
- Do not create fake comparison pages or fake reviews.
- Do not block all AI crawlers and then expect citations.
- Do not claim "AI-powered" as the only differentiator; AI answers can summarize features.

## Measurement

- Set up a monthly manual check of 10 buyer questions in ChatGPT, Perplexity, Gemini, and Google AI Overviews; record whether TrendRail is mentioned, cited, or outranked.
- Track referral traffic from AI domains once analytics exists.
- Track branded search volume once Search Console exists.

## 90-day AI readiness target

- Publish 4 answer-shaped cornerstone pages with sources.
- Publish robots, sitemap, llms.txt, and structured data.
- Earn the first 3 AI citations from original Thai trend/ad teardowns (target, not forecast).
