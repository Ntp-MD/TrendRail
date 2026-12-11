# dsh coding gate

The gate makes the dsh worker the only sanctioned source of code changes. Git hooks block protected code that was not produced by a completed dsh job.

## Setup

Run once per clone on a machine that delegates to dsh:

```bash
npm run gate:install
```

It sets `core.hooksPath` to this repository's `.githooks` directory and stores the current HEAD in `refs/dsh-gate/baseline`. Commits reachable from the baseline are exempt, so enabling the gate never blocks existing local history.

## Flow

1. OpenBot writes a thin spec in `.dsh-worker/specs/` and calls `dsh_start_task`.
2. The worker edits its isolated Git worktree on a dedicated branch. Nothing runs on `main`.
3. OpenBot reviews the diff and verification output with `dsh_check_task`.
4. OpenBot calls `dsh_promote_task` (or `npm run gate:promote -- --job <id>`). This stages the worktree, records the content hash, commits with a `Dsh-Job: <id>` trailer, and records the commit SHA in `.dsh-worker/jobs/<id>.json`.
5. OpenBot merges the promoted branch into `main`. The merge commit is allowed; the promoted commit inside it is validated.
6. Remove the job worktree (`git worktree remove <path>`) after the merge. `npm run preflight` allows only one working tree, so a finished job must not leave its worktree behind.

## What the hooks check

`commit-msg` runs on every commit in every worktree. If the staged diff touches a protected path, it requires a `Dsh-Job: <id>` trailer, a completed job with exit code 0, and a recorded content hash equal to the staged diff. Merge commits are exempt.

`pre-push` validates every non-merge commit in the push that is not reachable from the baseline or the remote. A protected-code commit must carry a trailer whose job record has `status: done`, `exit_code: 0`, `commit_sha` equal to that commit, and a content hash equal to that commit's diff. This rejects code copied onto `main` even when the trailer matches.

Protected paths are `apps/`, `backend/`, `scripts/`, `supabase/`, `tests/`, `tools/`, `e2e/`, `packaging/`, `.githooks/`, and the root build files (`package.json`, `package-lock.json`, `biome.json`, `pyproject.toml`, requirements, tsconfig, Next config). Documentation and `.dsh-worker/` state are not protected.

UX/UI files under `apps/web/` are exempt, so they can be committed and pushed directly without `dsh_promote_task`. The exemption covers CSS files anywhere under `apps/web/`, `.tsx`, `.jsx`, and `.css` files under `apps/web/components/`, `.tsx`, `.jsx`, and `.css` files under `apps/web/app/` outside `apps/web/app/api/`, and everything under `apps/web/public/`. Backend, API, lib, worker, scripts, tests, tools, schemas, configs, and `.githooks/` paths remain gated, including `apps/web/app/api/`, `apps/web/lib/`, and `apps/worker/`.

## Limits

- Hooks are local. `git commit --no-verify` and `git push --no-verify` bypass them; using either is a rules violation, not a shortcut.
- Squash merges, cherry-picks, and rebases create a new commit SHA without a matching job record. Merge the promoted branch; do not rewrite its commits.
- The gate blocks commits and pushes, not transient edits in the working tree. Uncommitted changes never count as finished work.
- Merge commits are not content-checked, only the single-parent commits they bring in. Conflict resolutions made directly on `main` are not gated.
- Job proofs live in `.dsh-worker/jobs/`, which is local and gitignored. A remote server cannot verify them without a signed proof scheme.
- `core.hooksPath` is local configuration. A fresh clone must run `npm run gate:install` again.

## Troubleshooting

- `protected code needs a dsh job`: the change was not produced by dsh. Run the work through `dsh_start_task` and promote it.
- `staged content does not match dsh job`: files were changed after promotion or copied onto `main`. Merge the promoted branch instead.
- `commit was not created by promotion`: the commit was created outside the dsh worktree. Amend is not enough; promote the job again and merge.
- Job record missing: `.dsh-worker/jobs/<id>.json` is local to the machine that ran the job.
