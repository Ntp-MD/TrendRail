# Raily private answers in prod with one shared AI provider — design

## Intent

The owner wants Raily to read and answer from the signed-in account's own database records in local prod and deployed prod. Mockup must stay blocked from private database data and keep using fixtures. Raily's model calls must use the same provider selection as the rest of prod, not a hardcoded provider.

Approach A was chosen: reuse the existing knowledge runtime, readers, RPC and provider router instead of building a second private path.

## Goals

- In prod variants, a verified member can ask about their own workspace records and account plan/quota and receive an answer grounded in scoped evidence.
- The answer never crosses account or workspace boundaries. Guests and signed-in users without an active workspace keep public help only.
- Mockup keeps the existing boundary reply for private questions and makes zero Supabase or API calls. Its showcase data stays fictional.
- Raily's chat, public-search decision and verifier calls go through the same server LLM router used by the other prod AI features.
- When the active provider has no streaming adapter, Raily still works by buffering one complete reply.

## Non-goals

- No new schema, migration, RLS or API contract changes.
- No cross-workspace or cross-account reads.
- Internal document retrieval and cross-chat workspace memory stay deferred; the owner's request names database records for the logged-in account, not a new document or memory feature.
- No change to guest access, rate limits, safety screening, escalation or the goals/prediction boundary.
- No deployment or production write without separate owner approval.

## Constraints

- Work stays on `main` in the single working tree, as `AGENTS.md` requires. No branch or worktree.
- Mockup is fixture-only. Every feature change still needs a mockup fixture and an `npm run audit:mockup` pass.
- `apps/web/app/api/support-chat/route.ts` serves only `APP_VARIANT=prod`; keep that boundary.
- `resolveRailSession()` already returns verified `accountId`, `workspaceId` and role. Reuse it; do not trust client-supplied scope.
- `railKnowledgeEnabled()` defaults to false. The owner sets `RAIL_KNOWLEDGE_ENABLED=true` where private answers are wanted.
- Existing role rule stays: a viewer does not get private tools. This is our call to preserve the current permission model.
- One source of truth per fact: reuse `apps/web/lib/ai/adapters/server.ts` for provider choice. No new dependency.

## Approaches

- **A — reuse runtime and router (chosen).** Enable the existing knowledge runtime for eligible prod members, keep the Stage 6 boundary for everyone else, and dispatch model calls through the shared server LLM router. Smallest change; uses shipped scope checks and readers. Cost: a small router wrapper and a buffered fallback for Gemini.
- **B — new readers in the handler.** Rejected. It would duplicate scope, evidence and citation logic that already exists in `lib/rail/readers.ts`, `knowledge-rpc.ts` and the runtime.
- **C — separate private assistant surface.** Rejected. The owner asked for Raily itself to answer, not a second chat product.

## Decisions

- Eligibility for a private answer: `appVariant() === "prod"`, `railKnowledgeEnabled({ accountId, role })` is true, session mode is `member`, and `workspaceId` is present. Otherwise Stage 6 returns the existing boundary reply.
- The private path calls `createRailKnowledgeRuntime().prepare()` with the verified scope, then feeds its evidence into the answer prompt and verifier with the real scope. Workspace names stay out of model prompts, as they are today.
- Evidence citations and source cards show only evidence returned for the active workspace. A retrieval failure yields an honest gap, not a guess.
- Provider unification: add a provider-agnostic streaming entry point to `apps/web/lib/ai/adapters/server.ts`. SenseNova keeps token streaming. Gemini, which has no streaming adapter, is called once and emitted as a single delta; usage accounting falls back to zero for that path. Raily's handler, public-search decision and verifier take router call signatures instead of the SenseNova-specific type.
- Mockup update: add a fixture scenario showing a signed-in member asking about own records, answered from fictional fixture data, plus the existing blocked-private scenario for guests. The mockup must not read a database.
- Flag stays off by default. Turning it on in local prod or deployed prod is an owner action, not a code default.

## Builder-check resolutions

- **Viewers stay blocked.** Eligibility also requires `role !== "viewer"`. A viewer gets the existing boundary reply, even when `RAIL_KNOWLEDGE_ENABLED=true` and rollout is 100. The runtime already strips tools for viewers; the handler gate must stop before any private evidence reaches the prompt.
- **Private turns replace the web path.** When private evidence is used, Stage 7 is skipped: zero web calls, zero public source cards. Public questions keep the current single-lookup rule.
- **Private answers buffer, verify and abstain like web answers.** Emit `tool_result`, `knowledge`, `verification` and `citations` events. If scoped evidence is empty or verification fails, give a short honest gap and no answer. `memoryEvidence` and `remember()` are excluded entirely; cross-chat memory stays deferred.
- **Plan and quota use existing scoped readers.** Workspace facts come from `readWorkspaceFacts()` and account quota from the existing quota reader in `lib/ai/quota.ts`. No new API contract. If a needed value is unavailable, the answer says so rather than guessing.
- **Mockup reuses the existing fixture scenarios.** The member `knowledge` scenario already shows a fictional private answer from fixtures with evidence, citations and verification; the blocked-private scenario stays for guests. Controls switch between them. No new fixture state is needed, and the mockup still makes zero backend calls.
- **Workspace-name privacy stays.** Model prompts and handoff summaries keep `workspaceName: null` even for private answers.

## Left to the builder

- Exact event names, module boundaries, test file names and helper signatures.
- Whether the account plan/quota reader reuses an existing data function or a narrow new adapter inside `lib/rail/readers.ts`, provided it stays account-scoped.
- Minor prompt wording and Thai/English fixture copy.
- Focused tests must cover: scoped answer, cross-workspace rejection, guest and viewer blocking, mockup zero backend calls, provider selection for SenseNova and Gemini, and the buffered Gemini fallback.
