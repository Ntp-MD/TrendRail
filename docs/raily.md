# Raily and Lead Studio

## Surfaces and API routes

TrendRail provides two connected AI workflows grounded in workspace evidence:

- **Raily floating chat widget:** Anchored at the bottom right across the dashboard shell, opening as a collapsible popover above its pill launcher on desktop and mobile (`apps/web/components/rail/`). The production widget sends `openChat: true` so Raily answers open-ended business questions, infers the current page and workspace context, and runs platform tools. It still falls back to the evidence-backed support pipeline for non-open requests and search approvals via `POST /api/support-chat` (`apps/web/lib/rail/handler.ts`) and `GET /api/rail/session`.
- **Live Brief and Lead Studio:** Embedded on Overview (`/live`), rendering the daily market/competitor brief snapshot, quick actions, and workspace todo list backed by `POST /api/lead/chat` and `GET/POST/PATCH /api/lead/todos` (`apps/web/lib/lead/`). Lead Studio chat supports structured `<raily-write>` envelopes (`raily-write-v1`) executed by `executeRailWriteAction()` with idempotency tracking, and displays platform tool runs returned with each reply.
- **Knowledge indexing endpoint:** `GET /api/rail/index` runs bounded outbox indexing (`processRailIndexBatch`) on `prod` when authenticated with `Authorization: Bearer <RAIL_INDEX_SECRET>`.

## Open Jarvis mode and platform tools

Both Raily surfaces share a Jarvis-style tool loop for workspace members:

- **Context snapshot (`apps/web/lib/rail/context-snapshot.ts`):** Loads a bounded snapshot of the active page filters, focused item, business profile, competitors, monitored prices, search profiles, counts, recent items, Live Brief, and pending todos. `extractContextTerms()` resolves shorthand references from the current turn, recent turns, and page state. Text is screened for prompt-injection lines and secret-like tokens before it enters a prompt.
- **Tool loop (`apps/web/lib/rail/jarvis-loop.ts`):** Accepts up to two `<raily-tool>{"tool":"name","args":{...}}</raily-tool>` calls per turn, executes them in parallel, feeds bounded JSON results back as untrusted data, and strips every tool tag before the answer reaches the UI. A second round may call one persistence tool after summarizing the results.
- **Platform tools (`apps/web/lib/rail/platform-tools.ts`):** `collect_market_signals`, `search_workspace_items`, `publish_dashboard_brief`, `check_competitor_price`, `add_competitor`, `create_todo`, and `save_business_profile`. Write tools are hidden from `viewer` roles, tool arguments and outputs are screened for secrets, and every tool has a timeout.
- **Dashboard feedback:** Tool runs emit `platform_tool` SSE events and a final `dashboard_sync` effect list. The floating widget and Lead Studio render the tool card with its summary and dashboard link, then call `router.refresh()` so the Overview board reflects the saved brief, todo, item, competitor, or profile without a manual reload.
- **Guest behavior:** Guest sessions still answer open conversation and product questions, but receive no workspace context or write tools. The legacy evidence, citation, and search-approval pipeline remains available for non-open requests.


## Session resolution and Open Access behavior

`resolveRailSession()` in `apps/web/lib/rail/session.ts` establishes identity and workspace scope on every request:

- **Open Access (`APP_VARIANT=prod` with `OPEN_ACCESS=1`):** Every visitor resolves to `mode: "member"` with `role: "owner"` against the shared owner workspace (`getOpenWorkspace()`). All visitors share the same workspace evidence, Lead Studio conversations and todos, and monthly AI quota pool. If the owner has no workspace record in Supabase, callers fall back to guest/public help or owner-id scope.
- **Optional Auth mode (`OPEN_ACCESS` unset):** Unauthenticated guests and signed-in accounts without an active workspace stay in `mode: "guest"` (public product help only, tracked by a short-lived `trendrail-rail-guest` cookie). Verified workspace members receive `owner`, `admin`, `editor`, or `viewer` access, where `viewer` accounts remain blocked from private workspace evidence.
- **Mockup (`APP_VARIANT=mockup`):** Returns deterministic sample state from `apps/web/lib/mock/previews.ts` without touching Supabase or external search/model APIs.

## Modes, retrieval, search approval, and quotas

- **Global vs Focus Workspace mode:** Global mode answers general product questions and public help. Focus Workspace mode lets verified members query permitted workspace evidence first before considering external search.
- **External search approval (`apps/web/lib/rail/search-approval.ts`):** When Focus mode detects an evidence gap solvable by public web search, it extracts sanitized public context (`extractPublicPersonaContext()` strips secrets and private business terms such as revenue, margin, unit cost, profit, payroll) and requires a short-lived server-signed approval ticket bound to the exact terms, question, account, workspace, and role. Missing, expired, modified, or declined approvals do not trigger external search.
- **Knowledge retrieval flags (`apps/web/lib/rail/knowledge-config.ts`):** Lexical/trigram retrieval (`rail_search_global_knowledge`, `rail_search_workspace_knowledge`, `rail_knowledge_documents`, `rail_knowledge_chunks`, `rail_memory`) is gated behind `RAIL_KNOWLEDGE_ENABLED=true` (off by default) with an optional deterministic account canary `RAIL_KNOWLEDGE_ROLLOUT_PERCENT` (`0..100`, default `100`; below `100` admits only `owner` and `admin`). Semantic embeddings and `pgvector` are not used in this phase. If knowledge retrieval or verification is unavailable, requests fall back to the baseline Rail pipeline and high-risk verifier failures abstain rather than emit unverified claims.
- **LLM routing and quotas:** Both Raily and Lead Studio route through the shared server LLM adapter (`AI_PROVIDER`: `"sensenova"` or `"gemini"`; non-streaming responses emit as one delta). SenseNova calls read `SENSENOVA_API_KEY` first and fail over to `SENSENOVA_BACKUP_API_KEY` on `401`, `402`, `403`, `429`, or `503`, with both keys redacted from errors. Monthly usage is reserved before calling the provider and refunded on failure via `apps/web/lib/ai/quota.ts`: user trial quota (`AI_MONTHLY_TRIAL_LIMIT`, default `20`) and workspace buckets `chat` (`AI_CHAT_MONTHLY_LIMIT`, default `150`) and `cron` (`AI_CRON_MONTHLY_LIMIT`, default `60`).

## Verification and evaluation gates

- `node --test tests/node/rail_evaluation.test.cjs` — runs the deterministic 60-case Thai and English golden-question suite (`tests/fixtures/rail/golden-questions.json`) offline using fixture adapters, asserting 100% scope isolation, at least 90% groundedness/citation precision, at least 80% complex workspace accuracy, and at most 10% unsupported claims.
- `node --test tests/node/rail_focus_mode.test.cjs` — verifies Focus mode scoping, approval ticket binding, and external query sanitization.
- `node --test tests/node/support_chat_hardening.test.cjs` — verifies safety boundaries, prompt injection resistance, and buffered response checks.
- `node --test tests/node/support_chat_phase1_route.test.cjs` — verifies open-chat context injection, guest tool isolation, and the intentional difference between the legacy evidence boundary and the Jarvis turn.
- `node --test tests/node/raily_jarvis_open_chat.test.cjs` — verifies tool-call parsing, context-term selection, untrusted-context screening, prompt shape, and the two-round tool loop.
- `node --test tests/node/sensenova_server.test.cjs` — verifies primary-to-backup key failover and secret redaction for both JSON and streaming SenseNova calls.
