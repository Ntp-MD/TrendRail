# Raily chat UX improvements

Proposed implementation plan following the audit of commit `25ae4ea`. Keep the existing chat panel, Global default, and member-only Focus Workspace control. The owner should be able to draft a message, inspect a business finding, or understand precisely why Raily cannot answer.

## 1. Make external search consent meaningful

In `apps/web/lib/rail/handler.ts` and `retrieval.ts`, remove the fallback to the original question when a public query cannot be formed. For Focus, show the proposed public search terms beside the existing permission buttons. Bind approval to that question and those terms. If a safe query cannot be formed, ask for public search terms and show them for confirmation. Declining keeps the conversation and ends the search. For a private fact that the web cannot establish, such as remaining account quota, point to the authorized account page.

Acceptance: with synthetic internal figures, inspect the search adapter arguments. Before approval, after decline, or after a scope change, expect zero external searches. After approval, expect one search containing only the displayed public terms. If this requires changing the permission event or request contract, present the exact change for owner approval before implementation.

## 2. Make workspace answers useful even when evidence is partial

Trace `handler.ts`, `prompt.ts`, and `knowledge-runtime.ts`. Pass the requested topic into the reader. Give the model scoped instructions consistent with the evidence actually available. Preserve membership, role, rollout and verification checks. Separate access denied, read failure, no records, and records that do not answer the question.

Walkthrough: a cafe owner asks which nearby lunch offer costs less than theirs. With two comparable, dated records, lead with the price difference and link both sources. With only the owner's price, identify the missing competitor price and offer to search for the public offer. If an approved search still yields insufficient evidence, say what remains unknown and suggest narrowing the location or date.

Acceptance: an account-plan question selects the plan reader. A supported answer contains the expected fact and valid citations with zero web calls. Irrelevant records or a rejected draft trigger the permission step when public evidence could help. An unavailable reader reports an access or service issue without implying the workspace is empty. Guest and viewer fixtures expose zero private evidence.

## 3. Keep ordinary conversation on task

In `retrieval.ts` and `handler.ts`, distinguish a request to draft copy for a target audience from a request to predict results. Keep Thai and English regression pairs from the audit. When a question depends on current facts and search planning fails, explain the lookup failure and offer retry. Keep drafting and arithmetic on user-supplied numbers available without web lookup.

Acceptance: the Thai cafe post request produces a draft both with and without the audience qualifier. The English request to reach more customers receives practical guidance. A genuine sales forecast retains the existing boundary. Simulate a planner timeout on a current factual question and assert that no unsupported factual answer is released.

## 4. Make mode and next action clear in the panel

In `apps/web/components/rail/rail-chat.tsx`, keep mode visible near the composer. Start a new chat in Global. Reset Focus and pending approvals on an account or workspace change. Keep the selected mode while minimizing and reopening the same conversation. After a permission decision, show its outcome in the original turn and prevent accidental repeat searches. Keep the typed draft available after a recoverable failure.

Acceptance: follow the conversation using only the keyboard, including opening sources, declining a search and retrying. Announce search and completion once to assistive technology. At 375, 390, 768 and 1440 px, verify that the composer, source links and decision buttons remain reachable with long Thai and English text.

## 5. Verify the complete conversation before rollout

Ship each behavior with a fixture in `lib/rail/demo.ts` and `preview.ts` under `apps/web`. Include a successful workspace answer, partial evidence, approved and declined search, unavailable lookup, and new chat. Walk both languages in OpenBot Browser on local mockup port 3000. Assert zero backend calls there.

Run `node --test "tests/node/rail_*.test.cjs" "tests/node/support_chat_*.test.cjs"`, `npx tsc --noEmit -p apps/web/tsconfig.json`, and `npm run audit:mockup`. Run the build if shared types change. Assertions should inspect the final answer, citations, and actual tool arguments. The existing golden fixtures generate answers from expected facts and cannot measure live model accuracy.

Review the diff and observed conversations before deciding on rollout. Keep production flags, shared data and deployment outside this plan's execution authorization. Any later real-model check should use approved data and record separately whether the answer actually addressed the question.
