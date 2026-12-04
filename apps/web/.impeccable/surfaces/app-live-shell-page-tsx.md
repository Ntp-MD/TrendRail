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
- Constraints: Light-only palette (no dark mode or UI preference toggles); self-hosted Kanit typography (400, 500, 600); WCAG AA contrast >= 4.5:1 across all surfaces; AGENTS.md cascade layers (`@layer reset, components, layout, scoped;`), parent-owned flex/grid gap, symmetric padding, z-index tokens, zero `!important`, zero static inline styles, explicit `<button type>`

## Direction contract

- THESIS: Refuses cramped grey SaaS boxes and generic AI glow gradients; frames TrendRail as a warm-neutral architectural workspace where `#EAEAEA` canvas separation lets `#FFFFFF` 22px cards and `#F4F4F4` sidebar chrome breathe without heavy drop shadows, reserving `#F05A28` / `#D9440F` orange strictly for active brand identity, primary highlights, and trend signals.
- OWN-WORLD: Finexy-inspired light token hierarchy (`#EAEAEA` canvas, `#F4F4F4` shell rail, `#FFFFFF` 22px cards with 1px `#EAEAEA` hairlines, `#F5F5F5` 16px inset tiles, `#181818` inverse utility buttons, `#D9440F` / `#F05A28` signature orange highlights and focus ring, `#141414` ink, `#575757` secondary ink for WCAG AA), Kanit 400/500/600 with tight tracking (`-0.025em` headings, `-0.006em` body) and tabular numerals.
- STORY: An owner opens TrendRail, immediately distinguishes navigation chrome (`#F4F4F4`) from active work (`#FFFFFF`), chats with Raily on the left while scanning today's hero highlight, To-dos, and market-vs-competitor pulse chart on the right, and navigates seamlessly to Items, Sources, Settings, or Client Shares with consistent controls.
- FIRST VIEWPORT: Desktop (`>= 1024px`) frames a `240px` sticky `#F4F4F4` sidebar beside a max-`1600px` main workspace with top search/status/account bar and the two-column LeadStudio (`Raily` chat + `Live Brief` hero, To-dos, and signals); below `1024px` collapses the sidebar into a compact top mobile navigation bar with 44px touch targets and tabbed chat/brief switching.
- FORM: Operate dashboard shell (fixed sticky rail + top utility bar + two-pane LeadStudio + structured data tables with 57px airy rows), `seed: none (pinned)` "ref คือ C:\\Users\\ITOP\\OpenBot\\Agents\\agent-7853db46-646e-4d8d-9076-cbf59eea5c37\\finexy-design.md".
- FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance".
