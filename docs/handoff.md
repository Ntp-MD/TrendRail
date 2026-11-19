# Cross-computer handoff

Use this note for the next home or office session. Keep it in English. Record
reviewed project facts only; never paste credentials, production data, or private
session transcripts.

## Working rules

- Work on `main` only. Never create, switch to, or work in a git worktree, and never
  move the session to another directory.
- Local runtime data under `data/`, `sessions/`, and generated build output are ignored.
  Never commit them or edit generated output.
- Keep service-role and AI keys server/worker-only. Never put them in `NEXT_PUBLIC_*`,
  browser code, or committed env files.
- Collection stays manual-only. Do not add schedulers, sources, or dependencies without
  owner approval.

## Current work

- The Queue per-source feature is implemented and reviewed. It records per-source
  progress in `jobs.payload` and shows it in expandable Recent jobs rows. The eight
  commits are on local `main` and have not been pushed.
- The Integrations setup feature and worker liveness work are already pushed to
  `origin/main`.
- The Get Started and feedback polish plan is not implemented. The All Items freshness
  design is paused, not abandoned.
- Ruflo has been removed from the project: dependency, scripts, MCP configs, tests,
  docs references, and local runtime data.

## Verification

Run what the change touches. The project commands are `npm test`,
`npm run typecheck`, `npx tsc --noEmit -p apps/web/tsconfig.json`, `npm run lint`,
`npm run format:check`, and `npm run build`. Tests use fixtures and local adapters,
never Supabase. Browser checks use a headless Chromium with a fresh temporary profile;
never attach to the owner's browser.

## Switching computers

Commit intended work on `main`, push, then pull with `git pull --ff-only` on the other
computer. Read `AGENTS.md` and this note before starting. Never force-push or discard
local work to force a sync.
