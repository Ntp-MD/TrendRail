# Raily Focus-Workspace Toggle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an off-by-default workspace-focus toggle to Raily that reads workspace evidence first and asks permission before any external search, with a professional refusal when the answer is unknown.

**Architecture:** Extend the existing chat request protocol with `mode`, `webDecision` and `approvalFor`, plus one new SSE event. The handler gains a focus branch ahead of the existing private-turn stage; it reuses the shipped knowledge runtime and web/verify path. The client adds a toggle chip and Yes/No chips driven by the new event. Mockup fixtures mirror the flow with zero backend calls.

**Tech Stack:** Next.js 16 / TypeScript, Node `node:test` with a TypeScript-transpile loader, shared SSE protocol in `lib/rail/contracts.ts`.

**Spec:** `docs/superpowers/specs/2026-11-30-raily-focus-workspace-design.md`

## Global Constraints

- Work stays on `main` in the single working tree; no branch or worktree.
- `RAIL_KNOWLEDGE_ENABLED` stays off by default and is the master switch for private reads. Do not set it, write to the database, or deploy.
- Global mode is byte-for-byte behaviour-preserving: no new events, no permission gate, no new copy on the default path.
- Client-supplied scope is never trusted; use `resolveRailSession()` and the verified scope. Viewer role stays blocked from private reads.
- Mockup is fixture-only: every feature change adds a fixture and passes `npm run audit:mockup` with zero Supabase or API calls.
- The working tree already carries two uncommitted files from this feature: `apps/web/public/assets/css/rail-chat.css` (greeting-avatar flex fix, verified computed 42×42) and the design doc above. Preserve both and include them in Task 1's commit.

## Review Focus

- **Default path regression:** toggling off must leave the current global search untouched — Task 2 asserts global mode emits no `permission_request` and keeps one web call.
- **No silent external search:** focus mode with no workspace evidence must ask before searching — Task 2 asserts zero `webCalls` and zero `modelStreamCalls` on that turn.
- **Approval integrity:** a `webDecision` cannot be sent without an `approvalFor` question — Task 1 asserts validation rejects it.
- **Viewer and flag-off members:** focus mode must not read private data for them — Task 2 asserts no `tool_result`/`knowledge` events and a permission request instead.
- **Mockup leakage:** the focus fixture must never call a backend — Task 4 asserts zero calls and `npm run audit:mockup` passes.

---

### Task 1: Protocol contract for focus mode

**Files:**
- Modify: `apps/web/lib/rail/contracts.ts`
- Test: `tests/node/support_chat_protocol.test.cjs`
- Include in commit: `apps/web/public/assets/css/rail-chat.css`, `docs/superpowers/specs/2026-11-30-raily-focus-workspace-design.md`

**Interfaces:**
- Consumes: `RailTurn`, `RAIL_MAX_MESSAGE`, `parseSseChunk`, `validateChatRequest` (existing exports in `contracts.ts`).
- Produces: `RailSearchMode = "global" | "workspace"`, `RailWebDecision = "approve" | "decline"`, extended `RailChatRequest`, extended `RailRequestCheck.ok` with `mode`, optional `webDecision` and `approvalFor`, and `RailChatEvent` variant `{ type: "permission_request"; question: string; textTh: string; textEn: string }`.

- [ ] **Step 1: Write the failing protocol tests** in `tests/node/support_chat_protocol.test.cjs`

Assert: `validateChatRequest({ message: "hi" }).mode === "global"`; `validateChatRequest({ message: "hi", mode: "workspace" }).mode === "workspace"`; `validateChatRequest({ message: "hi", mode: "bogus" }).ok === false`; `validateChatRequest({ message: "hi", webDecision: "approve" }).ok === false` (approval needs a question); `validateChatRequest({ message: "Yes", webDecision: "approve", approvalFor: "what is our plan" }).approvalFor === "what is our plan"`; `approvalFor` longer than `RAIL_MAX_MESSAGE` is rejected; `parseSseChunk` round-trips a `permission_request` event with `question`, `textTh`, `textEn`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/node/support_chat_protocol.test.cjs`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the contract**

In `contracts.ts`: add the three exported types; extend `RailChatRequest` and the `ok` branch of `RailRequestCheck`; add the event variant to `RailChatEvent`. In `validateChatRequest`, default `mode` to `global`, reject values other than `global`/`workspace`, accept `webDecision` only as `approve`/`decline`, trim and length-cap `approvalFor`, and reject `webDecision` without a non-empty `approvalFor`. Do not change any existing accepted-input behaviour.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/support_chat_protocol.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/rail/contracts.ts tests/node/support_chat_protocol.test.cjs apps/web/public/assets/css/rail-chat.css docs/superpowers/specs/2026-11-30-raily-focus-workspace-design.md
git commit -m "feat(rail): add focus-mode request and permission protocol"
```
End the message with `Co-authored-by: OpenBot <335604065+openbotgit[bot]@users.noreply.github.com>`.

### Task 2: Handler focus branch and permission gate

**Files:**
- Modify: `apps/web/lib/rail/handler.ts`
- Test: `tests/node/rail_focus_mode.test.cjs` (new; copy `loadTs`, `readEvents`, `makeRequest` and `makeHarness` from `tests/node/support_chat_phase1_route.test.cjs:11-107`)

**Interfaces:**
- Consumes: `checked.mode`, `checked.webDecision`, `checked.approvalFor` from Task 1; `deps.prepareKnowledge`, `deps.readFacts`, `deps.searchWeb`, `deps.callModel`, `deps.callModelStream`, `deps.knowledgeEnabled`, `deps.resolveSession` (existing `SupportChatDeps`).
- Produces: no new exported API; SSE events `permission_request`, `tool_result`, `knowledge`, `delta`, `done`.

- [ ] **Step 1: Write the failing handler tests** in `tests/node/rail_focus_mode.test.cjs`

Mock `knowledgeEnabled: () => true`, `prepareKnowledge: async () => ({ evidence: [workspaceEvidence], toolEvents: [{ tool: "search_workspace_records", ok: true, evidenceIds: ["W:item-1"] }] })`, `readFacts: async () => []`, and a `searchWeb` that records queries. Define five cases:
1. `mode: "global"` with a public question → `webCalls.length === 1`, no `permission_request`.
2. `mode: "workspace"` with evidence → no `webCalls`, one `knowledge` event, one `modelStreamCalls`, no `permission_request`.
3. `mode: "workspace"` with `prepareKnowledge` returning empty evidence → one `permission_request` whose `question` equals the message, zero `webCalls`, zero `modelStreamCalls`, last event `done`.
4. `mode: "workspace"`, `webDecision: "approve"`, `approvalFor: "latest lunch promo"` → `webCalls[0]` contains `lunch`, zero `permission_request`, model and verifier paths run.
5. `mode: "workspace"`, `webDecision: "decline"`, `approvalFor: "latest lunch promo"` → a `delta` containing the professional refusal copy, zero `webCalls`, zero `modelStreamCalls`.
6. `mode: "workspace"` with `knowledgeEnabled: () => false` → `permission_request`, zero private `tool_result`/`knowledge` events.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/node/rail_focus_mode.test.cjs`
Expected: FAIL because the handler ignores `mode`.

- [ ] **Step 3: Implement the focus branch**

In `handler.ts`: derive `const effectiveMessage = checked.approvalFor ?? checked.message;` and use it for language detection, safety, intent and model input; derive `const focusMode = checked.mode === "workspace"`. Add `focusPermissionText(lang)` and `focusRefusalText(lang)` helpers near `privateBoundaryText`; refusal must name the missing evidence, state that no answer is being guessed, and offer external search or a narrower question. Before the current Stage 6, add: when `focusMode && !checked.webDecision`, attempt the private read only if the same eligibility rule as Stage 6 holds (`prod`, member, workspace present, role != viewer, `knowledgeEnabled`); emit `tool_result` events, then emit `knowledge` when evidence exists and continue to answer; otherwise emit `permission_request` with the original question and `done`, then return. When `focusMode && checked.webDecision === "decline"`, emit the refusal and `done`, then return. Change the Stage 6 condition to `!focusMode && isPrivateAccountOrWorkspaceQuestion(effectiveMessage)` so focus turns are handled once. Leave Stage 7's existing `!privateEvidence.length` guard intact so a workspace-grounded answer never calls the web.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/rail_focus_mode.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/rail/handler.ts tests/node/rail_focus_mode.test.cjs
git commit -m "feat(rail): gate external search behind focus-mode permission"
```
End the message with the same `Co-authored-by:` trailer.

### Task 3: Toggle and permission chips in the chat UI

**Files:**
- Modify: `apps/web/components/rail/rail-chat.tsx`
- Modify: `apps/web/public/assets/css/rail-chat.css`
- Test: `tests/node/support_chat_mockup.test.cjs` (static wiring assertions in the existing style)

**Interfaces:**
- Consumes: `RailSearchMode`, `RailWebDecision`, `RailChatEvent` `permission_request` from Task 1.
- Produces: `RailMessage.permission?: { question: string }`; `runProdTurn` gains `mode` and `decision` parameters; `submitPrompt` options gain `mode`, `webDecision`, `approvalFor`.

- [ ] **Step 1: Write the failing UI-wiring tests** in `tests/node/support_chat_mockup.test.cjs`

Assert the component source contains a `focusMode` state defaulting to `false`, the string `"workspace"` passed as `mode` in the request body, handling of `event.type === "permission_request"`, two chips calling `submitPrompt` with `webDecision: "approve"` and `webDecision: "decline"`, and an `aria-pressed` toggle hidden when `session.mode !== "member"` (demo member included). Assert the stylesheet contains a focus-mode row rule scoped to the chat panel.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/node/support_chat_mockup.test.cjs`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement the UI**

In `rail-chat.tsx`: add `focusMode` state (default `false`), `pendingApprovalRef`, and `permission` on `RailMessage`. In `applyEvent`, store `event.question` and set `message.permission` on `permission_request`. In the message body, render the server-supplied prompt plus two chips labelled `t("ค้นหาเพิ่มจากเว็บ")` and `t("ไม่ต้องค้นหาเพิ่ม")` that call `submitPrompt` with the stored question as `approvalFor` and `mode: "workspace"`. Extend `runProdTurn` and `submitPrompt` to send `mode`, `webDecision` and `approvalFor` in the POST body; also pass `mode` and `webDecision` into `runDemoTurn` and on to `demoReply` so the mockup follows the same flow. Render the toggle only for a signed-in member (demo member included) above the composer textarea, reusing `.rail-chip` / `.rail-chip-active` with `aria-pressed`. Do not persist the toggle, clear messages on toggle, or change guest rendering.

In `rail-chat.css`, add a minimal `.rail-mode-row` flex rule near `.rail-composer`; do not override `.rail-avatar-lg` again.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/support_chat_mockup.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/components/rail/rail-chat.tsx apps/web/public/assets/css/rail-chat.css tests/node/support_chat_mockup.test.cjs
git commit -m "feat(rail): add focus toggle and permission chips"
```
End the message with the same `Co-authored-by:` trailer.

### Task 4: Mockup fixture for the focus flow

**Files:**
- Modify: `apps/web/lib/rail/preview.ts`
- Modify: `apps/web/lib/rail/demo.ts`
- Test: `tests/node/support_chat_mockup.test.cjs`

**Interfaces:**
- Consumes: `mode`, `webDecision` passed from Task 3's demo path; `RailPreviewFixture` in `preview.ts`.
- Produces: `demoReply` input gains `mode?: RailSearchMode` and `webDecision?: RailWebDecision`; fixture gains `focus.permissionTh`, `focus.permissionEn`, `focus.declineTh`, `focus.declineEn`.

- [ ] **Step 1: Write the failing fixture tests** in `tests/node/support_chat_mockup.test.cjs`

For a member fixture with `mode: "workspace"` and no `webDecision`, assert steps contain a `permission_request` with a non-empty `question` and no `web_sources`. With `webDecision: "approve"`, assert `web_sources` from `data.webSample`. With `webDecision: "decline"`, assert a `delta` containing `data.focus.declineTh`. Assert no step calls a backend (the demo module has no fetch and no Supabase import).

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test tests/node/support_chat_mockup.test.cjs`
Expected: FAIL because `demoReply` ignores `mode`.

- [ ] **Step 3: Implement the fixture**

In `preview.ts`, extend `RailPreviewFixture` and `MOCK_RAIL_CHAT` with the four `focus` strings; copy must say the workspace has no supporting record, refuse to guess, and offer external search or a narrower question. In `demo.ts`, add `mode` and `webDecision` to `demoReply`'s input; when `mode === "workspace"`, branch before the existing public paths: no decision emits a `status` (`read_only_data`) then `permission_request` then `done`; `approve` emits `web_sources` from `data.webSample` plus a fixture answer; `decline` emits the refusal delta. Reuse existing fixture text for the grounded answer so no new private data is invented.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/support_chat_mockup.test.cjs`
Expected: PASS.

- [ ] **Step 5: Verify the mockup audit and commit**

Run: `npm run audit:mockup`
Expected: PASS with zero backend calls.

```bash
git add apps/web/lib/rail/preview.ts apps/web/lib/rail/demo.ts tests/node/support_chat_mockup.test.cjs
git commit -m "feat(rail): add focus-flow mockup fixture"
```
End the message with the same `Co-authored-by:` trailer.

### Task 5: Whole-change verification

**Files:** none.

- [ ] **Step 1: Run the focused suite**

Run: `npm run test`
Expected: all Node and Python tests pass, with the same known skips as baseline.

- [ ] **Step 2: Type-check and build**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json` then `npm run build`
Expected: no type errors; build succeeds.

- [ ] **Step 3: Re-run the mockup audit**

Run: `npm run audit:mockup`
Expected: PASS.

- [ ] **Step 4: Report the gate**

Report exact commands and results, the files changed, and that no database write, flag change or deployment occurred. Stop before pushing; wait for owner approval.
