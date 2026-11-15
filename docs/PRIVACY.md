# Privacy & cookies (PDPA)

Public notice: `/privacy` (`apps/web/app/privacy/page.tsx`). Cookie notice:
`apps/web/components/cookie-notice.tsx`, shown once per browser and acknowledged in
`localStorage` (`trendrail-cookie-notice-v1`).

## Current data map

| Data | Purpose | Storage | Retention |
|---|---|---|---|
| Account email | password/Google login, password reset, account-invite verification | Supabase Auth | while the account is active |
| Account-invite emails + tokens | invite-only account creation (first email binds the link) | Supabase (`account_invites`, email + sha256 token hash) | until used/revoked/expired (3/7/15/30 days) |
| Workspace-invite emails + tokens | invite an existing account to a workspace | Supabase (`workspace_invites`, sha256 token hash; email optional) | until used/revoked/expired (3/7/15/30 days) |
| Workspace membership | access control and role | Supabase (`workspaces`, `workspace_members`, `workspace_roles`) | while the membership is active |
| Auth cookies (`sb-*-auth-token*` incl. PKCE code verifier) | keep the session signed in / invite+reset verification | browser | until logout or expiry |
| Client share-link access | read-only client sharing without an account | Supabase (`workspace_shares`, hashed token, view counter) + Vercel logs | until revoked/expired; revocable immediately |
| IP + technical logs | security and operations | Vercel / Supabase | provider retention |
| Keyword, URL, title, author, engagement | dashboard content, scoped to one workspace | Supabase (`items`, `collector_records`, … `workspace_id`) | until deleted; trash after 7 days |
| Theme + cookie acknowledgement | UI preference | browser `localStorage` | until browser data is cleared |

Workspace data is isolated by `workspace_id`: an account sees only workspaces it is an active
member of. `ALLOW_INVITED_USERS` / `INVITED_EMAILS` are legacy and not used in prod.

No analytics, advertising or cross-site tracking cookies are used. Because only strictly
necessary cookies are set, the notice is informational; there is no optional-cookie toggle.

## Owner actions before a public/commercial launch

- Confirm the legal controller identity and a contact address (the page currently uses
  `TrendRail` and `ntpsrm.md@gmail.com`).
- Decide whether a DPO is required and add their contact if so.
- Configure SMTP for Supabase Auth (invite verification and password-reset email are sent by
  Supabase; the built-in sender is rate-limited) and confirm the provider's data-processing
  terms.
- Review cross-border transfer terms for Supabase and Vercel.
- Confirm retention for provider logs/backups and add it to the notice; state that invite and
  share-link grants expire and can be revoked.
- Update `/privacy` copy for invite emails, password reset, and share links (it still mentions
  magic-link login and `INVITED_EMAILS`).
- Have Thai counsel review the notice before relying on it commercially.

This is an implementation checklist, not legal advice.
