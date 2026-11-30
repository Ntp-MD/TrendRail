# TrendRail Overview and competitor monitoring rework

Status: in progress. The offline Overview mockup is the active task. This plan records the product direction and rollout gates. The local team handoff is in `.team/01_spec.md`.

## Goal

Make Overview answer the owner's question: What changed since I last checked, why does it matter to my business, and what could I try next? TrendRail uses business context to choose questions and eligible sources. Owners can inspect the evidence and correct the focus without doing their own query setup.

## Product decisions

- Start with one public business link or a short description of what the business sells and where it sells. Reuse existing workspace context. Allow “I’m not sure” for audience, competitors, and marketing focus. Offer the short description route when a link cannot be read or attributed safely.
- Show an editable market summary with the business's position, customer context, and direction supported by the available evidence. Distinguish owner-confirmed details, public observations, and hypotheses. Suggest one or more relevant competitors with the specific overlap and source. Let the owner confirm, dismiss, or add a competitor or URL.
- Make “What’s new” the return entry point. Rank items by business relevance. Each item shows what happened, why it matters, a possible action, source evidence, and the dates that matter. Distinguish the event date, when TrendRail found it, when it last checked, and the member's read state. Store read state per account and workspace across devices.
- Keep existing Facebook Page and TikTok connectors, settings, history, and execution paths. Exclude them from the new automatic flow. Keep Meta Ad Library out of current coverage until an authorized route for Thai commercial ads is verified.
- Preserve existing browser-based search and view-count refresh. Treat their migration and legacy worker retirement as a later gate. Preserve Search Now, saved profiles, and Analysis for deeper work.

## Delivery order

### 1. Fixture-only Overview mockup

- On Overview, demonstrate a first-time owner starting from a link or short description, choosing “I’m not sure,” seeing where the business fits, and confirming one relevant competitor.
- Use a fictional competitor menu URL. Save it locally in the demo and set a first successful baseline of THB 99. After Check now, show a THB 99 to THB 119 change for the same lunch offer with old and new evidence, the original URL, the check time, and a suggested action.
- Demonstrate a return with a real change in the fixture, a successful unchanged check, and an incomplete check. An unchanged THB 119 must not create a new finding. A failed check must keep the last successful THB 119 visible. Opening the fixture evidence must make no network request.
- Reuse the existing Market Brief preview, design patterns, and fixture conventions. Verify the rendered journey in Thai and English on mobile and desktop. Run `npm run audit:mockup`, web typecheck, Node fixture tests, and touched-file Biome checks. Use Lighthouse as a supplementary check when available. Follow the [Mockup guide](../../mockup.md).

### 2. Manual pilot on Vercel and Supabase

- Extend the [market planner](../../../apps/web/lib/analysis/market-plan.ts) and [user-started checker](../../../apps/web/lib/analysis/check-market.ts) where their contracts fit. Google News and public YouTube videos provide leads. The owner can also supply or confirm competitor URLs. Web Search remains a separate path backed by Exa. The manual known-URL pilot can run without Exa, a crawler service, or a persistent browser.
- Define which sources can answer each question and how much coverage is enough. Prefer relevant fresh evidence before calling a provider. Return an explicit gap when a source is unsupported, unavailable, or skipped. Record why a source was selected and preserve the workspace permission boundary.
- Start with a public URL for a confirmed competitor. Validate the destination before fetching and after redirects. Read one identifiable field from accessible HTML, such as the public price of a named offer. Run only when the owner selects Check now.
- Store the comparable field, checked time, original URL, and supporting excerpt in Supabase. The first good observation sets the baseline. Compare only against a successful observation of the same competitor, page, and offer. Ignore unrelated page edits. Preserve the last good observation when the target or field cannot be read.
- Publish confirmed changes once. A complete, comparable check can report no material change. Incomplete coverage must stay visible and must not replace the last complete baseline. New competitors start with their own baseline.
- Before advancing, prove the new path works from the hosted app with both legacy workers stopped. Use known examples and verify evidence, channel choice, unchanged and failed checks, duplicate submits, and access from a different workspace. Compare with manual research on the same question and measure whether the owner reaches a correct decision with less reading.

### 3. Migrate and retire legacy workers

- Inventory the producers and consumers of browser-dependent fetch, queued collect, and view-count refresh jobs. Record the replacement for each retained capability and the disposition of queued or running work.
- Test job ownership while old and new runners coexist. A runner must not claim, reset, or finish another runner's jobs. Verify browser-based search and view-count refresh on the replacement runtime. Define how to restore dispatch if the switch fails.
- Retire the legacy Node and Python workers only after the retained paths and the new Overview flow pass with both workers stopped. Preserve channel configuration, historical evidence, and job history.

### 4. Qualify scheduled checks

- Use results from the manual pilot to choose eligible sources, cadence, timezone, budget, permissions, and pause controls. Decide notifications separately.
- Reuse the same check and evidence path. Demonstrate duplicate protection, recovery after failures, and source-level coverage reporting before enabling scheduled work.

## Tooling and rollout boundaries

- Use Marketing Skills for the interview and evaluation rubric. Use Mermaid when a sequence diagram helps the build handoff. Lighthouse supports mockup QA.
- The known-URL pilot adopts the compare-and-report behavior of ChangeDetection.io. SearXNG, Firecrawl, Crawl4AI, and Browser Use are candidates only if a measured coverage gap warrants additional infrastructure.
- The active work covers the local, offline mockup. Schema, RLS, auth, API contracts, dependencies, toolchain changes, production writes, and deployment require the applicable owner approval. Use the [repository instructions](../../../AGENTS.md) for verification and release.
