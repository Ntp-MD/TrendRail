---
version: 1
slug: "app-live-shell-page-tsx"
primary_target: "app/live/(shell)/page.tsx"
related_targets: ["app/live/(shell)/layout.tsx","app/login/page.tsx","app/live/(shell)/items/page.tsx"]
---

# Surface Brief — TrendRail Dashboard & Adjacent Surfaces

## Scope & Mode

- Mode: Operate (web dashboard, shared across local production on port 3001 and fixture mockup on port 3000)
- Audience: Busy Thai SMB owners and small marketing teams gathering social, competitor, and market evidence
- Primary job: Start from a business question with Raily, inspect cited live briefs, verify source items and ads, manage data connectors and queues, and share read-only client reports
- Constraints: Chronicle light default (`#EAEFF6` slate sidebar beside `#F4F7FA` elevated inset workspace, `#FDFEFF` 18px cards, `#285DD2` Cobalt Blue CTAs/series) plus topbar dark mode toggle (`#080B12` sidebar, `#0B0E15` inset workspace, `#131720` cards, `#5D92F6` Cobalt Blue); self-hosted Hanken Grotesk + JetBrains Mono (Latin/numerals) paired with Kanit (Thai script); WCAG AA contrast >= 4.5:1 across all light and dark surfaces; AGENTS.md cascade layers (`@layer reset, components, layout, scoped;`), parent-owned flex/grid gap, symmetric padding, z-index tokens, zero `!important`, zero static inline styles, explicit `<button type>`

## Direction contract

- THESIS: Refuses heavy outer card borders and warm-orange chrome; frames TrendRail after Chronicle as a cool-slate two-plane workspace where a flush `240px` `#EAEFF6` navigation rail with a `1px` `#DBE0E8` seam anchors a `#F4F7FA` main workspace (`border-radius: 0` on `<main>` so inner cards never trigger nested-card chrome) with a `56px` frosted header bar, `#FDFEFF` 18px ring-and-feather cards, and `#285DD2` Cobalt Blue / `#0593BF` Cyan analytical accents, switchable cleanly to Chronicle Dark (`#080B12` / `#0B0E15` / `#5D92F6`).
- OWN-WORLD: Chronicle light/dark token hierarchy (Light: `#EAEFF6` sidebar, `#DEE5F0` active nav item, `#F4F7FA` main canvas, `#FDFEFF` cards with `--surface-shadow`, `#DBE0E8` borders, `#285DD2` Cobalt Blue primary, `#0593BF` secondary cyan, `#0D1420` ink, `#4B5465` secondary ink, `#101E3B` auth navy panel; Dark: `#080B12` sidebar, `#1C202A` inset, `#0B0E15` canvas, `#131720` cards, `#5D92F6` primary, `#50B9DF` cyan, `#EBEFF4` ink, `#9BA5B5` secondary ink), self-hosted Hanken Grotesk (`400..700`), JetBrains Mono (`400..600` tabular numerals), and Kanit (`400..700` Thai glyph fallback).
- STORY: An owner opens TrendRail, reads status and theme controls in the sticky `56px` frosted top header of the `#F4F7FA` workspace, navigates across the flush `#EAEFF6` sidebar, collaborates with Raily on the left while reviewing highlighted insights, todos, and cobalt-cyan market vs competitor trends on the right, and inspects 53px hairline data tables across Items, Sources, Terms, and Settings.
- FIRST VIEWPORT: Desktop (`>= 1024px`) frames a flush `240px` slate sidebar beside a full-bleed `#F4F7FA` main workspace with sticky `56px` translucent header (`Search...`, status, workspace/account actions, Light/Dark toggle) and a wide collection activity chart beside source counts and the latest item. Four metric cards precede LeadStudio, where Raily chat sits beside the live brief; below `1024px` collapses into a responsive mobile bar with `>= 44px` touch targets and tabbed chat/brief switching.
- FORM: Operate dashboard shell (`Sidebar` + flush `#F4F7FA` main workspace + sticky `56px` frosted topbar + `24px/600` tight-tracking page title + segmented controls + 18px card containers + 53px hairline tables + `#101E3B` split auth panel), `seed: none (pinned)` "https://demo.shadcnstore.com/chronicle เอาแบบนี้ 1000%" (Light default + topbar Dark toggle, self-hosted Hanken Grotesk + JetBrains Mono + Kanit, overwrite DESIGN.md).
- FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance".
