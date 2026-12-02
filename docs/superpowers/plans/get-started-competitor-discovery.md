# Get Started and competitor discovery acceptance checklist

## First result

- [ ] A signed-in owner with workspace access can start a market check from the welcome screen in one click. Verify separately how a fresh account without a membership first gets workspace access.
- [ ] Reuse a complete business profile. Otherwise, offer separate fields for the offer, buyers, and market. Allow a general market search with the offer alone, and allow the user to exclude their own website.
- [ ] Show search results and an honest next step when sources are disabled, evidence is thin, or a search fails. A five-minute first result is a usability target to measure with a fresh account, not a measured result.
- [ ] Cover Thai and English, desktop and mobile, keyboard navigation, and read-only access.

## Which competitors qualify

- [ ] Suggest up to three businesses. Require affirmative service evidence tying the buyers to the area. A second page on the same normalized hostname may support a local match only when it describes the same offer and the local area is explicitly within the target. Exclude directory language and explicit area restrictions. Treat text matches as leads requiring owner judgment.
- [ ] Show the candidate name, matched dimensions, source excerpt and link, and date checked. Keep the candidate pending until a workspace member with permission confirms it. Reject duplicates, known competitors, and obvious directory, social and news hosts.
- [ ] Test direct match, wrong offer, wrong buyer, wrong market, generic topic, duplicate, no match, and a previously searched topic after reload. Mockup must use local fictional evidence and support a weak-evidence path.
- [ ] Before broad rollout, score the first three suggestions on at least 20 representative searches with independently labeled evidence. Target at least 90% precision among shown suggestions and at least one qualifying suggestion on 70% of cases with known discoverable matches. Count every unsupported result as a false positive. Report no-match cases and time to first result separately.

## Release limits

- Keep the existing Vercel search and Supabase records. No new schema, provider, scheduler, or external worker.
- Verify read-only Local Prod first, then the offline Mockup and automated fixtures. A fresh-account production run and the live relevance benchmark require approved test data and usable public search. The mockup cannot pass either gate.

## Local verification

- Local Prod health returned HTTP 200. An unsigned-in Overview request redirected to sign-in with HTTP 307. The authenticated first-run form and persistence were not exercised against production data.
- Mockup available locally at `/live?get-started=1`. The Thai desktop walkthrough exercised keyboard navigation, the welcome link, the weak-evidence state and the positive fixture. The English mobile walkthrough fit at 390 px, showed source text without horizontal overflow, and dismissed with Escape. Both exercised the mock states without calling search or Supabase.
- The standard mockup audit passed with 14 captures and no errors. The captures were removed after review. Web type-check, Biome and Git whitespace checks passed.
- The first same-website version passed 938 Node tests and skipped 1, with no failures.
- The current change remains local. With the stricter buyer-to-area evidence check, the ITOPPLUS case has no qualifying lead. The wider coverage and precision gates remain open.

## First live-search pilot — ITOPPLUS

The pilot tests one line of business: managed Google Ads for SMEs in Thailand. This is a working target based on public positioning, not a statement about the full ITOPPLUS customer base or service mix. [ITOPPLUS company overview](https://www.itopplus.com/about) · [ITOPPLUS Google Ads service](https://www.itopplus.com/services/google-ads)

- **Direct comparison — SME Jump.** Its Google Ads service page describes campaign management, reporting and service for SMEs, and lists its Bangkok office. It is the strongest manual match for this pilot. Thailand-wide service coverage and ITOPPLUS's internal segment priorities remain unverified. [SME Jump service](https://www.smejump.co.th/google-ads-service/)
- **Offer and buyer overlap — Meawbok8.** Its service page explicitly offers managed Google Ads for SMEs and e-commerce businesses. The pages checked did not establish the same geographic service coverage. [Meawbok8 service](https://meawbok8.com/google-ads/) · [Meawbok8 contact](https://meawbok8.com/contact/)
- **Offer and geography overlap — Primal.** Its own pages describe managed advertising for brands across Thailand. The service pages checked did not establish the same SME focus. [Primal services](https://www.primal.co.th/services/)

The TrendRail search provider returned six findings and zero qualified suggestions with the original query. The revised query explicitly asked for sellers or providers. It returned six findings and zero qualified suggestions in the measured run, with the provider round trip and local selection taking about 1.2 seconds. It surfaced more service pages, but their search excerpts lacked either buyer or geographic proof. An apparent match on LinkedIn was excluded because the source was a directory/social profile. ITOPPLUS's own domain was never eligible.

This pilot fails coverage on a case with a manually identified plausible match. It provides no precision estimate because the automation showed zero suggestions. If coverage work continues, try one bounded follow-up per promising domain for the missing dimension using first-party pages, then rerun this pilot before the broader 20-search benchmark. Keep the confirmation gate and never infer service coverage from language or a country-code domain alone.

Two exploratory site-scoped queries, for Meawbok8 and NerdOptimize, found more first-party pages but neither gave all three dimensions on one service page. A Bangkok query exposed an Exa directory result that matched all three terms. Added an explicit search-provider and library exclusion and checked it against a fixture. Future enrichment must preserve the source and passage for each dimension and distinguish an office address from the area a service covers.

## Independent review follow-up

The reviewer verified the welcome link and permission handling for accounts with an existing workspace, the first-run fields, and the saved-topic scope. The review reproduced directory language, geographic exclusions, and an own subdomain whose parent was still eligible. The follow-up change requires an affirmative supplier passage, checks for exclusions, and filters direct parent and child relationships around the stated website. The server uses this same rule before writing a confirmation. The regression fixtures cover those reported gaps. These checks do not establish real-world precision.

The current access rules admit the app owner or existing workspace members. A fresh account without workspace access cannot be declared ready for solo onboarding. Changing the signup or access policy is a separate protected decision. The reviewer saw the initial ITOPPLUS result before the same-website follow-up was implemented.

## Same-website evidence follow-up

After discovery, the runner may search the highest-priority eligible website for the missing evidence. Each follow-up uses the existing web provider. The same-host check, exact-offer check, two calls per question, and six calls per run apply. If the follow-up fails, the original brief is still available. The brief stores the two source URLs and the separate excerpts, and the server rechecks both before confirmation. This introduces no new database fields or background process.

The ITOPPLUS pilot found zero direct matches across the six initial findings, then found one candidate after one follow-up. Total provider and local matching time was about 2.1 seconds. PhuketSEO's nationwide page describes Google Ads across Thailand. Its local page describes the same service for Phuket SMEs, showing overlap with part of ITOPPLUS's pilot segment. This does not establish that PhuketSEO targets SMEs throughout the country. The app presents the lead for review. [Nationwide service](https://phuketseo.com/services/google-ads-thailand) · [Phuket service](https://phuketseo.com/services/google-ads)

English and Thai Mockup walkthroughs displayed both fictional excerpts and generated zero search or Supabase calls. The standard Mockup audit passed with 14 captures and no errors. Temporary captures were removed. Local Prod health returned 200 and unsigned Overview redirected with 307. No deployment or production data write was performed.

## Geographic confirmation follow-up

Independent review reproduced a false match that joined California SMEs with Thai enterprise service. It also reproduced double-counting a single source with an anchor in the second URL. The confirmation path now requires the same offer and a direct buyer-to-area relationship. The only explicit containment currently used is Phuket within Thailand. Address mentions alone do not qualify, and URL fragments do not create a second page. Local matches show their established area on the result and in the saved reason. [Tourism Authority of Thailand: Phuket](https://www.tourismthailand.org/Destinations/Provinces/phuket/350)

An intermediate run still returned PhuketSEO as a local match. Follow-up testing showed that it counted a passage mentioning a local service and a general SME example without directly tying the two together. The latest guard requires explicit text linking the buyer segment to the stated area in the service passage, even when a second page documents national coverage.

The rerun returned six initial findings and zero suggestions after two provider calls. PhuketSEO remains general market evidence. Regression tests reject the cross-market pairing, a local mention without a buyer-to-area link, an office-only mention and two links to the same physical page. They still accept an explicit offer to the target buyers in Phuket when the offer's national page supports the same service. The two-per-question and six-per-run limits are unchanged.

The full Node suite passed 939 tests and skipped 1, with no failures. The final focused Get Started, market and Mockup suites passed all 86 tests. The Mockup audit passed and its temporary screenshots were removed.
