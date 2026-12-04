# Design System and Mockup Workflow

## Design direction: Chronicle Cool-Slate

TrendRail uses the Chronicle cool-slate two-plane workspace system with Light mode as the default (`:root`) and server-rendered cookie persistence (`trendrail-theme`) into Chronicle Dark (`:root[data-theme="dark"]`) toggled from the topbar.

On desktop (`>= 1024px`), a sticky `240px` flush slate sidebar rail sits beside a full-bleed `<main>` canvas (`border-radius: 0`) topped by a sticky `56px` frosted utility header. Inside `.main-body`, `18px`-rounded cards combine `1px` hairline borders with tight ring-and-feather shadows (`--surface-shadow`), while `12px` inset tiles group KPI readings, quotes, and timeline entries. Warm-orange Finexy surfaces, nested rounded outer `<main>` shells, unlayered CSS, and `!important` overrides are explicitly prohibited.

## CSS architecture and cascade rules

Shared stylesheets load exclusively from `apps/web/app/layout.tsx` in fixed cascade order so client-side navigation never unmounts styles or triggers layout or theme shifts:

1. `apps/web/public/assets/css/variables.css` — `@font-face` declarations for self-hosted Hanken Grotesk, JetBrains Mono, and Kanit plus `@layer reset` Light and Dark design tokens.
2. `apps/web/public/assets/css/base.css` — document reset, margin normalization, and base typography inside `@layer reset`.
3. `apps/web/public/assets/css/component.css` — shared semantic controls, buttons, cards, chips, tables, and Raily styles inside `@layer components`.
4. `apps/web/public/assets/css/layout.css` — desktop two-column shell (`240px minmax(0, 1fr)`), sticky sidebar, `56px` frosted topbar, and `< 1024px` responsive drawer inside `@layer layout`.
5. `apps/web/public/assets/css/scoped.css` — route- and feature-scoped rules inside `@layer scoped` without redefining top-level shared semantic classes.

Hard rules enforced by [AGENTS.md](../AGENTS.md) and `tests/node/html_css_architecture.test.cjs`:

- Declare cascade order `@layer reset, components, layout, scoped;` once across root stylesheets.
- Never use `!important`, numeric `z-index` literals (always use `--z-layer-*` tokens), or static layout/spacing inline styles.
- Control spacing from parent containers via flex or grid `gap` tokens rather than sibling outer margins; apply only uniform or axis-paired symmetric padding (never 1-side or 3-side padding).
- Preserve HTML landmarks (`<header>`, `<main>`, `<nav>`, `<section>`, `<article>`, `<aside>`), unbroken `h1` to `h4` heading order, and explicit `type` attributes on every `<button>`.

## Color tokens (Light default / Dark theme)

Primary brand and emphasis:

- **Cobalt Brand:** `#285DD2` Light / `#5D92F6` Dark (`--brand`) — primary button fills, active filter and Raily chips, user chat bubbles, usage bars, focus carets.
- **Cobalt Hover:** `#1F4FB8` Light / `#74A3FA` Dark — hover fill for primary buttons and the Raily launcher pill.
- **Cobalt 400:** `#4B7BE5` Light / `#7CA8FF` Dark — wordmark accents and inline action links.
- **Cobalt Tint and Cobalt Ink:** `#E5EEFF` on `#1543A8` Light / `#1C2842` on `#B9D2FF` Dark — soft badge washes, running job chips, active monitor triggers.
- **On Brand:** `#F7FAFE` Light / `#070D1A` Dark — text ink on solid Cobalt fills.
- **Auth Navy:** `#101E3B` Light / `#0D1528` Dark — sticky bulk-selection bar and optional auth split showcase panel (`#F1F6FC` ink, `#7EB1FF` accent, `#56D298` live indicators).

Secondary and chart series:

- **Cyan Accent:** `#0593BF` Light / `#50B9DF` Dark (`--chart-2`) — competitor pulse curves and Facebook indicator.
- **Chart Slate 3 / 4 / 5:** `#90A5CB` / `#ADC0D8` / `#CFD8E5` Light and `#6D81A5` / `#4F5B72` / `#3A4353` Dark, paired with translucent Cobalt area fills (`rgb(40 93 210 / 0.12)` Light; `rgb(93 146 246 / 0.16)` Dark).

Neutral surfaces, borders, and inks:

- **Slate Shell:** `#EAEFF6` Light / `#080B12` Dark — document ground and sticky sidebar rail.
- **Sidebar Accent:** `#DEE5F0` Light / `#1C202A` Dark — sidebar link hover and active fill.
- **Cool Canvas:** `#F4F7FA` Light / `#0B0E15` Dark — `<main>` workspace background; sticky topbar overlays at `86%` opacity with `blur(12px)`.
- **Pure Surface:** `#FDFEFF` Light / `#131720` Dark — cards, form inputs, ghost buttons, search bar, active segmented tabs.
- **Popover Surface:** `#FDFEFF` Light / `#171C25` Dark — raised dropdowns, mobile drawers, toasts, and dialogs.
- **Inset Mist and Secondary Mist:** `#EDF0F6` and `#E9EEF5` Light / `#1C202A` and `#1E232D` Dark — recessed `12px` KPI/quote tiles, segmented tab tracks, row hovers, and skeleton midpoints.
- **Hairline Slate and Stroke Slate:** `#DBE0E8` and `#D2D8E1` Light / `#262B36` and `#2D333E` Dark — `1px` structural dividers and stronger input/control borders.
- **Abyssal Ink, Sub Slate, and Faint Slate:** `#0D1420`, `#4B5465`, `#535C6D` Light / `#EBEFF4`, `#9BA5B5`, `#8C97A8` Dark — maintaining WCAG AA (`>= 4.5:1`) contrast in both themes without CSS inversion filters.

Semantic and channel accents:

- **Success Emerald:** `#006839` on `#E7F6EE` Light / `#65C98C` on `#10291D` Dark (also TikTok Ads).
- **Danger Crimson:** `#C51D28` on `#FDECEC` Light / `#FD736F` on `#2F1418` Dark (also YouTube).
- **Warning Amber:** `#854E04` on `#FFF6E3` Light / `#E8B45E` on `#2C210E` Dark.
- **Info Cerulean:** `#005D8B` on `#E6F4FA` Light / `#6DBBE8` on `#0F2433` Dark.
- **Source indicators:** Google News (`--brand`), TikTok (`#0D1420` / `#EBEFF4`), Facebook (`#0593BF` / `#50B9DF`), Meta Ads Library (`#5B4BD6` / `#9B8CFF`).

## Typography and hierarchy

- **UI and display stack:** `"Hanken Grotesk", "Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif` (weights `400–700`, self-hosted Thai and Latin subsets).
- **Monospace and tabular numerals:** `"JetBrains Mono", ui-monospace, "Cascadia Code", "Segoe UI Mono", monospace` (`400–600`) with `font-variant-numeric: tabular-nums` on all KPIs, table numbers, prices, badge counters, and chart axes.
- **Type scale:** Display `32px` (`600`, `-0.025em`), Headline `24px` (`600`, `-0.025em`), Title `20px` (`600`, `-0.02em`), Card Title `15px` (`600`), Body `14px` (`400`, `1.5` line-height), Meta `13px`, Label and Mono `12px` (`500`).

## Layout, elevation, shapes, and components

- **Responsive shell:** Desktop (`>= 1024px`) fixes a sticky `240px` sidebar with an independently scrolling nav list and sticky footer beside `<main>` (`24px` `.main-body` padding, `24px` page section gaps). Below `1024px`, layout collapses to one column with `12px` padding, a `64px`-anchored `.mobile-nav-drawer`, and minimum `44px` touch targets.
- **Radius progression:** `18px` cards/drawers/modals, `14px` cookie banner, `12px` inset tiles and popovers, `10px` buttons/inputs/tab tracks, `8px` nav links and mini-buttons, `6px` inline code and `Ctrl+K` hints, `9999px` filter/status pills.
- **Shadow and z-index ladder:** Resting cards use `1px solid var(--line)` plus `--surface-shadow`; floating overlays and the Raily widget use `--surface-shadow-raised` and `--z-layer-*` tokens (table header `2`, bulk bar `5`, sticky topbar `20`, popovers `30`, dropdowns `40`, menus/mobile drawer `60`, toasts `80`, Raily launcher `90`, Raily overlay `95`, modals `100`, skip link `120`).
- **Components:** `36px` desktop buttons (`140ms` ease transitions, `scale(0.98)` active press), `53px` hairline data tables, segmented tab tracks, floating bottom-right Raily pill launcher (`44px`) opening a collapsible chat popover above the launcher without covering footer controls, and the Overview 12-day Bangkok-calendar activity chart plus Live Brief card.

## UI consistency rules

- **Navigation state:** the sidebar and Settings section nav use the same `--sidebar-accent` fill and ink text for the current item. The Settings nav wraps into visible rows below `1024px` instead of becoming a clipped horizontal strip.
- **Metric cards:** every KPI/stat card uses the same surface, `1px` hairline, `18px` radius, `--surface-shadow`, and label-above-value order. Values use JetBrains Mono with tabular numerals.
- **Action sizing:** page-level filter submits and resets use `.btn` (`36px` desktop); compact table utilities use `.btn-sm` (`32px`). Below `1024px`, controls, table tabs, queue chips, search triggers, and disclosure summaries keep a `44px` minimum touch target.
- **Raily safe area:** `#live-content` reserves a `72px` bottom margin so the floating launcher never covers the last row, form field, or primary action.
- **Persona setup:** the three onboarding steps are semantic sections with `h5` headings, not `fieldset`/`legend` pairs. Step cards keep the shared card fill, `12px` padding, and a `12px` gap between steps.


## Mockup workflow and fixture ownership

- The mockup variant (`npm run dev:mockup` at `http://127.0.0.1:3000/`) renders every route using static fixture data with zero login and zero Supabase or `/api/` requests.
- `apps/web/lib/mock/fixtures.ts` holds generated snapshot data produced by `scripts/generate_fixtures.mjs`. Never hand-edit generated blocks or copy private production workspace data into fixtures without owner approval.
- `apps/web/lib/mock/previews.ts` holds hand-maintained demonstration states (source connections, AI outputs, Raily brief/todos/chat, business profile, quota).
- After UI or fixture edits, run `npm run audit:mockup` (`python scripts/smoke_mockup.py`) to verify all `/live` routes render cleanly in headless Chromium without Supabase or `/api/` network calls, and run `node --test tests/node/html_css_architecture.test.cjs`.
