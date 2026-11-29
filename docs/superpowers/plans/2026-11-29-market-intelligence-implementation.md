# Profile-Driven Market Intelligence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. This repository forbids worktrees, branch switching, and work outside the repo root (AGENTS.md). Work on `main` in the existing checkout.

**Status:** Implemented locally on 2026-11-29. The migration is not applied and nothing is committed or deployed.

**Goal:** Turn the saved business profile into a user-started, workspace-scoped market brief with bounded public searches, traceable evidence, and a return visit that compares runs.

**Architecture:** A pure planner turns the business profile and confirmed competitors into a small set of public questions. A pure executor runs those questions through the existing Collect adapters under a hard call budget and produces findings. The Overview server action claims one idempotent run, executes it, and stores the result in the local `market_brief_runs` table; the Overview UI renders the latest successful run for every member and the run control only for members with `collect.run`. Candidate decisions reuse the existing competitor registry so confirmations do not create a second source of truth.

**Tech Stack:** Next.js App Router server actions, TypeScript, Supabase/Postgres, Node built-in test runner, existing mocked local adapters.

**Spec:** [2026-11-29-profile-driven-market-intelligence.md](./2026-11-29-profile-driven-market-intelligence.md)

## Global Constraints

- Work only on `main` in `C:\Users\disda\Desktop\TrendRail`; never create or switch to a worktree or branch.
- Never write to the production database. The new migration is local only; do not apply it to production or run `supabase db push` against the production project.
- Never deploy or push. Do not commit unless the owner explicitly asks.
- Mockup is fixture-only: no Supabase, backend, or network calls. Local Prod uses the production database only with owner approval for writes.
- All outbound queries contain only public business terms. Goals, private notes, margins, customer lists, and account identifiers never leave the workspace.
- Keep workspace checks fail-closed. Run creation and candidate decisions require the stated permission; reading a brief never widens workspace scope.
- Use the existing adapters (`collectReachWeb`, `collectGnews`) and integration settings as the source of truth for enabled providers.
- Follow the existing CSS layering, parent-owned spacing, semantic HTML, explicit button types, and bilingual Thai/English copy rules.
- Do not add tables to Markdown files. Write plan and docs in English.
- No LLM planning in this plan. The deterministic planner is the first-release fallback allowed by the spec; model-assisted planning is a separate decision.

## Review Focus

- A repeated submit, retry, or second tab must reuse the claimed run and must not repeat a provider call.
- Private profile text must never appear in an outbound query, attempt record, or stored run payload.
- A permission loss or socket-level failure during a run must stop further calls and must not be reported as a successful empty check.
- A provider outage must remain "could not check", never "no change" and never "the competitor withdrew".
- A suggested candidate must be an identifiable business host, not a news page, directory, or a same-name business in another area; missing dates must stay distinct from retrieval time.

---

### Task 1: Add an optional market or service area to the business profile

**Files:**
- Modify: `apps/web/lib/ai/contracts.ts` (`BusinessProfile`, `isBusinessProfile`)
- Modify: `apps/web/app/live/(shell)/settings/business-profile.ts`
- Modify: `apps/web/app/live/(shell)/settings/actions.ts` (business profile form parsing)
- Modify: `apps/web/app/live/(shell)/settings/page.tsx` (summary and form)
- Modify: `apps/web/lib/mock/previews.ts` (`MOCK_BUSINESS_PROFILE`)
- Test: `tests/node/business_profile.test.cjs`

**Interfaces:**
- Produces: `BusinessProfile.market?: string | null`
- Produces: `validateBusinessProfile` accepts `market` and caps it at 200 characters.
- Consumes: existing `isBusinessProfile` contract used by storage, prompts, and tests.

- [ ] **Step 1: Add the failing validation test**

In `tests/node/business_profile.test.cjs`, add a test that asserts a profile with `market: "Thailand"` validates and returns the trimmed market, and a 201-character market fails. Also extend the settings-action test to assert the saved profile carries `market` from `FormData`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/business_profile.test.cjs`
Expected: FAIL because `market` is not in the input type, validator, or saved profile.

- [ ] **Step 3: Implement the field**

Add `market?: string | null` to `BusinessProfile` and accept it in `isBusinessProfile` only when it is a string or null. In `business-profile.ts`, add `market?: unknown`, trim it, enforce a 200-character limit alongside the existing long fields, and include it in the returned profile. In `settings/actions.ts`, pass `market: form.get("market")`. In `settings/page.tsx`, add a labeled input named `market` with `maxLength={200}` and show the saved value in the read-only summary. Set a fixture market in `MOCK_BUSINESS_PROFILE`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/business_profile.test.cjs`
Expected: PASS.

- [ ] **Step 5: Typecheck the touched web code**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: no errors.

---

### Task 2: Build the deterministic market plan

**Files:**
- Create: `apps/web/lib/analysis/market-plan.ts`
- Test: `tests/node/market_plan.test.cjs`

**Interfaces:**
- Produces: `MARKET_MAX_QUESTIONS = 4`, `MARKET_RUN_MAX_CALLS = 6`, `MARKET_QUESTION_MAX_CALLS = 2`
- Produces: `buildMarketPlan(input: { profile: BusinessProfile | null; competitors: Pick<CompetitorRecord, "name" | "confirmed">[]; enabled: ReadonlySet<string>; publicTopic?: string }): MarketPlan`
- Produces: `marketScopeKey(input: { profile: BusinessProfile | null; publicTopic?: string; enabled: ReadonlySet<string> }): string`
- Produces: `MarketPlan = { scopeKey: string; questions: MarketQuestion[]; gaps: string[] }`
- Produces: `MarketQuestion = { id: string; kind: "discovery" | "sector" | "competitor"; query: string; sources: Array<"web" | "gnews">; decision: string; missingFact: string }`
- Consumes: `BusinessProfile` from `@/lib/ai/contracts`.

Rules to implement:
- A trimmed `publicTopic` of 1–256 characters becomes the discovery query and takes precedence over profile products.
- Otherwise the discovery query joins `products`, `audience`, and `market` with single spaces.
- The sector query joins `products` and `market`; skip it when it duplicates the discovery query.
- Add one competitor question per confirmed competitor, in registry order, up to two.
- Discovery uses `["web"]` when enabled, otherwise `["gnews"]` when it is enabled and `market` matches the exported Thai-market pattern (the English word `thailand` plus the Thai spelling in one constant).
- Sector uses `["gnews"]` when it is enabled and the market matches, followed by `["web"]` when enabled.
- Competitor questions use `["web"]` when enabled, otherwise `["gnews"]` when it is enabled and the market matches.
- Goals affect `marketScopeKey` but never a query.
- Drop questions with no enabled source. Add a gap when no question can be formed, no source is enabled, the profile is incomplete, the market is unknown while Google News is enabled, or there are no confirmed competitors.

- [ ] **Step 1: Write the failing planner tests**

Create `tests/node/market_plan.test.cjs` with fixtures for a packaging supplier selling to hotels and a local appointment service. Assert that the two profiles produce different discovery queries; goals do not appear in any query; two confirmed competitors produce two competitor questions; a disabled `web` with no Thai market produces no questions and a source gap; a profile with five confirmed competitors never exceeds four questions.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/market_plan.test.cjs`
Expected: FAIL because `market-plan.ts` does not exist.

- [ ] **Step 3: Implement the planner**

Create the pure module with a stable exported `marketScopeKey` built from a deterministic hash of the normalized public fields, goals, public topic, and sorted enabled source ids. Keep question ids deterministic from kind, index, and normalized query. Do not import server-only or Supabase modules.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/market_plan.test.cjs`
Expected: PASS.

---

### Task 3: Execute the plan within a hard source budget

**Files:**
- Create: `apps/web/lib/analysis/market-run.ts`
- Test: `tests/node/market_run.test.cjs`

**Interfaces:**
- Produces: `runMarketPlan(input: { plan: MarketPlan; goals?: string[]; recentEvidence: MarketEvidence[]; authorize: () => Promise<void>; search: (source: "web" | "gnews", query: string) => Promise<MarketEvidence[]>; now?: () => Date }): Promise<MarketRun>`
- Produces: `MarketEvidence = { url: string; title: string; body: string; published: string; source: string; author?: string; observedAt: string }`
- Produces: `MarketAttempt = { questionId: string; source: string; query: string; outcome: "found" | "empty" | "failed"; at: string }`
- Produces: `MarketFinding = { id: string; questionId: string; kind: MarketQuestion["kind"]; title: string; body: string; why: string; url: string; source: string; author?: string; published: string; observedAt: string; matches: string[]; goalMatch: boolean; limitation: string }`
- Produces: `MarketRun = { questions: MarketQuestionRun[]; attempts: MarketAttempt[]; findings: MarketFinding[]; gaps: string[] }`
- Consumes: `MarketPlan`, `MarketQuestion`, and the three budget constants from Task 2.

Rules to implement:
- Start the run gaps with the plan gaps so the UI keeps coverage limits found during planning.
- Call `authorize()` before every provider call. If it rejects, record a gap, stop dispatching, and return the partial run.
- Never exceed six external calls or two calls for one question.
- Reuse an identical normalized query within the run instead of calling again.
- Before dispatching a question, reuse recent evidence that matches the question terms and is at most seven days old. A sufficient match produces zero calls.
- Normalize URLs by removing `utm_*`, `fbclid`, and `gclid` parameters but preserve product size and other meaningful parameters.
- Deduplicate findings by normalized URL plus title and body. Rank goal-matched findings first, then match count, then publication date, then stable URL order, and cap at six findings.
- Give each finding a stable id from the question id and normalized URL. Set `why` to the question’s decision text and truncate `body` to the display limit without dropping the stored source link.
- Compute `goalMatch` locally by segmenting `goals` and matching finding text. Goals are never added to a query or an attempt record; they only influence ordering and the stored workspace-scoped result.
- Record `limitation: "Publication date unknown"` when the source supplies no date. A failed source records `outcome: "failed"` and never becomes an empty success.
- When one source fails but another is enabled, continue within the same question budget.

- [ ] **Step 1: Write the failing executor tests**

Create `tests/node/market_run.test.cjs` with a spy adapter. Assert the six-call cap, the two-call per-question cap, identical-query reuse, zero calls when fresh evidence is sufficient, authorization checked before each call, partial results after a source failure, and tracking-token deduplication. Include one test where a denial after the first call leaves `attempts.length === 1`, and one where a goal-matched finding ranks first without any goal word in `attempts[].query`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/market_run.test.cjs`
Expected: FAIL because `market-run.ts` does not exist.

- [ ] **Step 3: Implement the executor**

Create the pure module. Reuse the Thai word segmentation approach already used by `marketEvidence` for term matching, but do not import server-only code. Make `now()` injectable; default to `new Date()`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/market_run.test.cjs`
Expected: PASS.

---

### Task 4: Persist the planned brief and wire the Overview action

**Files:**
- Modify: `supabase/migrations/20261129020000_market_brief_runs.sql` (add `scope_key` and its index; the migration is local and unapplied)
- Modify: `apps/web/lib/data/market-brief-runs.ts`
- Modify: `apps/web/lib/analysis/check-market.ts`
- Modify: `tests/node/market_brief_runs.test.cjs`
- Modify: `tests/node/market_brief.test.cjs`
- Modify: `tests/node/market_brief_migration.test.cjs`

**Interfaces:**
- Produces: `MarketBriefResult = { version: 2; status: "found" | "empty" | "failed" | "disabled" | "no-profile" | "running"; name: string; scopeKey: string; checkedAt: string; plan: { questions: MarketQuestion[]; gaps: string[] }; questions: MarketQuestionRun[]; attempts: MarketAttempt[]; findings: MarketFinding[]; gaps: string[] }`
- Produces: `readLatestMarketBriefRun(workspaceId: string): Promise<MarketBriefResult | null>`
- Changes: `beginMarketBriefRun(...)` returns `{ kind: "started"; runId: string }` on a fresh claim so comparison can exclude the current row.
- Changes: `checkMarketSources(workspace: string, publicTopic: string, requestKey: string): Promise<MarketBriefResult>`
- Consumes: `getBusinessProfile`, `readCompetitorsResult`, `getIntegrationSettings`, `buildMarketPlan`, `runMarketPlan`, and the existing idempotent run store.

Rules to implement:
- Build the plan from the saved profile, confirmed competitors, enabled sources, and the optional public topic.
- Pass the saved goals to the executor as one public-safe array for local ranking; they never enter a query.
- Map provider items to `MarketEvidence` with `url`, `title`, `body`, `published`, `source`, `author`, and the current run time as `observedAt`.
- Return `status: "no-profile"` with a gap and make zero provider calls when neither profile terms nor a public topic can form a question.
- Claim the run with the existing idempotency key before any provider call. Replay a stored result; report `"running"` for a concurrent claim.
- Persist `scope_key` as a top-level column and the full result as JSON. Do not persist private profile text in the request payload; store only the public topic.
- `readLatestMarketBriefRun` selects the latest `status = 'done'` row for the workspace and validates the version-2 payload before returning it; malformed rows are treated as absent.
- Keep the existing workspace and `collect.run` checks before the claim.
- The migration has not been applied. Edit it before first use; if a local database has already applied it, add a new migration instead of editing history.

- [ ] **Step 1: Extend the failing store and action tests**

In `tests/node/market_brief_runs.test.cjs`, assert the insert carries `scope_key` and that `readLatestMarketBriefRun` scopes by workspace and orders by `created_at desc`. In `tests/node/market_brief.test.cjs`, mock a profile, competitors, settings, and a search adapter; assert the action sends only public query text, never the goals, persists findings, replays the same key without a second search, and returns `no-profile` without claiming when the profile is empty. Extend the migration test for the new column and index.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/node/market_brief_runs.test.cjs tests/node/market_brief.test.cjs tests/node/market_brief_migration.test.cjs`
Expected: FAIL on the new result shape, `scope_key`, and latest-run read.

- [ ] **Step 3: Implement the data and action changes**

Update the migration and the run store, then rewrite `checkMarketSources` to compose the planner and executor. Compute `scopeKey` before claiming. Keep the existing request-key validation and authorization order. Use the latest completed run only for display in this task; comparison starts in Task 6.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/market_brief_runs.test.cjs tests/node/market_brief.test.cjs tests/node/market_brief_migration.test.cjs`
Expected: PASS.

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: no errors.

---

### Task 5: Render the baseline brief and extend the mockup walkthrough

**Files:**
- Create: `apps/web/components/live/market-brief-panel.tsx`
- Modify: `apps/web/components/live/market-check.tsx`
- Modify: `apps/web/components/live/market-brief-preview.tsx`
- Modify: `apps/web/app/live/(shell)/page.tsx`
- Modify: `apps/web/lib/mock/previews.ts`
- Test: `tests/node/market_brief_ui.test.cjs`
- Verify: `npm run audit:mockup`

**Interfaces:**
- Produces: `MarketBriefPanel({ result, plannedQuestions, th })` for the read-only findings and gaps view.
- Produces: `MarketCheck({ workspace, profile, competitors, latest, plannedQuestions, enabledSources, th })`.
- Consumes: `MarketBriefResult`, `MarketPlan`, and the latest run from Task 4.

Rules to implement:
- Any workspace member with access to Overview sees the latest successful brief, its checked date, and its source links.
- Only members with `collect.run` see the run control. While pending, the previous result stays visible.
- Show the profile summary (products, audience, market, goals) without the tone field.
- Show the planned business questions before the run and the findings grouped by question after it.
- Each finding shows what happened, why it matters for the stated question, the source link, the publication or observation date, any limitation, and a goal-match marker when `goalMatch` is true.
- Show coverage gaps with links to `/live/settings?section=business` and `/live/sources`.
- When no profile or public topic exists, show the business-profile link and no provider call.
- Add mockup fixtures for: first visit without a profile, packaging supplier with a dated opportunity, local service with a same-name business outside its area, a source outage, and a no-change return visit. Keep the mockup free of client calls and keep the `/live` audit text intact.
- Use semantic headings and an explicit `type` on every button. Do not add inline layout or spacing styles.

- [ ] **Step 1: Write the failing UI contract test**

Create `tests/node/market_brief_ui.test.cjs` that renders `MarketBriefPanel` with fixture findings using `react-dom/server` and asserts the title, why text, source link, date, limitation, settings gap link, and bilingual labels appear. Use the local TSX loader pattern from `tests/node/integration_ui.test.cjs` (`jsx: ts.JsxEmit.ReactJSX`). Also assert the panel renders an existing result while a run is pending.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/market_brief_ui.test.cjs`
Expected: FAIL because the panel does not exist.

- [ ] **Step 3: Implement the panel and wire Overview**

Extract the read-only view, update `MarketCheck` to render it with the action state seeded from `latest`, and load the latest run on the Overview page. Keep the run action’s workspace prop and the mockup branch unchanged.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/market_brief_ui.test.cjs`
Expected: PASS.

- [ ] **Step 5: Run the mockup audit**

Run: `npm run audit:mockup`
Expected: all checks pass with `errors=[]`.

---

### Task 6: Compare consecutive runs and show changes

**Files:**
- Create: `apps/web/lib/analysis/market-compare.ts`
- Modify: `apps/web/lib/data/market-brief-runs.ts` (`readPreviousMarketBriefRun`)
- Modify: `apps/web/lib/analysis/check-market.ts`
- Modify: `apps/web/components/live/market-brief-panel.tsx`
- Modify: `apps/web/components/live/market-check.tsx`
- Test: `tests/node/market_compare.test.cjs`
- Modify: `tests/node/market_brief.test.cjs`

**Interfaces:**
- Produces: `compareMarketRuns(previous: MarketFinding[] | null, current: MarketFinding[]): MarketComparison`
- Produces: `MarketComparison = { baseline: boolean; changes: Array<{ kind: "new" | "updated" | "unchanged"; findingId: string; previousFindingId?: string }> }`
- Produces: `readPreviousMarketBriefRun(workspaceId: string, scopeKey: string, currentRunId: string): Promise<MarketBriefResult | null>`
- Adds optional `comparison?: MarketComparison` to `MarketBriefResult`.

Rules to implement:
- Compare only runs with the same `scope_key`. A changed profile, market, goals, public topic, or enabled-source set passes `null` as the previous run and starts a new baseline.
- Match findings by normalized URL. Same title and body is unchanged; a changed title or body is updated; a URL absent from the previous run is new.
- Two identical successful runs report zero new and zero updated findings.
- A missing or failed source never produces a change.
- The UI labels new and updated findings and shows the exact no-change sentence when nothing changed.

- [ ] **Step 1: Write the failing comparison tests**

Create `tests/node/market_compare.test.cjs` with identical runs, one changed body, one new URL, and a null previous run. Assert `baseline` is true only for the null previous run and that changes are keyed by finding id. Extend the action test to assert the previous comparable run is read once and the comparison is stored.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/market_compare.test.cjs`
Expected: FAIL because the comparator and previous-run read do not exist.

- [ ] **Step 3: Implement the comparator and wire it**

Add the pure comparator, the workspace-scoped previous-run read, and the action call order: read the previous comparable run after claiming, compare before finishing, and persist the comparison. Render the labels and summary in the panel.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/market_compare.test.cjs tests/node/market_brief.test.cjs`
Expected: PASS.

---

### Task 7: Derive candidate competitors from discovery findings

**Files:**
- Create: `apps/web/lib/analysis/market-candidates.ts`
- Test: `tests/node/market_candidates.test.cjs`

**Interfaces:**
- Produces: `MarketCandidate = { key: string; name: string; url: string; reason: string; findingId: string }`
- Produces: `discoverMarketCandidates(input: { plan: MarketPlan; run: MarketRun; knownUrls?: string[] }): MarketCandidate[]`
- Produces: exported `CANDIDATE_SKIP_HOSTS` for the news, social, and directory hosts the first release refuses to suggest.
- Consumes: the plan question kinds and findings produced by Tasks 2 and 3.

Rules to implement:
- Consider only findings whose question kind is `discovery`.
- Parse the URL and require `http:` or `https:`. Lowercase the hostname and strip a leading `www.`.
- Skip known non-business hosts such as news aggregators, social networks, video platforms, encyclopedias, and review directories. Keep the list in one exported constant.
- Skip hosts already present in the confirmed competitor URLs passed as `knownUrls`.
- Use the hostname as the candidate key, deduplicate by it, and keep the finding with the most matched terms.
- Skip hostnames longer than 200 characters so the decision key fits its database constraint.
- Use the trimmed `author` as the display name when it is 1–120 characters and not just the hostname; otherwise use the hostname.
- Set `reason` to the matched public terms plus a statement that the suggestion came from a public discovery result.
- Return no candidates when the discovery question ran only through Google News; the panel shows the web-source gap instead.
- Cap the suggestions at six.

- [ ] **Step 1: Write the failing candidate tests**

Create `tests/node/market_candidates.test.cjs`. Assert two tracking variants of one domain produce one candidate; a skip-listed host produces none; a finding from a sector or competitor question is ignored; a known competitor URL is ignored; the display name falls back to the hostname; and more than six domains produce six candidates.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/market_candidates.test.cjs`
Expected: FAIL because `market-candidates.ts` does not exist.

- [ ] **Step 3: Implement the pure candidate derivation**

Create the module with no server-only imports. Do not call the provider or the database.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/market_candidates.test.cjs`
Expected: PASS.

---

### Task 8: Record confirm and dismiss decisions for suggested candidates

**Files:**
- Create: `apps/web/lib/data/market-decisions.ts`
- Create: `apps/web/lib/analysis/market-decision.ts`
- Modify: `apps/web/components/live/market-brief-panel.tsx`
- Modify: `apps/web/app/live/(shell)/page.tsx`
- Test: `tests/node/market_decisions.test.cjs`

**Interfaces:**
- Produces: `readMarketCandidateDecisions(workspaceId: string): Promise<Map<string, "confirmed" | "dismissed">>`
- Produces: `setMarketCandidateDecision(input: { workspaceId: string; candidateKey: string; name: string; url: string; decision: "confirmed" | "dismissed"; competitorId?: string | null; actorId?: string | null }): Promise<void>`
- Produces: server action `decideMarketCandidate(workspace: string, findingId: string, decision: "confirmed" | "dismissed")`.
- Consumes: `discoverMarketCandidates`, the latest `MarketBriefResult`, the existing `competitors` registry, and the `market_candidate_decisions` table from `20261129020000_market_brief_runs.sql`.

Rules to implement:
- Re-derive the candidate on the server from the latest run and `findingId`; never trust a client-supplied name, URL, or candidate key.
- Reject a finding that is not in the active workspace’s latest run.
- Confirming finds the competitor by workspace and normalized name, inserts it when missing, sets `confirmed = true`, and records the decision with the competitor id. Dismissing records a null `competitor_id`.
- Require `items.manage` and the submitted workspace in the action.
- Make the decision idempotent on `(workspace_id, candidate_key)`; a repeated click keeps one row.
- Hide candidates that already have any decision; confirmed ones appear through the existing competitor list.
- Keep the migration local; tests use a fake database and never touch production.

- [ ] **Step 1: Write the failing decision tests**

Create `tests/node/market_decisions.test.cjs` with a fake Supabase client and a latest-run fixture. Assert confirm creates or updates the competitor, links its id, and upserts one decision; dismiss stores a null link; a second identical call does not add a row; a foreign finding id is rejected before any write; a denied permission makes no write; and reads return only the active workspace map.

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test tests/node/market_decisions.test.cjs`
Expected: FAIL because the decision modules do not exist.

- [ ] **Step 3: Implement the data module, action, and controls**

Add the data module and server action, then render confirm and dismiss buttons on each suggested candidate. Use one explicit `type="submit"` per control and show the overlap reason beside it. Do not render the controls for a member without `items.manage`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/market_decisions.test.cjs`
Expected: PASS.

---

### Task 9: Verify the whole feature and update the operating docs

**Files:**
- Modify: `docs/architecture.md` (add a Market intelligence subsection after the Analysis workbench sections)
- Modify: `docs/superpowers/plans/2026-11-29-profile-driven-market-intelligence.md` only to mark the implemented local scope and remaining pilot decision
- Verify: touched tests, typecheck, mockup audit, relative links

- [ ] **Step 1: Run the focused suites**

Run: `node --test tests/node/market_plan.test.cjs tests/node/market_run.test.cjs tests/node/market_candidates.test.cjs tests/node/market_brief_runs.test.cjs tests/node/market_brief_migration.test.cjs tests/node/market_compare.test.cjs tests/node/market_decisions.test.cjs tests/node/market_brief_ui.test.cjs tests/node/business_profile.test.cjs`
Expected: PASS.

- [ ] **Step 2: Run the full web checks**

Run: `node --test tests/node/*.test.cjs`
Expected: PASS, with only the existing skip.

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: no errors.

Run: `npm run audit:mockup`
Expected: all routes pass with `errors=[]`.

- [ ] **Step 3: Check touched files with Biome**

Run: `npx biome check <touched files>`
Expected: no diffs or errors.

- [ ] **Step 4: Update the docs**

Describe the local baseline, the deterministic planner and budget, the run history contract, the comparison scope rule, and the remaining owner decisions: applying the migration locally, validating against a local database, and deciding whether to pilot recurring monitoring. Keep every relative link resolvable.

- [ ] **Step 5: Report the handoff**

Report what changed, exact commands and results, owner actions needed (apply the local migration before manual Database testing, decide on the pilot), and deferred items. Do not commit or deploy.

---

## Explicit Non-Goals

- Model-assisted question planning, entity extraction beyond hostname-based candidate suggestions, and opportunity claims beyond a goal-match marker.
- Background or scheduled collection; the run button stays the only trigger.
- Production rollout, applying the migration to production, and deployment.
- Notification channels, cadence, cost ceilings, and recurring-monitoring decisions.
- Reworking the existing Analysis workbench; findings may link to existing evidence pages later but no new Analysis contract is added here.
