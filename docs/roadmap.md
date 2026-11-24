# TrendRail roadmap

Status snapshot: 21 November 2026. This document is the source of truth for delivery status and open
release gates. The [Product Brief](product-brief.md) defines the intended customer outcome; the
[architecture](architecture.md), [database](db.md), and [deployment guide](deploy.md) describe the
current implementation.

## Operating model

TrendRail collects data only after a user starts a request. Background workers can execute requested
jobs; they do not create collection schedules. There is no continuous monitoring, recurring brief,
or alert scheduler in the current product.

Check source availability against the [runtime registry](../apps/web/lib/data/sources.ts), the
[collector allowlist](../backend/collectors/registry.py), and observed provider results.

## What exists today

- The web app has Overview, items, ads, ideas, content planning, sources, keywords, analysis
  workbench, and settings. AI summaries, SWOT, content generation, and the content plan are
  available over collected items.
- The analysis workbench lets a user select library records, annotate a comparison, save a cited
  finding and a linked keyword, reopen a saved revision, download a versioned JSON copy, import one
  with a retried request ID, and export the selected table as CSV. Revisions are workspace scoped
  and a stale editor gets a conflict.
- Search Now supports YouTube, Google News, TikTok, Facebook Ads, and TikTok Ads. The picker shows
  only sources explicitly enabled in the workspace. TikTok and Facebook Ads also require a connected
  browser session. Provider coverage varies by query.
- The Python collector registry enables Google News and GDELT for dry-run collection. GDELT has
  returned HTTP 429. Google News is also available through Search Now; count it once when describing
  source coverage.
- The source catalog also contains planned, manual-only, and removed rows. Those rows are not active
  automated collectors.
- Customer-device collection is disabled. See [deployment notes](deploy.md#customer-device-agent).
- The offline research fixture shows partial coverage. Run
  `python scripts/run_research_pilot.py --case fixtures` to generate the Markdown and JSON under
  `data/reports/research/`.

## What is not ready

- The research pilot currently requires exactly three confirmed competitors. The
  [planner](../backend/research/planner.py) enforces that fixture assumption. The workbench needs to
  accept the competitors relevant to each question, including topic-only research.
- The workbench carries a finding into Ideas and saves observed or suggested keywords for a later
  manual search. Observed keywords must occur in a cited passage and suggested keywords need a
  rationale. Each saved revision carries the confirmed business profile at save time, so a later
  profile edit cannot change what the team acted on. It builds a rule-based business-action card
  with evidence, uncertainty, downside, practical steps and a success measure, and shows the open
  question when the evidence is insufficient. Suggestions only promote terms that occur in a cited
  passage, keep unknown metrics unknown, and show the sample size. An inbound CSV with a team's
  headings is mapped and previewed before any row is applied; duplicate links and unmapped columns
  are shown, and rows without a source link or quoted text stay as notes rather than evidence.
  Direct Google Sheets export remains later work.
- Real source coverage remains unverified. A trial Google News probe returned 14 results, mostly
  older listicles and redirect URLs. GDELT returned HTTP 429.
- Scheduled monitoring, recurring briefs, alerts, and notification delivery are not implemented.
- The last production health check observed on 21 November 2026 at 11:17 UTC reported the Node and
  Python workers offline with stale heartbeats. Recheck worker health before any production job
  pilot.

## Delivery order

### 1. Prove source coverage for one business question

For the Bangkok lunch-offer case, use the competitors the owner selects. Generalize the pilot's
fixed count while keeping request and page limits explicit. Verify a run with one competitor, a run
with more than three, and a topic-only run. For the comparison case, have a reviewer trace a price
or offer condition to the correct business, branch, and source passage. For the market question,
check the external signal against its own source. Record any gaps.

### 2. Ship a workbench for existing material

Build this slice on fixtures alongside the real-source coverage trial. First let a marketer select
items or ads, compare their messages and offers, annotate them, and save a cited finding. Next add
download and restore for one analysis revision, plus CSV export of the selected table. Use the
existing workspace, library, and export permissions. The
[workbench design](architecture.md#analysis-workbench) defines the data and file contracts.

Acceptance walk-through:

1. Select two fixture ads and save a finding and keyword with their supporting passages. Change one
   source record, then reopen the saved revision. Both original passages and the team's notes must
   still be readable.
2. Download that revision and import it as a copy into an authorized workspace. Follow the finding
   to both passages, compare the channel units and unknown dates, and verify that only the selected
   analysis was copied. Retry the same confirmation and check for one copy. A broken citation or
   unsupported file version must leave no partial analysis.
3. Export a filtered comparison, open it in Sheets, and verify the selected rows, Thai text, literal
   formula-like text, original URLs and chosen columns. A note excluded from the export must stay
   private. Check that a viewer without export rights cannot download either file and that an editor
   in another workspace cannot open the source analysis by ID.
4. Have two editors open the same revision. After the first saves, the second sees a conflict and
   retains their draft. After this workflow passes, connect a user-requested search to the same
   workbench and record the extra source outcomes and gaps.

### 3. Make recommendations reviewable

For media and ads, let the user take a finding into Ideas or save a keyword for a subsequent manual
search. Carry the channel, supporting examples, and reason along with it. Distinguish phrases
observed in the material from suggested terms. For a business action, show the evidence,
uncertainty, downside, practical steps, and success measure. When evidence is insufficient, show
which part of the question remains open.

### 4. Run the owner-confirmed pilot

Use a disposable pilot workspace and permitted sources. Have a reviewer compare the saved passages
with the original pages and decide whether the recommendation is useful. Record the source coverage,
elapsed time, cost where measurable, and the owner's decision. Do not enable paid calls without an
approved cap.

During the pilot, observe whether teams start with a spreadsheet of links or hand findings to
colleagues in Sheets. Repeated inbound work prioritizes CSV column mapping. Repeated outbound work
can justify a direct, on-demand Sheets export. Only prioritize local database storage if
participants need to edit analyses during disconnected sessions.

### Later: recurring intelligence

Consider opt-in weekly monitoring and alerts only after the manual workflow passes its coverage and
usefulness gates. Define schedules, deduplication, missed runs, delivery consent, and operational
ownership before implementation.

## Owner inputs needed for the next release gate

- Confirm the restaurant, market, competitors, topic, and question for the real coverage run.
- Approve which public pages and provider sessions may be used.
- Keep incremental provider spend at zero unless a specific budget is approved.
- Review whether an evidence-backed recommendation is useful before expanding the product scope.

Do not add sources, scheduled collection, external notifications, or new dependencies to solve a
hypothetical future need. Advance only when the current gate produces evidence of a real gap.
