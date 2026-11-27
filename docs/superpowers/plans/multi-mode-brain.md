# dont start without approve

# Multi-Mode Brain Architecture Plan (TrendRail Adaptation)

Status: draft for owner decisions. No implementation has started.

## 1. Goal

Add three execution modes for the TrendRail "brain" while preserving the current workspace model, validation rules, persistence contracts, and UI:

- Owner mode: the platform owner's server-side provider key.
- Client API mode: the user's browser calls their own provider directly.
- Client MCP mode: the user's existing AI subscription runs outside TrendRail and connects through a remote MCP endpoint or a copy/paste JSON bridge.

The three modes must write through the same workspace-scoped data model and report contract.

## 2. Why the original plan needs adaptation

The original proposal assumes a greenfield AI layer. TrendRail already has a server-side Gemini implementation, workspace tenancy, AI output persistence, quota accounting, an analysis workbench, and workspace roles.

Key conflicts to resolve:

- The original domain tables use `user_id` as the tenant key. TrendRail data is workspace-scoped. Domain records must use `workspace_id`; only credentials and personal connection records may be user-scoped.
- The original `analysis_reports` table duplicates `analyses` and `analysis_revisions`. The existing revision document is already the validated, versioned, exportable report contract.
- The original `search_blueprints` table duplicates saved search data in `profiles` and execution data in `ai_outputs` or analysis revisions.
- The original `user_quotas` table conflicts with the existing workspace-level 20-call daily LLM quota.
- The original `user_mcp_tokens` table has no tenant boundary. MCP tools operate on workspace data, so tokens should be workspace-scoped by default.
- The original Plan 1 is not new. Current AI generation already uses a server-side Gemini key and server actions.
- The original `source_mode` name conflicts with existing source setup concepts. Use a separate concept such as `brain_mode`.
- The original plan promises automatic competitor monitoring. The current architecture is manual-triggered and has no scheduler.
- The original plan uses Zod, but the repository has no Zod dependency. Existing custom validators should be reused unless a new dependency is explicitly approved.
- The original plan places AI calls in a browser module and writes directly to Supabase. Direct client writes must still obey workspace permissions, idempotency, and report validation, so a server persistence action is required.

## 3. Current baseline

Relevant existing behavior:

- Workspace tenancy, roles, RLS helpers, and owner membership are defined in `supabase/migrations/20261115000000_workspaces.sql`.
- AI output persistence is `ai_outputs`, keyed by `(workspace_id, kind, scope_key)`, with member reads and service-role writes.
- The current AI provider is server-only Gemini in `apps/web/lib/ai/provider.ts`.
- AI server actions already enforce product writability, `items.manage`, and workspace scope.
- The current LLM quota is 20 calls per workspace per day, stored as an `ai_outputs` usage row and enforced by `apps/web/lib/ai/quota.ts`.
- Reports and analysis documents are stored in `analyses` and `analysis_revisions`. The document contract and validation live in `apps/web/lib/analysis/document.ts`.
- Competitors are currently free text in the business profile payload. There is no competitor entity.
- The analysis workbench already supports import, export, revisions, citations, and keyword handoff.
- Machine access currently exists only for the device agent under exact proxy allowlists. There is no MCP endpoint or token store.
- `workspace_usage` uses a hardcoded table list and must be updated when new workspace tables are added.
- The worktree contains unrelated in-flight AI, CSS, analysis, and legacy changes. Implementation must preserve them and keep a narrow diff.

## 4. Target architecture

Keep the UI and server actions as the primary application surface.

Shared pieces:

- A pure contract module for business context, research plans, analysis documents, AI output metadata, and per-mode inputs.
- A pure prompt module usable by both server and browser adapters.
- Server-only provider adapters for owner mode.
- A browser-only provider adapter for client API mode.
- A workspace-scoped MCP token store and MCP route for client MCP mode.
- One server-side persistence path for every validated result.

Data flow:

1. The user selects a mode in Settings.
2. The current screen asks the brain for a result.
3. Owner mode runs through the existing server action and server provider adapter.
4. Client API mode runs in the browser and submits only the validated result to a server persistence action.
5. Client MCP mode runs in the external AI client and writes through MCP tools or the copy/paste bridge.
6. Every result is validated against the same contract and saved under the active workspace.

## 5. Data model changes

### 5.1 Add `competitors` as a workspace-scoped entity

Fields:

- `id`
- `workspace_id` with a cascading foreign key to `workspaces`
- `name`
- `name_key`
- `aliases text[]`
- `urls text[]`
- `category`
- `notes`
- `confirmed boolean`
- `created_by`
- `created_at`
- `updated_at`

Constraints and indexes:

- Unique `(workspace_id, name_key)`.
- Bounded lengths for name, notes, aliases, and URLs.
- Index on `(workspace_id, created_at desc)`.
- RLS: workspace members read; writes require an explicit permission. Reuse `items.manage` initially unless a new `competitors.manage` permission is approved.

Backfill:

- Convert existing free-text business-profile competitors into unconfirmed rows.
- Keep the free-text profile field as a prompt fallback until the UI migration is complete.
- Do not let the model invent confirmed competitors.

### 5.2 Keep `profiles` as the saved search source of truth

`profiles` already stores workspace-scoped keyword sets and source lists. Do not create `search_blueprints` in the first release.

If a structured research plan must be saved, store it as a versioned document under `ai_outputs` with a new kind such as `research_plan`, or inside an analysis revision. Add a dedicated `research_plans` table only after the workflow proves that querying historical plans is necessary.

### 5.3 Keep `analyses` and `analysis_revisions` as the report contract

Do not add `analysis_reports` in the first release.

Extend the analysis metadata with optional provenance:

- `brainMode`: `owner`, `client_api`, or `client_mcp`
- `provider`
- `model`
- `promptVersion`
- `actorId`

Prefer adding this metadata inside the versioned analysis document first. If report listing or filtering requires database queries, add a separate append-only migration for revision metadata rather than creating a parallel report store.

If a shareable report is required later, add an explicit report or analysis target to the sharing model. The current share tokens are keyword-scoped and must not be reused implicitly.

### 5.4 Reuse the existing AI quota

Do not add `user_quotas` initially.

Keep the current workspace-level daily limit and replace the application-level read-then-update quota flow with an atomic database RPC. The RPC must reserve and refund a call without race conditions.

If a monthly free-trial allowance is required, add a workspace-scoped usage table or extend the existing quota model after the owner chooses the unit, period, and precedence. Do not create a second quota system silently.

### 5.5 Add `workspace_mcp_tokens`

Fields:

- `id`
- `workspace_id` with a cascading foreign key
- `created_by`
- `label`
- `token_hash`
- `scopes text[]`
- `expires_at`
- `revoked_at`
- `last_used_at`
- `created_at`

Security:

- Store only a SHA-256 hash.
- Show the bearer token once at creation.
- Enable RLS with no policies for anon or authenticated roles.
- Use service-role functions for issue, verify, and revoke.
- Map scopes to existing permissions: `items.view`, `items.manage`, `collect.run`, and `exports.run`.
- Default to read-only.
- Add expiration and immediate revocation.

### 5.6 Update dependent definitions

When new workspace tables are added:

- Add them to the workspace usage calculation.
- Add cascading foreign keys so workspace deletion cannot orphan rows.
- Add or update RLS policies and default privilege revocations.
- Update the workspace role permission CHECK and the TypeScript permission catalog only if a new permission is introduced.
- Update mockup fixtures and contract tests for any new table-backed UI.

Do not store provider API keys, MCP tokens, or refresh tokens in `ai_outputs`. That table is readable by every workspace member.

## 6. Shared contract and prompt layer

Create pure modules that can be imported by both server and browser code:

- `apps/web/lib/ai/contracts.ts`: shared types and validators for business context, research plans, analysis documents, and AI output metadata.
- `apps/web/lib/ai/prompts.ts`: prompt builders currently embedded in the server-only provider.
- `apps/web/lib/ai/adapters/`: provider-specific request and response mapping.

Keep the existing provider function signatures stable so current server actions and pages continue to work.

Validation policy:

- Reuse the existing validators and the analysis document validator first.
- If the MCP SDK requires JSON Schema, add a schema-generation dependency only with explicit approval.
- Do not introduce a second validation system that can drift from the existing one.
- Every mode must validate the same output shape before persistence.
- Browser and MCP submissions must be validated again on the server before saving.

Provenance policy:

- Extend `AiOutputMeta` with `mode`, `provider`, `model`, and `promptVersion`.
- Update the existing UI metadata formatter to show the origin without exposing secrets.
- Record provenance for content, plan, and analysis outputs as well as conclusions and SWOT.

## 7. Mode designs

### 7.1 Owner mode

This mode extends the existing server-side Gemini implementation.

Implementation:

- Keep server actions as the execution surface for the first release.
- Do not add a public `/api/brain/owner` route until a scheduler or external caller requires it.
- Refactor the duplicated Gemini call blocks into one adapter.
- Keep the model server-selected and ignore any client-supplied model override.
- Apply the existing timeout and retry policy.
- Reserve quota before the provider call and refund on failure.
- Return explicit provider errors instead of silently falling back when the owner wants a real result.
- Continue using the existing deterministic fallback only for preview and explicit fallback paths.
- Decide whether editors may spend the platform owner's key. If not, restrict owner-mode execution to the workspace owner or platform owner.

Acceptance:

- Existing Overview, Ideas, Plan, and Analysis actions keep their current contracts.
- Quota reservation is atomic under concurrent requests.
- A failed provider call refunds the reserved run.
- Provider and mode provenance appears in saved outputs.
- No owner key appears in browser code, logs, error responses, or fixtures.

### 7.2 Client API mode

This mode uses the user's provider account from the browser.

Implementation:

- Create a client-safe adapter that does not import any `server-only` module.
- Use the shared prompts and validators.
- Store keys in `sessionStorage` by default.
- Allow `localStorage` only behind an explicit "remember on this device" choice.
- Never send the key to a server action, cookie, database, or log.
- Use a server action only to validate and persist the final result.
- Start with Gemini and OpenRouter. Verify CORS and provider terms before enabling each provider.
- Implement the OpenRouter PKCE callback and keep the code verifier in browser storage.
- Do not present Claude, ChatGPT, or Codex subscription login as a browser API. Subscription access belongs in Client MCP mode.
- Do not silently fall back to the owner key or owner quota when a client key fails.
- Show clear invalid-key, rate-limit, CORS, and quota errors.

Acceptance:

- No client API key is present in any request to a TrendRail server route.
- A failed client call does not consume owner quota.
- The server rejects results for an inactive workspace or missing permission.
- The saved output has the correct mode, provider, model, and actor metadata.
- Mockup mode uses fixtures and never calls a provider.

### 7.3 Client MCP mode

Start with the copy/paste bridge because it needs no new runtime.

Copy/paste bridge:

- Reuse the existing analysis prompt and export guide.
- Add "Copy AI Brief" and "Import JSON Result" controls to the relevant competitor or analysis surface.
- Validate the imported document with the existing analysis validator.
- Save through the same server persistence path as other modes.

Remote MCP:

- Add `apps/web/app/api/mcp/route.ts` with Node runtime.
- Add an exact path allowlist in `apps/web/proxy.ts`; do not exempt the whole `/api/mcp` tree.
- Gate the route with an explicit prod-only MCP flag.
- Authenticate with the hashed bearer token and derive the workspace from the token row.
- Return JSON errors with `no-store`.
- Keep all tools bounded to database reads and writes. External agents perform web search and reasoning.
- Read tools: list competitors, get business profile, get recent context, list profiles, get an analysis, get source status.
- Write tools: save a research plan and save an analysis revision.
- Writes must use the existing revision RPC, `expectedRevision`, request IDs, and citation validation.
- Rate limit writes through the existing durable rate-limit utility using namespaced keys.
- Audit tool calls with redacted tokens and bounded payloads.
- Do not add scheduled monitoring in the first release.

Acceptance:

- A revoked, expired, or cross-workspace token is rejected.
- A read-only token cannot write.
- Repeating a write with the same request ID is idempotent.
- Citations and workspace references are validated against the active workspace.
- Oversized payloads and unknown tools fail closed.
- The route is inaccessible in mockup and non-prod variants.

## 8. Delivery phases

### Phase 0: Shared foundation

- Extract pure contracts and prompts from the server provider.
- Add provenance metadata support.
- Add the `competitors` migration and backfill plan.
- Add mockup fixtures for mode, provider, connection status, and competitor targets.
- Add contract tests for the shared validators.

Exit criteria:

- No visible behavior change in existing AI screens.
- Existing AI tests pass.
- Mockup renders the new mode and competitor fixtures with real operations disabled.

### Phase 1: Owner mode hardening

- Replace the duplicated Gemini calls with one adapter.
- Add atomic quota reservation and refund.
- Add provider and mode badges.
- Define and enforce the owner-key access policy.
- Update the data-sharing copy for the actual provider.

Exit criteria:

- Existing AI generation flows still work.
- Quota concurrency and refund tests pass.
- Provider errors are visible and do not silently spend a run.
- Existing fallback tests remain deterministic.

### Phase 2: Browser client API mode

- Add the brain settings section.
- Add browser storage and consent copy.
- Add Gemini and OpenRouter adapters.
- Add OpenRouter PKCE callback.
- Add a server persistence action for browser results.
- Add no-key-egress and cross-workspace tests.

Exit criteria:

- A complete generation can run without the TrendRail server calling the provider.
- The key never reaches a TrendRail request body.
- The saved result is workspace-scoped and permission-checked.
- Invalid-key and provider-failure states are explicit.
- The mockup simulates the mode without real calls.

### Phase 3: Subscription bridge and MCP

- Ship the copy/paste bridge first.
- Add MCP token generation, listing, and revocation.
- Add the MCP route and read tools.
- Add write tools with idempotency, citation validation, and rate limits.
- Add proxy allowlist and auth tests.

Exit criteria:

- Copy/import round-trip preserves document validity.
- MCP tokens are hashed, revocable, and workspace-bound.
- Read-only and write scopes are enforced.
- Cross-workspace access fails.
- The route is fail-closed outside prod.

### Phase 4: Hardening and rollout

- Add provenance badges to reports and AI cards.
- Add quotas and mode status to Settings.
- Verify both Thai and English copy.
- Run the full verification suite.
- Keep the feature disabled by default until the owner approves production rollout.

## 9. Security and tenancy rules

- Workspace membership and permission checks apply to every mode.
- Resolve the active workspace on the server from the authenticated context, never from a request body.
- Service-role queries must always include an explicit workspace filter.
- Browser API keys are user-owned and browser-only.
- Owner provider keys are server-only environment values.
- MCP tokens are workspace-scoped, hashed at rest, revocable, expiring, and scope-limited.
- Do not log tokens, keys, full prompts containing private business data, or raw provider responses.
- Do not store secrets in `ai_outputs`, analysis documents, fixtures, or `NEXT_PUBLIC_*` values.
- Do not add a broad API proxy exemption.
- Do not add a scheduler or autonomous monitoring without an explicit owner decision and a job/worker design.
- Do not write to the production database or deploy without owner authorization.

## 10. Mockup and UX requirements

Every new feature needs a mockup update in the same change.

- Add fixture data for owner mode, browser mode, MCP connection status, token state, competitor targets, and report provenance.
- Simulate success, invalid key, quota exhausted, revoked token, and malformed import states.
- Disable controls that would perform a real provider call, database write, or token issuance.
- Keep mockup GET-only and free of Supabase or provider calls.
- Add the new settings surface to the settings navigation contract and mockup smoke checks.
- Translate all new copy in both languages.

## 11. Verification

Run the checks required by the changed layer:

- `npx tsc --noEmit -p apps/web/tsconfig.json`
- `node --test tests/node/*.test.cjs`
- `python -m unittest discover -s tests/python`
- `npm run typecheck`
- `npm run build` when shared types or route configuration change
- `npm run audit:mockup`
- `npm run lint`
- `npm run format:check`

Focused tests to add:

- Shared contract validation for every mode.
- Owner quota reservation, refund, and concurrent calls.
- Browser key non-disclosure and no owner fallback.
- Server persistence permission and workspace denial.
- MCP token expiry, revocation, scope, cross-workspace, and idempotency.
- MCP citation and workspace-reference validation.
- Provider timeout, malformed JSON, and repair retry limits.
- Mockup fixture presence and disabled real operations.
- Both language variants.

Do not use real provider calls or production database writes in automated tests. Use fixtures and a local mock HTTP server.

## 12. Owner decisions required before implementation

1. Does owner mode use the platform owner's key only, or may workspace editors spend it?
2. Should the current 20-calls-per-day workspace quota remain, or become a monthly per-user free-trial limit?
3. Are competitors confirmed workspace entities with a backfill from the existing free-text profile?
4. Is the analysis revision the canonical report, or is a separate report index required for listing and sharing?
5. Are MCP tokens workspace-scoped or user-scoped, and which scopes are enabled by default?
6. Are Gemini and OpenRouter the first client API providers, and have their CORS and terms been accepted?
7. Is competitor monitoring out of scope for the first release?
8. Is a new permission such as `ai.manage` required, or can the first release reuse `items.manage`?

## 13. Out of scope for the first release

- Automatic scheduled competitor monitoring.
- Storing Claude, ChatGPT, or Codex subscription credentials.
- Browser-based subscription OAuth flows.
- A separate report table before the analysis revision path is proven insufficient.
- Direct client writes that bypass server validation.
- Public report sharing through existing keyword share tokens.
- New provider SDKs when plain `fetch` is sufficient.
- Production rollout without owner approval.
