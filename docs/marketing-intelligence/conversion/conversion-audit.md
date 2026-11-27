# Conversion Audit

**Scope:** current public path, auth, and first-run. No analytics or user testing; findings are from code, the mockup, and the live login page.

## Current path

1. Prospect lands on `/` → proxy rewrites to `/live` → unauthenticated redirect to `/login`.
2. Login screen: brand story, password form, "Ask the owner for an invite", "View the mockup", privacy link.
3. There is no access-request form, no pricing, no demo CTA beyond a small mockup link.
4. An invite is created manually; the invitee opens `/join/[token]`, completes the account, and lands in a workspace.
5. First-run: dashboard with get-started, Search Now, empty states.

## Findings

- **The login page is the landing page.** A prospect sees a sign-in form before understanding the product. This is the largest conversion leak.
- **No primary CTA that a prospect can complete.** "Ask the owner for an invite" is a sentence, not a form; the mockup link is secondary.
- **The hero overclaims "leads".** It creates doubt for a careful buyer and cannot be fulfilled.
- **No pricing or trial.** A buyer cannot self-qualify; every conversation is manual.
- **No social proof.** No logos, quotes, or outcomes; correct not to invent them, but it means the product must prove itself in the demo.
- **Invite friction is deliberate.** It protects the beta but caps acquisition; the request-to-invite handoff is unmeasured.
- **The mockup is a strong asset** but is not framed as a guided demo or linked from a public page.
- **No analytics.** Conversion cannot be measured; the audit cannot say which step loses users.
- **Language/theme toggles** are visible on the login; good for a Thai audience, but they compete with the sign-in action.
- **Cookie notice** is clear and essential-only; a trust asset.

## Friction inventory

- Prospect: no clear "what is this / what do I do".
- Prospect: no way to request access without knowing the owner.
- Invitee: manual invite; no status or reminder.
- New user: empty dashboard; must understand sources, profiles, and freshness before first value.
- Team: invite flow requires the owner; no self-serve member add.
- Client: share link works, but there is no explanation page for the recipient.

## Priority recommendations

1. Replace the login-first `/` with a public landing page; move login to `/login`.
2. Add a short access-request form (role, team size, brands, current tools) and a 24-hour follow-up.
3. Link the mockup as "ดูเดโม" with a sample-data banner.
4. Remove "leads" and qualify ads.
5. Add a first-run checklist: create/select workspace → run one collection → open one item → save one finding → create one share.
6. Instrument the five steps before changing more UI.
7. Add a share-recipient explainer ("this is a read-only sample; here are the sources").

## What cannot be claimed

- No conversion rate is known.
- No step-by-step drop-off is known.
- No A/B test has run.
- No user has been observed onboarding.

## Measurement plan

- Landing view, demo click, access request, invite sent, invite accepted, first login, first collection, first analysis, first share.
- Define conversion as access request → invite accepted → first collection, with a 7-day window.
- Use a manual spreadsheet until analytics exists.
