# Signup Analysis

**Current state:** There is no public signup. Access is invite-only; account invites and workspace invites are separate flows.

## What exists

- Owner/invite gate via `canAppAccess`; workspace membership is required for non-owner accounts.
- Account invites (`account_invites`) with hashed token, optional email lock, expiry, claim state.
- Workspace invites (`workspace_invites`) with role, email lock, expiry, used/revoked state.
- `/join/[token]` and `/live/join/[token]` pages; `/join/[token]/complete` for account completion.
- Login page explains "ask the owner for an invite" and links the mockup.

## Findings

- **The invite-only model is a trust and focus decision, not a signup flow.** It protects the beta but makes acquisition manual and unmeasurable.
- **No access-request capture.** A prospect who is interested has no form; the only path is knowing the owner.
- **Two invite concepts can confuse.** Account invite vs workspace invite; the recipient sees different pages. The flow works but is not explained publicly.
- **No invite status/reminder.** The owner must track who was invited and who accepted.
- **No self-serve workspace creation for a new account** until the account completes; the owner controls the first workspace.
- **No terms acceptance at signup.** Privacy is linked; terms may be missing.
- **No email verification flow visible** beyond Supabase auth; deliverability is unverified.
- **No analytics** on invite sent → accepted → first login.

## Recommendation

Keep invite-only for the pilot, but add a lightweight access-request layer:

1. Public form: name, email, role, team size, brands/clients, current tools, the last research task.
2. Auto-reply with a demo link and a 15-minute call link.
3. Owner reviews and sends an invite; record the request in a sheet.
4. Add an invite status column and a reminder after 3 days.
5. Add a one-page "what happens next" for invitees.

## What not to build yet

- Public self-serve signup with email verification and onboarding automation: too much surface before demand is proven.
- Social login: Google is currently unavailable; do not promise it.
- Passwordless/magic links: not necessary for a small pilot.

## Metrics

- Access requests per week.
- Request → invite rate.
- Invite → accepted rate.
- Accepted → first collection rate.
- Time from request to first value.

All are UNKNOWN today.
