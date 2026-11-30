# Raily focus-workspace toggle — design

## Intent

Add a user-facing toggle in Raily chat to switch between normal global search (default) and a workspace-focused mode. In focus mode Raily answers from the signed-in workspace first. When workspace evidence is insufficient it asks permission before searching external sources. When it still cannot answer, it declines professionally instead of guessing.

## Goals

- Default behaviour is unchanged: global search stays exactly as it is today, with the toggle off.
- Members with an active workspace can turn on focus mode. Guests do not see the toggle.
- Focus mode reads only the signed-in workspace's scoped evidence and never calls the public web on its own.
- External search happens only after an explicit yes from the user in the same chat.
- A no, or no usable evidence after approval, gets a short professional refusal. No invented answers.

## Non-goals

- No change to global mode, safety screening, escalation, rate limits or the goals/prediction boundary.
- No new schema, migration, RLS, flag or API route. `RAIL_KNOWLEDGE_ENABLED` stays the master switch for private reads and stays off by default.
- No cross-workspace or cross-account reads. Workspace names stay out of model prompts.
- No persistence of the toggle across chats, and no deploy without owner approval.

## Constraints

- Work stays on `main` in the single working tree (`AGENTS.md`). No branch or worktree.
- Mockup is fixture-only. Focus mode needs a fixture scenario and an `npm run audit:mockup` pass with zero backend calls.
- `apps/web/app/api/support-chat/route.ts` serves only `APP_VARIANT=prod`. The focus path reuses `resolveRailSession()` and the existing knowledge runtime; client-supplied scope is never trusted.
- Viewer role stays blocked from private reads, as in the shipped design.

## Approaches

- **A — workspace-only, no web (not chosen).** Simpler gate but loses the owner's requested external fallback.
- **B — workspace first, web only on approval (chosen).** Keeps the current web path as an explicit, user-approved fallback and makes unknowns an honest refusal. Costs one new request field, one new event and a fixture scenario.
- **C — model decides silently.** Rejected; it would search externally without asking, which the owner explicitly ruled out.

## Decisions

- **Toggle UI.** A chip above the composer, visible when `session.mode === "member"` (and the demo member fixture). Label: "โฟกัสพื้นที่ทำงาน" / "Focus workspace", `aria-pressed`, reusing `.rail-chip` / `.rail-chip-active`. State is per-chat only; toggling does not clear messages. Default off = global.
- **Request contract.** Add optional `mode: "global" | "workspace"` (default `global`) and optional `webDecision?: "approve" | "decline"` plus `approvalFor?: string` (original question, same length cap as `message`). `validateChatRequest()` accepts and validates them. Existing clients keep working with global mode.
- **Handler, focus mode.**
  1. If eligible for a private read (prod, member, workspace present, role != viewer, `railKnowledgeEnabled`), call the knowledge runtime with the verified scope. If evidence is found, answer from workspace only and skip the web (same behaviour as today's private turn).
  2. If there is no workspace evidence — including flag off, viewer, or a failed read — emit a `permission_request` event with the original question and a bilingual prompt asking whether to search outside, then end the turn. No web call happens here.
  3. On `webDecision: "approve"`, use `approvalFor` as the effective question and run the existing Stage 7 public-search, verification and citation path.
  4. On `webDecision: "decline"`, or when an approved search yields no usable evidence, emit a short professional refusal: acknowledge the gap, say the answer is not being guessed, and offer the two next steps (approve external search or narrow the question).
- **Event.** Add `permission_request` to `RailChatEvent` carrying `question`, `textTh` and `textEn`. The client stores `question` and shows the prompt with Yes/No chips; Yes re-submits with `webDecision: "approve"` and `approvalFor`, No re-submits with `webDecision: "decline"`.
- **Mockup.** Add a `focus` demo scenario with a member fixture: workspace-first answer from fixture evidence; a permission prompt then an external answer; and a decline showing the professional refusal. Add fixture copy in `preview.ts` and a demo control chip. Zero Supabase or API calls.
- **Global mode is untouched.** No new events, no gate, no extra copy on the default path.

## Left to the builder

- Exact event field names and helper signatures, as long as the request stays backward-compatible and the mode defaults to `global`.
- Thai/English refusal wording, provided it names the gap, refuses to guess, and offers the two next steps.
- Whether the Yes/No chips live in the message body or the composer; message body is preferred so the turn stays together.
- Focused tests: mode defaults to global; focus with evidence makes no web call; focus without evidence emits `permission_request` and no web call; approve triggers web; decline returns the refusal with no web call; mockup focus scenario makes zero backend calls; `npm run audit:mockup` passes.
