# Security and project health reminders

Use these prompts when planning, implementing, reviewing, and handing off work. They
complement [AGENTS.md](../../AGENTS.md); they do not replace its rules or approvals.
Record current status and remaining work in [docs/README.md](../README.md).

## Security and data

- Check which variant, route, user, and data are affected. Keep `/` mock-only,
  `live` public and read-only, and `prod` protected by server-side authentication
  and authorization. Do not rely on hidden buttons as an access control.
- Check owner and invited-user behavior when relevant. Invited users can share the
  owner's data and write permissions; do not imply per-user isolation without evidence.
- Keep service-role keys, OAuth secrets, and session tokens out of client code, logs,
  screenshots, fixtures, and commits. Do not commit `.env.local` or put real personal
  information in logs, screenshots, or fixtures. Use the reporting process in
  [SECURITY.md](../../SECURITY.md) for incidents.
- Preserve user data and archive/trash; do not revoke unrelated sessions. Do not delete data,
  expose the API, broaden access, change auth, or deploy without the approvals
  required by `AGENTS.md`.
- For account UI, use the current verified server-side session, avoid sharing private
  identity on public views, and test expired sessions and unauthorized requests.

## Code health

- Inspect the current implementation and callers first. Prefer a small, complete
  change that follows existing patterns and addresses the actual cause.
- Keep validation and error handling at trust boundaries. Make failures observable;
  do not mask a failed fetch, write, or auth check as an empty success.
- Cover meaningful behavior and failure cases with focused tests; protect existing
  user workflows, accessibility, responsive layouts, and rollback paths. Automated
  tests must use local or mocked data, never Supabase or production data.
- Avoid unnecessary dependencies, duplicated logic, generated-file edits, unrelated
  formatting, and speculative features. Ask before dependency or toolchain changes.

## Project health and handoff

- Run the checks and variant smoke tests that match the change in `AGENTS.md`.
  Report exact results, including failures and checks that could not be run.
- When relevant, inspect `/api/health`, worker heartbeat, and source status; distinguish
  offline, stale, failed, and genuinely empty results. Treat external status as unknown
  until checked in the intended environment.
- Keep the active plan and documentation index current. State dependencies, owner
  decisions, deployment status, and remaining work; do not claim production is healthy
  or a task is complete without evidence.

## UI and product conventions

Decisions consolidated from the shipped UX and account-menu work. Follow these when
changing copy, metrics, account chrome, or data scope.

- **Language:** English-first UI with Thai as the source copy and an EN/TH toggle
  (`trendrail-lang` cookie). Batch 1 covers the shell, login, and home; research pages are
  still Thai. Keep technical nouns English and do not add new mixed-language toolbars while
  a page is being converted.
- **Metric language:** "Reach" is the stored score shown with its own unit; show `—` when
  an item has no metric and never treat it as zero. Never sum different units; source mix
  and share text use item counts, not view sums. Keep views/plays/likes totals separate
  rather than blended, and state when a total covers only some platforms.
- **Account UI:** `prod` uses only the verified server-side session; never show another
  user's identity, and keep public surfaces (`/share/[token]`, `/retired`) free of account
  identity and account menus. Keep the account menu usable from 390px up, keyboard-operable
  with a visible focus ring, and a plain disclosure — do not use `menu` ARIA roles without
  full keyboard behavior. Do not cache account details across sessions; missing name/email
  falls back safely. Two sign-out controls are accepted (account menu + sidebar); the menu
  is the primary one, so do not add a third.
- **Client surface:** prod `/share/[token]` is the client summary surface (owner-set keyword
  scope, expiry, optional CSV). `/live/summary` and `LIVE_CLIENT_*` are removed; do not
  reintroduce or link to the legacy route.
- **Accepted scope deviations:** sidebar/mobile badges are workspace-wide totals, not
  keyword/date scoped; the Ads page is workspace-wide and ignores the keyword/range
  context; the keyword picker is the context bar (home/terms/ideas) plus the Items filter,
  not a header switcher. Do not "fix" these incidentally; revisit only with an owner
  decision.
- **Demo:** the mockup and `/` keep the `Planned` chips on non-shipped views and the
  fixture account; do not present unshipped views as live.
