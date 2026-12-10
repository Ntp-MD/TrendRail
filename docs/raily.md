# Raily Assistant

## Target role in the Master Plan

Under [docs/master-plan.md](master-plan.md), Raily is the single platform assistant across both product tiers:

- **Free No-Login Chat:** Answers Thai marketing questions immediately using the shared Central Consensus RAG and Thai Marketing Calendar, returning structured outputs with a Consensus Receipt and clickable source links, bounded by `guest-quota.ts`.
- **Workspace Command Center:** Unifies the existing Raily chat and Lead Studio workflows into one assistant identity with consistent Thai pronoun registers, combining Central Consensus RAG with Private Workspace RAG (brand files, competitor URLs, Business Persona, and Raily Brain memory) to drive briefs, to-dos, and Watchdog follow-up.

## Current implementation surfaces and API routes

The codebase currently exposes the building blocks that are being consolidated into the unified Raily experience:

- **Raily chat and session pipeline (`apps/web/components/rail/`, `apps/web/lib/rail/`):** Served via `POST /api/support-chat` (`apps/web/lib/rail/handler.ts`) and `GET /api/rail/session`. Production requests send `openChat: true` so Raily answers open-ended business questions, loads workspace context, and invokes platform tools, while preserving evidence-backed support, Consensus Receipts (`market-consensus.ts`), and guest quota enforcement (`guest-quota.ts`).
- **Lead Studio brain and to-dos (`apps/web/lib/lead/`):** Backed by `POST /api/lead/chat`, `GET/POST /api/lead/brain`, and `GET/POST/PATCH /api/lead/todos`. Structured `<raily-write>` envelopes (`raily-write-v1`) run via `executeRailWriteAction()` with idempotency tracking. Phase 2.4 merges this separate chat surface into unified Raily while retaining brain and to-do capabilities.
- **Knowledge indexing endpoint:** `GET /api/rail/index` runs bounded outbox indexing (`processRailIndexBatch`) on `prod` when authenticated with `Authorization: Bearer <RAIL_INDEX_SECRET>`.

## Open Jarvis mode and platform tools

Workspace members share a Jarvis-style tool loop across Raily surfaces:

- **Context snapshot (`apps/web/lib/rail/context-snapshot.ts`):** Loads a bounded snapshot of active filters, focused item, business profile, competitors, monitored prices, search profiles, counts, recent items, Live Brief, and pending to-dos. `extractContextTerms()` resolves shorthand references across recent turns. Text is screened for prompt-injection lines and secret-like tokens before entering a prompt.
- **Tool loop (`apps/web/lib/rail/tool-loop.ts`):** Accepts up to two `<raily-tool>{"tool":"name","args":{...}}</raily-tool>` calls per turn, runs them in parallel, feeds bounded JSON results back as untrusted data, and strips tool tags before rendering. A second round may call one persistence tool after summarizing results.
- **Platform tools (`apps/web/lib/rail/platform-tools.ts`):** `collect_market_signals`, `search_workspace_items`, `publish_dashboard_brief`, `check_competitor_price`, `add_competitor`, `create_todo`, and `save_business_profile`. Write tools are hidden from `viewer` roles, inputs and outputs are screened for secrets, and every tool has a timeout.
- **Live UI sync:** Tool runs emit `platform_tool` SSE events and a `dashboard_sync` effect list so the UI refreshes saved briefs, to-dos, competitors, or profiles without a manual reload.
- **Guest isolation:** Guest sessions receive no private workspace context or write tools.

## Session resolution, retrieval flags, and quotas

- **Session resolution (`apps/web/lib/rail/session.ts`):** In Open Access (`APP_VARIANT=prod` with `OPEN_ACCESS=1`), visitors resolve to the shared owner workspace (`getOpenWorkspace()`). When `OPEN_ACCESS` is unset, unauthenticated visitors remain in `mode: "guest"` (tracked by `trendrail-rail-guest` and `guest-quota.ts`) while verified members receive `owner`, `admin`, `editor`, or `viewer` access.
- **External search approval (`apps/web/lib/rail/search-approval.ts`):** Sanitizes private business metrics before constructing public search queries and requires a short-lived server-signed approval ticket bound to exact terms, question, account, workspace, and role.
- **Knowledge retrieval (`apps/web/lib/rail/knowledge-config.ts`):** Existing lexical/trigram retrieval (`rail_search_global_knowledge`, `rail_search_workspace_knowledge`, `rail_knowledge_documents`, `rail_knowledge_chunks`, `rail_memory`) is gated behind `RAIL_KNOWLEDGE_ENABLED=true`. Phase 1 extends this foundation with `pgvector` Hybrid Search, Zero-Auth `raw_signals`, and Consensus `central_knowledge_chunks`.
- **LLM routing and quotas:** Routes through the shared server adapter (`AI_PROVIDER`: `"sensenova"` or `"gemini"`) with primary-to-backup key failover and secret redaction. Usage is reserved before provider calls and refunded on failure via `apps/web/lib/ai/quota.ts`.

## Verification and evaluation gates

- `node --test tests/node/rail_evaluation.test.cjs` — runs the deterministic 60-case Thai and English golden-question suite (`tests/fixtures/rail/golden-questions.json`), asserting 100% scope isolation, at least 90% groundedness/citation precision, at least 80% complex workspace accuracy, and at most 10% unsupported claims.
- `node --test tests/node/rail_focus_mode.test.cjs` — verifies Focus mode scoping, approval ticket binding, and external query sanitization.
- `node --test tests/node/support_chat_hardening.test.cjs` — verifies safety boundaries, prompt-injection resistance, and buffered response checks.
- `node --test tests/node/support_chat_phase1_route.test.cjs` — verifies open-chat context injection, guest tool isolation, and legacy evidence boundaries.
- `node --test tests/node/raily_tool_loop_open_chat.test.cjs` — verifies tool-call parsing, untrusted-context screening, prompt shape, and the two-round tool loop.
- `node --test tests/node/sensenova_server.test.cjs` — verifies primary-to-backup key failover and secret redaction.
