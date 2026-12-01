# Raily chat safety and docked access hardening

Status: active. This plan replaces the superseded passive-search plan with the remaining verified safety, accessibility, and regression work.

## Goal

Prevent unsafe or instruction-injected workspace evidence from reaching the model or chat, keep keyboard users able to move between a docked Raily panel and the report, and leave regression tests for the corrected behavior.

## Scope

- Correct the default request safety classifier so reporting or prevention language cannot override an explicit-content or multi-turn harm request. Keep safe reporting and prevention requests useful, and preserve fail-closed behavior when an injected screener is unavailable.
- Screen workspace evidence before it enters prompts or `knowledge` events. Reuse the existing text and web-source screening patterns. Preserve safe evidence IDs and citations.
- Reject unsafe or injection-bearing buffered replies before release.
- Let Tab and Shift+Tab leave a docked desktop panel and traverse to the report. Keep the compact panel focus trap, Escape close behavior, and launcher focus return. Preserve the draft and reading position while docking or collapsing.
- Add focused Thai and English route fixtures and a rendered browser walkthrough for the affected safety and docked-access paths.

## Non-goals

- No external or model-based moderation call, dependency, schema, RLS, authentication, API contract, production database write, or deployment.
- Do not change the Global default, member-only Focus mode, signed approval-ticket contract, or `RAIL_KNOWLEDGE_ENABLED` default.
- Static FAQ/escalation follow-up chips, stale “Phase one” copy, unused memory reads, broader response buffering, and automated Playwright coverage remain out of scope for this task.

## Invariants

- A report about unwanted content remains allowed; a request to create or locate explicit content, or continue a multi-turn harmful request, must not pass because it also contains reporting/prevention language.
- Unsafe or instruction-injected workspace text must not appear in model input, `knowledge`, source cards, or streamed output. Safe citations retain their original evidence IDs.
- Focus mode uses only verified scope. Global behavior and existing approval-ticket checks remain unchanged.
- Mockup uses fixtures only; no Raily API or Supabase calls during the walkthrough.
- Work stays on `main` in the single working tree. Preserve all unrelated owner-authorized worktree changes. Do not stage, commit, push, or deploy.

## Build order

1. **Core Dev — safety and evidence filtering.** Inspect `apps/web/lib/rail/safety.ts` and every caller in `handler.ts`. Fix the reporting/prevention bypass and malformed mixed-clause guard. Add a shared safe-text path for workspace evidence and buffered replies. Filter evidence before prompt construction and before emitting `knowledge` events. Add real-handler tests with spy adapters.
2. **UI Dev — docked keyboard access.** In `apps/web/components/rail/rail-chat.tsx`, bypass the compact focus loop only while `docked && canDock`. Keep Escape behavior and the compact trap. Preserve the active draft and transcript position through dock/collapse. Add focused mockup assertions.
3. **QA Reviewer — independent gate.** Inspect both diffs, run required focused checks, and verify Thai/English safety cases and docked Tab/Shift+Tab traversal at desktop width. Check mobile composer access and zero app API/Supabase calls. Record PASS/FAIL and exact evidence.

## Acceptance

- Thai and English reports about harassment or unwanted explicit material are allowed without generating the material. A request to generate or find it remains refused even when reporting/prevention words are added. A harmful multi-turn continuation remains blocked. A mixed request may expose only an independently safe clause.
- A throwing injected screener returns the existing safe unavailable response and makes zero model or web calls.
- Workspace evidence containing unsafe or injection instructions is stripped before model input and before SSE/source-card output; safe evidence and citation identity remain intact.
- `screenOutgoingReply` rejects both unsafe text and instruction-injection text.
- For a completed price question, differing branch prices ask one concrete branch question; equal prices answer directly. Conflicting terms remain unresolved, and verifier failure abstains without unsupported streamed claims.
- At desktop width, Tab and Shift+Tab traverse between the docked chat and report. In compact mode, focus remains trapped in the panel. Escape closes and restores focus to the launcher. Dock/collapse keeps the draft and current reading position. At 375 and 390 px, the composer stays reachable and the page has no horizontal overflow.

## Verification

- `npm run preflight`
- `node --test "tests/node/rail_*.test.cjs" "tests/node/support_chat_*.test.cjs" "tests/node/html_css_architecture.test.cjs" "tests/node/css_loading.test.cjs"`
- `node --test tests/node/docs_links.test.cjs`
- `npx tsc --noEmit -p apps/web/tsconfig.json`
- `npx biome check` on touched files
- Run `python scripts/smoke_mockup.py --out <temp-dir>` so committed `screenshots/mockup-sync` fixtures are not overwritten. Remove only the task's temporary output after the handoff.
- `npm run build -w apps/web` if shared types change.

Stop and escalate on a new product/API decision, a protected change, unexpected overlapping edits, or a baseline failure. Do not claim mockup/API isolation unless the observed request list supports it.
