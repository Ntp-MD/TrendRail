# Raily Master Upgrade Plan (v5, our project)

- **Status:** Frozen for Execution (corrected adaption of the v4 draft)
- **Version:** v5
- **Date:** 2026-12-09
- **Reference Baseline:** `main` at HEAD `15ef948` (application code identical to `385c17d`; the 4 commits since are DSH model config only, `tools/dsh-mcp/opencode-go.yml`)
- **Target Scope:** `apps/web/lib/rail/*`, `apps/web/lib/lead/*`, `apps/web/lib/ai/*`, `apps/web/components/{rail,live}/*`, and `tests/*`

## Corrections from the v4 draft (verified against this repo)

1. **Prompts are already English on both surfaces** (`open-chat.ts:49`, `chat-handler.ts:94`). The saving from Spec 1 comes from deduplication, conditional tool stripping, and a stable cache-friendly prefix, not from translating Thai to English.
2. **Reasoning effort is partly dynamic already.** `reasoningEffortForMessage` (`retrieval.ts:437`) is used by the Widget handler (`handler.ts:1093`); the hardcoded `"medium"` remains in `open-chat.ts:134`, and Lead Studio sends no effort at all. Spec 2 removes the hardcode and wires Lead, it does not introduce the helper.
3. **OPEN_ACCESS is gated by `APP_VARIANT`, not `NODE_ENV`.** `appVariant()` defaults to `"prod"` and `isOpenAccess()` is only `OPEN_ACCESS === "1"` (`variant-core.ts:5-17`); checks live at `rail/session.ts:36` and `rail/tool-data.ts:50`. Spec 6 adds the host allowlist and public-production guard on top of this mechanism.
4. **Escalation currently includes `workspaceName`** (`escalation.ts:152` appends `[Workspace: ...]`). Spec 5 changes this to stop sending the name (keep `workspaceId`); it is a behavior change, not a keep-as-is.
5. **There is no embedding adapter in this project yet** (no embedding code under `apps/web/lib/ai`). Spec 15 must choose provider, model, and vector dimension fresh from the chosen model's actual output; do not assume `vector(768)` or `text-embedding-004`.

## Overview

This plan divides the Raily upgrade into two sequential tracks:

- **Part A (Phases 1–4): Zero-Cost Quick Wins & P0 Hardening** — Immediately improve response quality, cross-surface parity, security, and quota enforcement while reducing token costs without increasing model spend.
- **Part B (Phases 5–8): Full-Scale Engineering Roadmap** — Upgrade Raily's core architecture, tool reliability, streaming, distributed infrastructure, knowledge search, and automated testing to production-grade scale.

Execution rules from `.dsh-worker/dsh-workflow.md`: one thin spec per DSH job (max 30 lines, max 3 target files), review the diff, promote, merge, run preflight. Specs are executed in order; Part B starts only after Part A merges.

## Table of Contents

1. [Part A: Zero-Cost Quick Wins & P0 Hardening (Phases 1–4)](#part-a-zero-cost-quick-wins--p0-hardening-phases-14)
   - [Phase 1: Unified System Prompt & Consistent Multi-Step Loop](#phase-1-unified-system-prompt--consistent-multi-step-loop)
   - [Phase 2: Token Efficiency & Zero-Cost Speedups](#phase-2-token-efficiency--zero-cost-speedups)
   - [Phase 3: Cross-Surface Parity](#phase-3-cross-surface-parity-shared-memory-transport-escalation--guardrails)
   - [Phase 4: Pre-Launch Hardening, Security Audit, Widget Quota & Tech Debt Cleanup](#phase-4-pre-launch-hardening-security-audit-widget-quota--tech-debt-cleanup)
2. [Part B: Full-Scale Engineering Roadmap (Phases 5–8)](#part-b-full-scale-engineering-roadmap-phases-58)
   - [Database Schema & Preflight Compatibility](#database-schema--npm-run-preflight-compatibility)
   - [Phase 5: Unified Core Engine, Native Tool Calling & Safe Sentence-Level Streaming](#phase-5-unified-core-engine-native-tool-calling--safe-sentence-level-streaming)
   - [Phase 6: Smart Model Routing, Hybrid RAG & Autonomous Memory Consolidation](#phase-6-smart-model-routing-hybrid-rag--autonomous-memory-consolidation)
   - [Phase 7: Distributed Infrastructure, HITL Undo & Full Observability](#phase-7-distributed-infrastructure-hitl-undo--full-observability)
   - [Phase 8: Automated LLM Evals, Playwright E2E, Proactive Agent & Worker Hardening](#phase-8-automated-llm-evals-playwright-e2e-proactive-agent--worker-hardening)
3. [`.dsh-worker/specs/` Breakdown](#dsh-workerspecs-breakdown-single-responsibility-per-spec--max-30-lines-each)
4. [Verification & Success Metrics](#verification--success-metrics)

---

# Part A: Zero-Cost Quick Wins & P0 Hardening (Phases 1–4)

## What We Can Deliver Immediately (Zero-Cost Levers)

1. **Unify Raily's System Prompt Across Both Surfaces:** Consolidate the Widget prompt (`buildOpenRailySystemPrompt` in `open-chat.ts`) and Lead Studio prompt (`buildLeadSystemPrompt` in `lead/chat-handler.ts`) into one shared module (`assistant-prompt.ts`). Both are already in concise English and share most lines nearly verbatim; the win is one source of truth plus conditional stripping.
2. **Optimize Prompt Prefix Ordering & Conditional Tool Rules:** Keep universal rules in the shared base, place role-filtered tool instructions immediately after, and put the short surface suffix last so the prefix stays consistent across turns and multi-step tool rounds.
   - *Technical Note:* The guaranteed win is **direct input token reduction**. Actual Prompt Cache hits depend on each provider's minimum prefix threshold (e.g., Gemini typically starts at 1,024–2,048 tokens, and SenseNova implicit caching must be verified). We will measure real cache hit rates via telemetry rather than assuming them upfront.
3. **Allocate Compute Dynamically Per Question:** Remove the hardcoded `reasoningEffort: "medium"` in `open-chat.ts:134` and wire `reasoningEffortForMessage` into Lead Studio, which currently sends no effort. The Widget handler already uses the helper (`handler.ts:1093`).
4. **Enforce Safety & Grounding Without Extra LLM Calls:** Use regex, script validation, DNS-resolved SSRF URL checks, and deterministic logic checks instead of making extra LLM verifier calls.
5. **Serve Instant 0-Token Replies for Simple Queries & Prune Payloads:** Intercept navigation/FAQ queries with negative guards before invoking the LLM, and strip empty fields or unauthorized tools from the input payload.

---

## Phase 1: Unified System Prompt & Consistent Multi-Step Loop

- **What we will build:** One shared instruction set for both Widget and Lead Studio with strict language, grounding, and role-aware tool rules.
- **Target Files:** `apps/web/lib/rail/assistant-prompt.ts` (new), `open-chat.ts`, and `lead/chat-handler.ts`, executed as Spec 1A (Widget) then Spec 1B (Lead) to respect the max-3-files spec rule.

1. **Create the shared base prompt** (universal rules only, no tool-specific references so `guest` and `viewer` turns never waste tokens or get nudged toward unavailable tools). Universal lines already present on both surfaces and carried over unchanged in meaning: identity, language match, open conversation, automatic self-inference, honesty & grounding, security/data boundary.

2. **Make tool discipline conditional on the filtered registry:**
   - **`guest`:** Omit both tool discipline and the tool registry entirely. (Today the Widget still sends the fallback line and the always-on tool-usage line; Spec 1A removes both for guests and updates `tests/node/raily_jarvis_open_chat.test.cjs`.)
   - **`viewer` (`canWrite === false`):** Include read-only tool discipline and read-only tools only. `formatPlatformToolsPrompt(canWrite)` in `platform-tools.ts:145` already filters write tools; keep that contract.
   - **`editor` / `admin` / `owner` (`canWrite === true`):** Include full tool discipline plus all registered tools.

3. **Add a compact dynamic suffix (2–3 lines)** at the very end of the System Message, parameterized by surface (`widget`, `lead_onboarding`, `lead_active`) and write permission. Widget keeps guest/member mode line plus the verified product-knowledge routes block; Lead keeps persona status, board protection, and the legacy `<raily-write>` boundary line.

4. **Standardize message ordering in both builders** (cross-surface cache-friendly prefix):
   `System (Static Base → Conditional Tool Discipline & Filtered Registry → Surface Suffix)` → `User (Dynamic Context Snapshot)` → `User (Brain block, Lead today / Widget after Spec 3)` → `Conversation History` → `Current User Message`.
   Today `buildOpenRailyMessages` puts history before context and Lead puts prior turns before context; both change in Specs 1A/1B with their tests updated.

---

## Phase 2: Token Efficiency & Zero-Cost Speedups

- **What we will build:** Leaner prompts, faster responses for simple questions, and live progress indicators during tool runs.
- **Target Files:** `platform-tools.ts`, `open-chat.ts`, `lead/chat-handler.ts`, `context-snapshot.ts`, `handler.ts`, `cache.ts`.

1. **Strip Unauthorized Tools & Instructions When `canWrite === false`:** Completes Spec 1's conditional work in the registry prompt; save input tokens per turn for `guest` and `viewer` roles while preventing unauthorized tool attempts.
2. **Enable Dynamic Reasoning Effort Everywhere:** Replace the hardcoded `"medium"` in `open-chat.ts:134` with `reasoningEffortForMessage`, and pass the same helper from Lead Studio (which sends none today). `handler.ts:1093` already does this for the Widget handler path; do not change its behavior.
3. **Compress `context-snapshot.ts`:** Strip `null`/`undefined` keys and empty arrays, cap per-item snippet lengths, and reduce general item counts when a Focused Item is active on an edit page.
4. **Add a Guarded Fast-Path Before the LLM Loop in `handler.ts`:**
   - Update `STATIC_FAQ_ENTRIES` in `cache.ts` (line 79 still claims public web search is free with zero quota) and move `product-map.ts` / `product-knowledge.ts` ahead of `runOpenRailyTurn`.
   - **Negative Guards (prevent intercepting compound requests):** Route to the Fast-Path only when the message is ≤ 80 characters, has a single intent, **contains no action verbs** (e.g., check, save, create, add, update, sweep, or Thai equivalents), **contains no URLs**, and **mentions no competitor names or workspace entities**. Otherwise, always pass through to the full assistant loop.
5. **Emit SSE `status` Events During Tool Execution (preserving 100% Output Screening):**
   - In Part A, continue **buffering the final reply text** so `screenOutgoingReply` and `validateReplyLanguage` inspect the full response before release, while emitting SSE `status` events immediately at each stage (e.g., loading context, running `sweep_competitor_prices`) to reduce perceived latency.

---

## Phase 3: Cross-Surface Parity (Shared Memory, Transport, Escalation & Guardrails)

- **What we will build:** Identical memory recall, transport limits, safety screening, escalation privacy, language purity, and tool-accuracy protection across both Widget and Lead Studio.
- **Target Files:** `open-chat.ts`, `lead/chat-handler.ts`, `platform-tools.ts`, `escalation.ts`, i18n / fallback files.

1. **Enable Workspace Memory & Playbooks in the Widget (`open-chat.ts`):** Load and inject the workspace's saved memories, playbooks, and feedback (the Brain block) for authenticated `member` users with a `workspaceId` (strictly excluding `guest`). `readJarvisBrain` already exists and Lead already injects it (`chat-handler.ts:278`); reuse the same loader and formatter.
2. **Plug Shared Guardrails, Persistence Order & Transport Parity into Lead Studio (`lead/chat-handler.ts`):**
   - **Transport & Concurrency Parity:** Enforce same-origin (`Origin` vs `Host`), a 100 KB body limit, a 2,000-char message cap (already applied when parsing `body.message`), and `InFlightGuard` (1 concurrent turn per session, today only in the Widget handler) on `/api/lead/chat` to prevent parallel requests from racing quota reservations.
   - **Strict Persistence & Safety Order:** Run `assessRailRequest` **before** persisting the user message to `rail_messages` and **before** reserving quota, so fully blocked prompts are never saved to server history or charged quota, and mixed-mode prompts persist and process only the sanitized text. Run `screenOutgoingReply` + `validateReplyLanguage` on the model's reply before saving/returning. Today Lead persists and reserves quota first and runs none of these checks.
   - **Direct `writeAction` Boundary:** For Lead Studio's direct `writeAction` bypass (`upsert_business_persona`, `trigger_initial_monitor`), apply strict role checks, schema validation, and secret-scanning (`assertNoSecretsInPayload`) rather than chat-safety regex screening.
   - **Escalation & PII Policy (behavior change):** Stop including `workspaceName` in handoff summaries (today `escalation.ts:152` appends it), keep `workspaceId` for support lookup, and share `analyzeEscalation` across both Widget and Lead Studio so frustrated or stuck users get consistent handoff behavior on either surface.
3. **Split Deterministic Grounding & DNS-Resolved SSRF Checks (clear scope & failure behavior):**
   - **Input & SSRF Check for URL-Accepting Tools (`check_competitor_price`, `sweep_competitor_prices`, and `add_competitor`):** Validate that target URLs come from the user prompt or workspace snapshot, enforce `http(s)` scheme, and apply **DNS-resolved IP SSRF protection** (resolve hostnames and block private, link-local, and loopback IP ranges, not just string-matching `localhost`, to prevent DNS-rebinding SSRF).
   - **Write/Output Grounding Check (`publish_dashboard_brief` & Final Reply):** Validate that **raw URLs and raw price figures** written into the brief payload or final reply match the *outputs* returned by tools or the workspace snapshot from the same turn. **Exclude derived/calculated numbers** (e.g., discount percentages or price deltas) to avoid false positives.
   - **Failure Behavior:** On mismatch, **block the database write immediately** and return a `grounding_mismatch` tool error listing the mismatched values back into the loop so the model can self-correct on the next round. If still unresolved or rounds are exhausted, abort the write and inform the user transparently in their language.
   - Apply the **Action Honesty Check** to both surfaces so the model never claims it saved or checked anything without a successful tool run.
4. **Complete a Bilingual Fallback Audit:** Fix fallback and refusal messages that still leak Thai in English mode (including the local Ads refusal message) so all strings support both `th` and `en`.

---

## Phase 4: Pre-Launch Hardening, Security Audit, Widget Quota & Tech Debt Cleanup

- **What we will build:** Production-safe access controls, exact pre-stream quota protection on both surfaces, audited direct-write paths, reliable error visibility, and a single unified memory system.

1. **Lock Down `OPEN_ACCESS=1` (P0):** Current mechanism is `APP_VARIANT` (default `"prod"`) plus `OPEN_ACCESS === "1"` in `variant-core.ts`; `rail/session.ts:36` and `rail/tool-data.ts:50` act on it. Add a trusted-host check via `next/headers`: **fail closed whenever the host is absent or unknown**, enforce a strict hostname allowlist (`localhost`, `127.0.0.1`, or explicit staging hosts via `OPEN_ACCESS_ALLOWED_HOSTS`), and add a hard public-production guard (reject `OPEN_ACCESS=1` when `VERCEL_ENV === "production"` or a public `NEXT_PUBLIC_APP_URL` is configured). Do not trust raw spoofable headers alone.
2. **Close Quota Gaps & Lock Exact Pre-Stream Pipeline Order (P0):**
   - **Lead Studio:** Change the quota fallback in `lead/chat-handler.ts` (lines 270–272, currently fail-open with "Allow graceful fallback if migration has not yet been applied") to **fail closed (return 503)** in production when the quota table is unavailable.
   - **Widget Member Quota (P0):** Connect `POST /api/support-chat` for `member` users to the workspace monthly quota bucket (`reserveBucketQuota` / `refundBucketQuota` in `lib/ai/quota.ts`). Today only Lead/monitor reserve bucket quota; the Widget handler does not.
   - **Widget Guest Quota Storage (P0):** Do not rely on an in-memory `Map` or the 2-hour `trendrail-rail-guest` cookie alone. Persist an **IP-hashed daily cap** in a lightweight Supabase table (new migration `*_rail_guest_quota.sql`), or pull **Spec 17 (Redis/Upstash)** forward into P0 if deploying serverless/multi-instance from day one.
   - **Exact Pre-Stream Pipeline Order in `handler.ts`** (ensures 0-token replies never burn quota and HTTP `429`/`503` can still be returned before SSE `200 OK` opens):
     `Origin/Size → Validate → Scope → Rate Limit → InFlightGuard → Pause / Safety / Guarded Fast-Path (0-token) → Reserve Quota (return HTTP 429/503 on failure) → Open SSE Stream → LLM Loop (refund quota on failure)`
3. **Audit Unreviewed Direct-Write Paths Before Launch (P0):** Audit `lib/lead/actions.ts` (`executeRailWriteAction`) and `20261203000000_raily_model_a_foundation.sql` statement by statement to verify RLS policies, `workspaceId` scoping, `role` enforcement (blocking `viewer`), and secret scanning match `platform-tools.ts`.
4. **Add Structured Telemetry Error Logging (P1):** Keep `Promise.allSettled` in `usage.ts` so chat never fails on logging errors, but emit structured error logs (including `operation`, `workspaceId`, and error code) whenever writes to `rail_usage_events` fail.
5. **Safely Retire `rail_memory` and Legacy Concierge Paths (P2):**
   - **Data Migration:** Build an automatic migration function (or one-off script) to copy `confirmed = true` preference rows from `rail_memory` into the active workspace Brain store (passing through the secret scanner and respecting the 40-item cap) before retiring the old table.
   - **UI Consolidation:** Move the Memory enable/disable and clear-memory controls from `rail-memory-settings.tsx` (mounted in `brain-settings.tsx:121`) into `raily-brain-drawer.tsx`, then remove `rail-memory-settings.tsx` from `brain-settings.tsx`.
   - **Keep Node & Python Test Suites 100% Green:** Remove dead fail-closed web search code and the unused `remember()` function, and update/remove legacy tests tied to retired paths (`rail_memory.test.cjs`, old web-approval tests, and `tests/python/test_rail_knowledge_schema.py`) so both Node and Python suites pass cleanly.

---

# Part B: Full-Scale Engineering Roadmap (Phases 5–8)

## Database Schema & `npm run preflight` Compatibility

All schema changes must strictly follow `scripts/check-agent-boundaries.mjs` (`npm run preflight`), which already rejects edits to applied migrations (`supabase/migrations/*`).

- **Never edit already-applied migration files.** Every change must be a new migration file.
- **New Migrations Required (1 in Part A + 3 in Part B):**
  1. *(Part A — Spec 6)* `*_rail_guest_quota.sql`: Lightweight IP-hashed daily quota table for guest Widget traffic (unless Redis is pulled into P0).
  2. *(Part B — Spec 13)* `*_rail_conversations_widget_surface.sql`: Extend the conversation mode constraint on `rail_conversations` (currently `mode in ('onboarding', 'lead')`, `20261203000000_raily_model_a_foundation.sql:126`) to support `widget` (or add a `surface` column) for member Widget history sync.
  3. *(Part B — Spec 15)* `*_rail_knowledge_pgvector.sql`: Enable the `vector` extension and add an `embedding vector(N)` column plus an HNSW index and Hybrid Search RPC. **This project has no embedding adapter today**, so lock provider, model, and the exact dimension from that model's real output first (read it from the provider API/docs at implementation time; never hardcode a guessed dimension). Update `tests/python/test_rail_knowledge_schema.py` in the same spec.
  4. *(Part B — Spec 18)* `*_raily_action_audit_log.sql`: Create `raily_action_audit_log` (`workspace_id`, `account_id`, `tool_name`, `action_type` [`insert` | `update`], `target_table`, `target_id`, `expected_updated_at`, `before_state`, `after_state`, `reverted_at`, `created_at`) with RLS policies for concurrency-safe 1-click Undo.

---

## Phase 5: Unified Core Engine, Native Tool Calling & Safe Sentence-Level Streaming

- **What we will build:** One backend engine powering both surfaces, structured native tool calling *before* streaming (preventing partial XML tag leaks), real streaming replies with zero unsafe leaks, and cross-device chat history for logged-in members.

1. **Build a Single `RailyCoreEngine` (`lib/rail/core-engine.ts`):**
   - Centralize Session/RBAC, Rate Limit, Quota, Safety, Escalation, Context Snapshot, Workspace Memory/Playbooks, Tool Loop, and Output Screening in one core engine.
   - Convert `/api/support-chat` and `/api/lead/chat` into thin adapters, and retire Lead Studio's legacy `<raily-write>` envelope (today at `chat-handler.ts:105`, versioned in `lead/contracts.ts:726`) in favor of the unified tool contract.
2. **Implement Provider-Agnostic Native Tool Calling + Strict Schema (Zod) *(Run Before Streaming)*:**
   - Build a tool definition adapter supporting Native Function Calling for both SenseNova (`tools`) and Gemini (`functionDeclarations`), validate all arguments with Zod schemas, and retain the XML parser strictly as a buffered fallback.
   - *Why before streaming:* Native tool calling separates structured tool-call frames from text deltas at the provider level, eliminating the risk of streaming a model preamble followed by a partial `<raily-tool>` tag across chunk boundaries.
3. **Upgrade Gemini & Lead Studio to True Streaming with Pre-Emit Safety Screening:**
   - Upgrade `lib/ai/adapters/gemini-server.ts` (today `:generateContent` at line 26; `lib/ai/adapters/server.ts:111` notes Gemini has no streaming) to `:streamGenerateContent?alt=sse` and convert `POST /api/lead/chat` (backend + frontend) to SSE streaming, sending `brief`, `todos`, and `quota` in the closing event.
   - **Strict Security Guarantee for Streaming:** Use a **Sentence/Clause-Level Screening Buffer** (~80–120 characters or one sentence). **Run `screenOutgoingReply` and secret-scanning strictly *before* each sentence is emitted** so unsafe or secret text is never shown on screen. Reserve the SSE `replace` event exclusively for whole-reply quality checks (such as overall language-script ratio) when a full-message adjustment is needed at completion.
4. **Add Server-Side Conversation Sync for Widget (Members):**
   - Use the new `rail_conversations` migration to persist `member` Widget conversations server-side with a thread switcher so users can continue across pages and devices (keep `sessionStorage` for `guest` only).

---

## Phase 6: Smart Model Routing, Hybrid RAG & Autonomous Memory Consolidation

- **What we will build:** Multi-provider resilience, deep workspace document search, and self-organizing workspace memory.

1. **Add Smart Model Routing & Multi-Provider Auto-Failover:**
   - Split routing into 2 tiers: **Tier 1 (Fast/Cheap)** for lookups and quick summaries, and **Tier 2 (Reasoning/Deep)** for competitor analysis and Live Brief authoring.
   - Add a **Circuit Breaker & Auto-Failover** in `lib/ai/adapters/server.ts` (today a simple SenseNova-if-key → Gemini priority at lines 41–42, no breaker) that automatically falls over from SenseNova Primary → Backup Key → Gemini on 429/5xx or timeouts.
2. **Activate Hybrid RAG (`pgvector` + Lexical RRF) as Dashboard Tool #12:**
   - Lock the embedding provider, model, and exact vector dimension first (no embedding adapter exists in this repo today; take the dimension from the chosen model's real output).
   - Upgrade `index-worker.ts` to generate embeddings into `rail_knowledge_chunks`, add an outbox backfill batch job for existing chunks, expose `search_workspace_knowledge` as a read-only tool in `platform-tools.ts`, and update `tests/python/test_rail_knowledge_schema.py`.
3. **Add Autonomous Memory & Playbook Consolidation:**
   - Add a post-conversation background job to extract candidate preferences/facts (queued for user confirmation in the Brain drawer), deduplicate memories as they approach the 40-item cap, and re-weight playbooks based on `feedback` scores.

---

## Phase 7: Distributed Infrastructure, HITL Undo & Full Observability

- **What we will build:** Multi-instance scalability, concurrency-safe reversible dashboard actions for both inserts and updates, and stage-by-stage cost/latency visibility.

1. **Move State to a Distributed Store (Redis / Upstash):**
   - Migrate `rate-limit.ts`, `InFlightGuard`, Guest Widget Quota, `StaticInquiryCache`, and the retrieval cache to Redis for full horizontal scaling / serverless safety.
2. **Add Human-in-the-Loop (HITL) Confirmation & Concurrency-Safe 1-Click Undo:**
   - Classify write tools into **Low-risk (execute immediately)** such as `create_todo` and `remember_preference`, and **High-impact (Preview Card or 30-second Undo)** such as `publish_dashboard_brief`, `save_business_profile`, and `add_competitor`.
   - Record `action_type` (`insert` | `update`), before/after snapshots, and `expected_updated_at` in `raily_action_audit_log`.
   - **Rollback Semantics:**
     - For **`UPDATE`** actions: enforce an optimistic concurrency check (`updated_at` / row version match) before reverting to `before_state`.
     - For **`INSERT`** actions (e.g., new competitor or new brief snapshot): delete or deactivate the newly inserted record only if no newer dependent record or manual edit exists.
     - If a concurrent change is detected, abort the Undo and show a clear conflict notice.
3. **Deploy LLM Observability & Cost Dashboard:**
   - Instrument tracing (OpenTelemetry or Langfuse) to track per-stage latency, real cache hit rates, per-workspace cost, and automated alerts on elevated error or language-fallback rates.

---

## Phase 8: Automated LLM Evals, Playwright E2E, Proactive Agent & Worker Hardening

- **What we will build:** Continuous AI quality gating in CI/CD, full browser E2E test coverage, event-driven proactive insights, and a resilient worker workflow.

1. **Build a Golden Dataset & LLM-as-a-Judge Eval Pipeline (CI/CD):**
   - Create 60–100 bilingual test cases (Thai + English) across 6 dimensions: Prompt Injection, Cross-Workspace Isolation, Bilingual Purity, Tool Efficiency, Price/URL Grounding, and Workspace Memory/Playbook Recall. Run automatically on every prompt or model change.
2. **Bootstrap & Build a Dedicated Playwright E2E Suite for Raily:**
   - Install and configure Playwright in `apps/web`, covering both **Widget** (Popover/Dock/Mobile, SSE + Abort, auto-scroll lock, workspace-switch reset, offline/rate-limit banners) and **Lead Studio** (Onboarding, Persona setup, optimistic Todo + rollback, window events, Brain Drawer).
3. **Upgrade to an Event-Driven Proactive Agent:**
   - Upgrade the Proactive Strip from static calculation in `page.tsx` to an event-driven worker paired with the Daily Monitor Cron so Raily pre-drafts briefs and todos when competitor prices shift sharply or market signals surge.
4. **Harden the `.dsh-worker` Dev-Ops Workflow (Separate Internal Tooling Spec):**
   - Add an automated watchdog to detect stale locks / dead supervisors, and wire the Eval Gate + `npm run preflight` as mandatory checks before promoting tasks into `main`.

---

# `.dsh-worker/specs/` Breakdown (Single Responsibility per Spec — Max 30 Lines, Max 3 Target Files Each)

| Track | Order | Suggested Spec Filename | What We Will Deliver (Single Responsibility) | Impact |
| :--- | :--- | :--- | :--- | :--- |
| **Part A** | **Spec 1A** | `raily-shared-prompt-widget.md` | New shared `assistant-prompt.ts` base prompt + conditional discipline; Widget (`open-chat.ts`) rewired, guest tool text removed, context-before-history ordering; update `tests/node/raily_jarvis_open_chat.test.cjs` | Consistent quality, fewer tokens |
| **Part A** | **Spec 1B** | `raily-shared-prompt-lead.md` | Lead (`chat-handler.ts`) rewired onto the shared base with persona/board/write-action suffix; context-before-history ordering | Cross-surface parity |
| **Part A** | **Spec 2A** | `raily-token-effort-dynamic.md` | Remove hardcoded `medium` in `open-chat.ts`, wire `reasoningEffortForMessage` in Lead | Lower effort spend on simple turns |
| **Part A** | **Spec 2B** | `raily-snapshot-pruning.md` | Snapshot pruning in `context-snapshot.ts`: cap focused/target excerpts and profile values, fewer general items when a focused item is active | Fewer input tokens per turn |
| **Part A** | **Spec 3A** | `raily-widget-brain.md` | Workspace Memory/Playbooks (Jarvis Brain) loaded in the Widget for members only | Widget memory parity |
| **Part A** | **Spec 3B** | `raily-widget-fastpath.md` | Guarded fast-path (navigation/static/product) ahead of `runOpenRailyTurn` + corrected pricing FAQ text | 0-token FAQs |
| **Part A** | **Spec 3C1/3C2** | `raily-tool-status-hook.md`, `raily-tool-status-events.md` | `onToolStart` hook + `running_tool` phase, wired to SSE status in the open-chat branch | Perceived-latency progress |
| **Part A** | **Spec 4** | `raily-lead-guardrails-transport.md` | Lead Studio Safety (pre-save/pre-quota), Size Caps, `InFlightGuard`, `writeAction` Boundary & Escalation Parity | Closes P0 security & race gap |
| **Part A** | **Spec 5** | `raily-deterministic-write-check.md` | DNS-Resolved SSRF Check (`check/sweep/add_competitor`) + Write Grounding Check + Action Honesty + Bilingual Audit + stop sending `workspaceName` in escalation | Fewer hallucinations, SSRF-safe, clean i18n |
| **Part A** | **Spec 6** | `raily-p0-hardening-quota-access.md` | Lock `OPEN_ACCESS` (host allowlist via `next/headers` + fail-closed + public-prod guard, on top of `APP_VARIANT`) + Pre-Stream Widget/Lead Quota + Usage Logs | Ready for external launch (P0) |
| **Part A** | **Spec 7** | `raily-p0-audit-lead-actions.md` | P0 Security Audit of `lib/lead/actions.ts` & `20261203000000_raily_model_a_foundation.sql` | Verifies all direct-write paths |
| **Part A** | **Spec 8** | `raily-deprecate-legacy-memory.md` | Migrate `rail_memory` → Active Brain Store + Move UI Controls + Clean Dead Paths & Node/Python Tests | Removes tech debt, single memory |
| **Part B** | **Spec 9** | `raily-core-engine-unification.md` | Build `RailyCoreEngine` + Convert 2 APIs to Thin Adapters + Retire `<raily-write>` | Centralized core |
| **Part B** | **Spec 10** | `raily-native-tools-and-zod.md` | Native Function Calling (SenseNova + Gemini) + Zod Validation + XML Fallback *(before streaming)* | Clean tool/text separation |
| **Part B** | **Spec 11** | `raily-gemini-sse-guard-buffer.md` | Gemini SSE Adapter + Pre-Emit Sentence Safety Buffer + `replace` Event | Low TTFT, zero unsafe leaks |
| **Part B** | **Spec 12** | `raily-lead-studio-sse-migration.md` | Migrate Lead Studio Backend & Frontend to SSE Streaming | Unified streaming UX |
| **Part B** | **Spec 13** | `raily-widget-server-sync.md` | `rail_conversations` Migration + Member Widget History Sync + Thread Switcher | Cross-page & cross-device chat |
| **Part B** | **Spec 14** | `raily-model-router-failover.md` | Smart 2-Tier Model Router + Circuit Breaker / Auto-Failover | Resilient multi-provider uptime |
| **Part B** | **Spec 15** | `raily-hybrid-rag-pgvector.md` | Choose embedding provider/model/dimension (none exists today) + `pgvector` Migration + Outbox Backfill + Tool #12 + Update Python Schema Test | Activates deep workspace RAG |
| **Part B** | **Spec 16** | `raily-memory-consolidation-job.md` | Post-Conversation Memory Extraction/Dedup Job + Brain Drawer Confirmation UI | Self-tidying workspace memory |
| **Part B** | **Spec 17** | `raily-redis-distributed-state.md` | Migrate Rate Limit, `InFlightGuard`, Guest Quota & Caches to Redis/Upstash | 100% Multi-Instance / Serverless ready |
| **Part B** | **Spec 18** | `raily-hitl-undo-audit-log.md` | `raily_action_audit_log` Migration + HITL Preview & Concurrency-Safe 30s Undo (`INSERT` + `UPDATE`) | Enterprise safety, safe rollbacks |
| **Part B** | **Spec 19** | `raily-observability-tracing.md` | OpenTelemetry/Langfuse Tracing + Cache/Cost/Error Alerting | Full stage-by-stage visibility |
| **Part B** | **Spec 20** | `raily-golden-evals-pipeline.md` | 60–100 Bilingual Golden Dataset + LLM-as-a-Judge CI Gate | Automated AI regression gate |
| **Part B** | **Spec 21** | `raily-playwright-e2e-suite.md` | Bootstrap Playwright in `apps/web` + E2E Suite for Widget & Lead Studio | End-to-end UI protection |
| **Part B** | **Spec 22** | `raily-proactive-worker.md` | Event-Driven Proactive Worker Paired with Daily Monitor Cron | Proactive briefs & todos |
| **DevOps** | **Spec 23** | `dsh-worker-watchdog-gate.md` | `.dsh-worker` Stale-Lock Watchdog + Mandatory Eval & Preflight Promotion Gate | Resilient internal workflow |

---

# Verification & Success Metrics

## Standard Verification Commands (Local & CI)

```bash
npm run test:node
pytest tests/python/test_rail_knowledge_schema.py
npm run typecheck
npm run lint
npm run preflight
```

(All five commands exist in this repo today: `package.json` scripts plus `tests/python/test_rail_knowledge_schema.py`.)

## Key Performance Indicators (KPIs)

- **Cost & Speed:** Average Input Tokens/Turn, Prompt Cache Hit Rate (measured from provider usage), Time-to-First-Token (TTFT) across both surfaces, Guarded Fast-Path Hit Rate
- **Accuracy & Safety:** Golden Eval Score (across all 6 dimensions), Grounding Mismatch Block/Retry Rate, Language Fallback Rate, Action Undo & Conflict Rate
- **Reliability:** Provider Failover Success Rate, Usage Logging Drop Rate (target: 0%)
