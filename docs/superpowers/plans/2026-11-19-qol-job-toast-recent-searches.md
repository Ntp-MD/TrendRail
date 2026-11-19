# QoL Plan — Job-Done Toast + Recent Searches

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two small user-facing QoL wins for TrendRail: (1) the job-done toast names the search, (2) Overview "Search Now" gets a recent-searches dropdown, with the recents state kept in sync and every new label localized.

**Architecture:** Part 1 improves the existing job-completion message via `lib/job-feedback.ts` and the `EN` map in `lib/i18n.ts`. Part 2 adds a client-side recents store (`lib/recent-searches.ts`) plus a `<details>` dropdown in `components/live/fetch-strip.tsx`, with small styles in `public/assets/css/component.css`. Part 3 closes the gaps found in the 2026-11-19 readiness audit: in-session state sync, Thai-first label, and an exact Thai toast assertion.

**Tech Stack:** Next.js App Router, TypeScript, Biome, Node fixtures (tests/node).

**Spec:** Owner picked QoL items #1 (job-done toast) and #3 (recent searches) in the session conversation; there is no separate design doc. This plan was revised on 2026-11-19 after a readiness audit of the already-delivered work.

## Status

- Task 1 — complete and verified on 2026-11-19.
- Task 2 — complete and verified on 2026-11-19.
- Task 3 — outstanding; this is the remaining work in this plan.

## Global Constraints

- Work on `main` only; all changes in the single working tree at the repo root.
- New UI copy is Thai-first, like the rest of the app: wrap new labels in `<T th="…"/>` and add the matching `EN` entry. English-only strings are limited to the existing "Keyword…" and "Sources" labels.
- Pure libs get node tests under `tests/node/` (pattern: `job_feedback.test.cjs`).
- No spec/test gap is allowed; every task ends with an independently passing check.
- Do not stage or commit unrelated owner changes; the working tree contains in-flight work from other tasks.
- Once all tasks pass, delete this plan file per `AGENTS.md`.

## Review Focus

1. Done `fetch` and `refresh_views` jobs with a keyword in the payload — the toast must carry the quoted keyword; with no keyword, an error, or another job kind it must keep the original copy. Covered by Task 1, tightened by Task 3.
2. SSR, blocked or full storage, corrupt JSON, invalid entries, more than ten entries, and duplicate or empty keywords — reads must return a sanitized list and never throw. Covered by Task 2.
3. A keyword submitted in the current session — it must appear at the top of the dropdown immediately, not only after a reload. Covered by Task 3.
4. Thai-first copy — the dropdown summary label must localize, and the Thai done-toast copy must be pinned exactly in the test. Covered by Task 3.
5. Mockup and read-only mode — the dropdown must never render when `preview` is true or the list is empty, and search must stay disabled. Covered by Task 2 through `mockup_contract`.

## Non-goals

- Localizing `formatRecentAge` output (Thai relative ages are the specified behavior).
- Changing the storage key, the ten-entry cap, or the mockup fixtures.
- Rewriting the recents store or the toast helper; Task 3 only tightens their callers and tests.

---

## Task 1: Job-done toast — name the search

**Files:**
- Modify: `apps/web/lib/job-feedback.ts` (`jobToast`)
- Modify: `apps/web/lib/i18n.ts` (`EN` map additions)
- Modify: `tests/node/job_feedback.test.cjs` (done-toast expectations)

**Interfaces:**
- Consumes: `FeedbackJob` (`payload.q` / `payload.keyword`).
- Produces: `jobToast(job, lang)` — done fetch/refresh_views messages include the keyword; signature unchanged.

Delivered approach: `jobToast` reads `keyword = (job.payload?.keyword ?? job.payload?.q ?? "").trim()`, keeps `originalJobToast` for the base copy, and returns `` `${original} '${keyword}'` `` only for a done, error-free fetch/refresh_views job with a keyword. The `EN` map reuses the existing base keys (`ค้นหาเสร็จแล้ว` → "Search finished", `รีเฟรชยอดวิวเสร็จแล้ว` → "View refresh finished"); no `{at}` template strings were added. Cancel, error, and collect copy are unchanged.

- [x] **Step 1: Update the tests.** `tests/node/job_feedback.test.cjs` now expects `"Search finished 'Nvidia'"` and `"View refresh finished 'Nvidia'"` for en, and asserts the Thai done-fetch toast contains `'Nvidia'`.
- [x] **Step 2: Run the failing test.** `node --test tests/node/job_feedback.test.cjs` failed against the old copy.
- [x] **Step 3: Implement the toast change.** Done as described above.
- [x] **Step 4: Run the tests.** `node --test tests/node/job_feedback.test.cjs` — PASS.
- [x] **Step 5: Full node sweep.** `node --test tests/node/*.test.cjs` — PASS.

## Task 2: Recent searches — dropdown on Overview Search Now

**Files:**
- Create: `apps/web/lib/recent-searches.ts`
- Create: `tests/node/recent_searches.test.cjs`
- Modify: `apps/web/components/live/fetch-strip.tsx`
- Modify: `apps/web/public/assets/css/component.css`

**Interfaces:**
- Produces (`apps/web/lib/recent-searches.ts`):
  - `type RecentSearch = { keyword: string; at: string }`
  - `readRecentSearches(store?: StorageLike | null): RecentSearch[]` — reads `trendrail-recent-searches`, validates entries, sorts by `at` desc, caps at 10; `[]` without storage or on parse error.
  - `recordRecentSearch(keyword: string, store?: StorageLike | null): RecentSearch[]` — trims, moves the same keyword to the top with a fresh `at`, returns the stored list; an empty keyword returns the read list without writing.
  - `formatRecentAge(at: string, now?: number): string` — Thai relative age with a one-minute floor.

Delivered approach: `StorageLike` plus a guarded `browserStorage()`; `readRecentSearches` filters on non-empty `keyword` and parseable `at`, sorts desc, slices to ten, and swallows parse errors; `recordRecentSearch` dedupes and best-effort writes. `FetchStrip` is a client component holding read-only recents state, with `detailsRef` and `keywordRef`; `fillRecent` closes the details and focuses the prefilled input. The dropdown renders only when `preview` is false and `recents` is non-empty.

- [x] **Step 1: Write the failing tests.** `tests/node/recent_searches.test.cjs` covers null storage, corrupt JSON, validation and sort order, duplicate move-to-top, the ten-entry cap, and the Thai age values.
- [x] **Step 2: Run the failing test.** `node --test tests/node/recent_searches.test.cjs` failed because the module did not exist.
- [x] **Step 3: Implement the lib.** Done with the signatures above.
- [x] **Step 4: Run the test.** PASS.
- [x] **Step 5: Fetch-strip dropdown.** Done, including `aria-label` on the details and `type="button"` on each recents button.
- [x] **Step 6: Styles.** `.recent-pop`, `.recent-list`, `.recent-item`, `.recent-kw`, `.recent-age` appended to `public/assets/css/component.css`, following `.src-pop` summary conventions.
- [x] **Step 7: Full node sweep.** `node --test tests/node/*.test.cjs` — PASS, including `mockup_contract`.

## Task 3: Close the audit gaps

**Files:**
- Modify: `apps/web/components/live/fetch-strip.tsx` (state, submit handler, summary label)
- Modify: `apps/web/lib/i18n.ts` (`EN` map)
- Modify: `tests/node/job_feedback.test.cjs` (exact Thai assertions)
- Create: `tests/node/fetch_strip_recents.test.cjs` (source contract for the dropdown)

**Interfaces:**
- Consumes: `recordRecentSearch(keyword: string, store?: StorageLike | null): RecentSearch[]` from `apps/web/lib/recent-searches.ts`; `T` from `@/components/i18n/language-provider`; `jobToast(job, lang)` from Task 1.
- Produces: a `handleSubmit` that syncs component state from `recordRecentSearch`, and the localized label key `ค้นหาล่าสุด` with its `EN` entry "Recent searches".

- [ ] **Step 1: Write the failing tests.**
  - Create `tests/node/fetch_strip_recents.test.cjs`. Follow the `mockup_contract` source-read pattern: read `apps/web/components/live/fetch-strip.tsx` with `fs.readFileSync` and assert with `assert.match` that the source contains `const [recents, setRecents] = useState`, `setRecents(recordRecentSearch(`, and `<T th="ค้นหาล่าสุด" />`.
  - In `tests/node/job_feedback.test.cjs`, add exact assertions: `jobToast(job({ kind: "fetch", status: "done" }), TH)` equals `"ค้นหาเสร็จแล้ว 'Nvidia'"`, and `jobToast(job({ kind: "refresh_views", status: "done" }), TH)` equals `"รีเฟรชยอดวิวเสร็จแล้ว 'Nvidia'"`. Keep the existing en and cancel/error assertions.
- [ ] **Step 2: Run the failing tests.**

  Run: `node --test tests/node/fetch_strip_recents.test.cjs tests/node/job_feedback.test.cjs`
  Expected: FAIL — the state setter, the wrapped label, and the exact Thai strings are not present yet.

- [ ] **Step 3: Implement the three changes.**
  - In `apps/web/components/live/fetch-strip.tsx`, change the state declaration to `const [recents, setRecents] = useState<RecentSearch[]>(() => readRecentSearches());` and make `handleSubmit` call `setRecents(recordRecentSearch(String(new FormData(event.currentTarget).get("q") ?? "")))`. Keep `fillRecent`, the `preview || recents.length === 0` guard, and the refs unchanged.
  - Replace the summary's `<span>Recent searches</span>` with `<span><T th="ค้นหาล่าสุด" /></span>`.
  - In `apps/web/lib/i18n.ts`, add `"ค้นหาล่าสุด": "Recent searches",` to the `EN` map near the existing fetch-strip entries.
- [ ] **Step 4: Run the focused tests.**

  Run: `node --test tests/node/fetch_strip_recents.test.cjs tests/node/job_feedback.test.cjs`
  Expected: PASS.

- [ ] **Step 5: Full verification.**

  Run: `node --test tests/node/*.test.cjs` (expect PASS), `npx tsc --noEmit -p apps/web/tsconfig.json`, Biome on the four touched source/test files, and `npm run audit:mockup`.

- [ ] **Step 6: Commit only this task's files.**

  Stage `apps/web/components/live/fetch-strip.tsx`, `apps/web/lib/i18n.ts`, `tests/node/job_feedback.test.cjs`, `tests/node/fetch_strip_recents.test.cjs`, and commit with `feat(qol): sync recents and localize dropdown label`. Do not stage unrelated working-tree changes; leave those to their owner.

- [ ] **Step 7: Delete this plan file** once every task above passes, per `AGENTS.md`.

---

## Verification

Baseline on 2026-11-19 for Tasks 1–2 (all green): `node --test tests/node/job_feedback.test.cjs tests/node/recent_searches.test.cjs tests/node/mockup_contract.test.cjs` — 23/23; `node --test tests/node/*.test.cjs` — 364/364; `npx tsc --noEmit -p apps/web/tsconfig.json` — pass; Biome on touched files — pass. `npm run audit:mockup` was not part of that baseline and is required in Task 3 Step 5.
