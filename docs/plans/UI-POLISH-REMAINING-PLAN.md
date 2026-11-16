# Remaining UI polish plan (post deep sweep)

Status: **open** · created 2026-11-16 · owner review before P1 (i18n)

The deep UX/UI sweep from 2026-11-15/16 is shipped; remaining items are listed here so the
next session starts from the same place. Each item names its acceptance check.

## Shipped (reference only)

- Brand refresh: new logo masters, dark-mode artwork, favicons, OG card
- Sweep waves 1-6: branded 404/retired/share/join pages, login header alignment, sources
  status language + equal card heights, settings form system, ads callout, items filter grid,
  dashboard/shell rhythm, mobile chart + dropdown fixes
- Verification: `python -m unittest discover -s tests` 104 tests OK, `tsc` 0, `biome` 0,
  36/36 overflow checks clean, 90+ screenshots in gitignored `shots/audit/`
- Commits: `df43cea` … `a4cf41a` on `main`; Vercel prod deploy approved 2026-11-16

## P1 — i18n batch 2 (owner decision required)

Research pages are still Thai/English mixed (`items`, `terms`, `ideas`, `ads`, `settings`,
`sources`): some labels are wrapped with `T`/`tr`, others are hardcoded Thai; unit suffixes and
table headers mix languages in one sentence.

Decide one direction:
- **A. English-first everywhere** — translate remaining research strings, keep EN default.
- **B. Thai-first** — flip default, keep English as toggle for shell only.

Acceptance:
- no page mixes Thai and English inside one sentence
- EN/TH toggle covers page titles, card headers, filters, table headers, unit suffixes
- `apps/web/lib/i18n.ts` map updated (or strings wrapped), `tsc`/`biome` green, screenshots of
  one page per direction in light/dark

## P2 — Visual polish backlog (small, non-blocking)

- KPI cards on `/` mock page: reduce vertical whitespace between number and footnote
  (`.kpi .delta` is pinned to the bottom)
- Login: consider moving the language toggle out of the demo row into the header cluster
- Patch notes dialog: provide EN copy when the app language is EN
- Dashboard `Total views` / `Top terms` (`.card.inv`) cards: align internal rhythm with KPI cards
- Ads page: add a small empty-state illustration/copy when `total === 0`
- Legacy pages: logo light/dark swap is done; no other work planned while legacy is retired

Acceptance: screenshots before/after at 1440 and 390; no new overflow in the 36-check sweep.

## P3 — Deployment and cache follow-ups (after `prod` deploy)

Run and record results:
- `prod`: `/login` 200 and password login smoke; one dashboard page + one write smoke
- `mockup`: `/` 200; `/live` → `/`
- `live` (retired): `/` → `/retired`; `/api/health` 200
- public routes without a session: `/share/<bad-token>` and `/join/<bad-token>` show the
  branded notice pages (not 500)
- OG/preview cache: rescrape Facebook Sharing Debugger, LinkedIn Post Inspector, X composer
- Favicon cache: hard refresh / incognito to confirm the new adaptive tab icon
- Confirm the Vercel project has `NEXT_PUBLIC_SITE_URL` set to the production origin
  (metadataBase for absolute OG URLs)
- Supabase auth settings (from docs README open owner actions): SMTP + rate limits +
  `/auth/callback*` redirect allowlist; set owner password and run one disposable-inbox invite E2E

Acceptance: all URLs above return the expected status; screenshots or curl output pasted into
the session log; fail intelligibly if deployment protection blocks public checks.

## P4 — Verification backlog

- Manual visual pass at 1024 and 768 widths, light and dark, for `settings`, `items`, `sources`
  (only overflow was checked during the sweep)
- `python -m unittest discover -s e2e` against the deployed variants (CI-only today)
- Re-run `python -m unittest discover -s tests`, `tsc`, `biome` after any future edit

## Owner decisions

1. i18n direction for research pages (P1: A or B)
2. Plan-folder convention: keep this file until closed, then delete per repo convention
   (`docs/plans/` was intentionally empty before this plan)

## Local hygiene

- `.env copy` was found untracked with secrets; `.env*` + `!.env.example` are now ignored.
  Delete the copy locally if unused; never commit it.
- `shots/audit/` holds the sweep screenshots (gitignored evidence)
