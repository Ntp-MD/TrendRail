# Design System

## Design direction: Chronicle Monochrome Zinc

TrendRail uses the Chronicle Monochrome Zinc two-plane workspace system with Light mode as the default (`:root`) and server-rendered cookie persistence (`trendrail-theme`) into Chronicle Dark (`:root[data-theme="dark"]`) toggled from the topbar. The palette pairs a neutral zinc shell with a near-black brand in Light mode and a near-white brand in Dark mode; saturated color stays reserved for semantic status and source identity.

On desktop (`>= 1024px`), a sticky sidebar sits beside a full-bleed `<main>` canvas with a sticky `56px` utility header. The sidebar is `256px` from `1280px` up and narrows to `224px` between `1024px` and `1279px`, preserving content width on smaller laptops. The content caps at `90rem`, leaving wider side gutters on large screens. One workspace palette supports different page compositions, with a distinct reading area for the brief, ruled lists for comparison and recovery, a form workspace for editing, and a document layout for shared reports.

## CSS architecture and cascade rules

Shared stylesheets load exclusively from `apps/web/app/layout.tsx` in fixed cascade order so client-side navigation never unmounts styles or triggers layout or theme shifts:

1. `apps/web/public/assets/css/variables.css` — `@font-face` declarations for self-hosted Hanken Grotesk, JetBrains Mono, and Kanit Thai plus `@layer reset` Light and Dark design tokens.
2. `apps/web/public/assets/css/base.css` — document reset, margin normalization, and base typography inside `@layer reset`.
3. `apps/web/public/assets/css/component.css` — shared semantic controls, buttons, cards, chips, tables, and Raily styles inside `@layer components`.
4. `apps/web/public/assets/css/layout.css` — desktop two-column shell (`256px minmax(0, 1fr)`, narrowing to `224px` at `1024px–1279px`), sticky sidebar, `56px` frosted topbar, and `< 1024px` responsive drawer inside `@layer layout`.
5. `apps/web/public/assets/css/scoped.css` — route- and feature-scoped rules inside `@layer scoped` without redefining top-level shared semantic classes.

Hard rules enforced by [AGENTS.md](../AGENTS.md) and `tests/node/html_css_architecture.test.cjs`:

- Declare cascade order `@layer reset, components, layout, scoped;` once across root stylesheets.
- Never use `!important`, numeric `z-index` literals (always use `--z-layer-*` tokens), or static layout/spacing inline styles.
- Control spacing from parent containers via flex or grid `gap` tokens rather than sibling outer margins; apply only uniform or axis-paired symmetric padding (never 1-side or 3-side padding).
- Preserve HTML landmarks (`<header>`, `<main>`, `<nav>`, `<section>`, `<article>`, `<aside>`), unbroken `h1` to `h4` heading order, and explicit `type` attributes on every `<button>`.

## Color tokens (Light default / Dark theme)

Primary brand and emphasis:

- **Brand:** `--brand: #18181B` Light / `--brand: #FAFAFA` Dark — primary button fills, active filter and Raily chips, user chat bubbles, usage bars, and focus carets.
- **Brand hover:** `--brand-hover: #27272A` Light / `#E4E4E7` Dark — hover fill for primary buttons and the Raily launcher pill.
- **Brand 400 and Brand 600:** `--brand-400: #3F3F46` and `--brand-600: #18181B` Light; `#D4D4D8` and `#FAFAFA` Dark — wordmark accents and inline action links.
- **Brand tint and Brand ink:** `--brand-tint: #F4F4F5` on `--brand-ink: #18181B` Light; `#27272A` on `#FAFAFA` Dark — soft badge washes, running job chips, and active monitor triggers.
- **On brand:** `--on-brand: #FAFAFA` Light / `#18181B` Dark — text ink on solid brand fills.
- **Inverse:** `--inverse: #18181B` Light / `#FAFAFA` Dark with `--on-inverse: #FAFAFA` Light / `#18181B` Dark — inverted controls and high-contrast marks.
- **Brand border, ring, and selection:** `--brand-border: rgb(24 24 27 / 0.12)` Light / `rgb(250 250 250 / 0.14)` Dark, `--brand-ring: rgb(24 24 27 / 0.10)` Light / `rgb(250 250 250 / 0.14)` Dark, and `--selection: rgb(24 24 27 / 0.14)` Light / `rgb(250 250 250 / 0.18)` Dark — field outlines, focus halos, and text selection.
- **Auth panel:** `--auth-panel: #09090B` Light / `#121215` Dark with `--auth-panel-fg: #FAFAFA`, `--auth-panel-sub: #A1A1AA`, `--auth-panel-accent: #FAFAFA`, and `--auth-panel-live: #22C55E` — sticky bulk-selection bar and optional auth split showcase panel.

Secondary and chart series:

- **Chart greys:** `--chart-1: #18181B`, `--chart-2: #52525B`, `--chart-3: #71717A`, `--chart-4: #A1A1AA`, and `--chart-5: #D4D4D8` in Light; `--chart-1: #FAFAFA`, `--chart-2: #D4D4D8`, `--chart-3: #A1A1AA`, `--chart-4: #71717A`, and `--chart-5: #52525B` in Dark — ordered chart series and competitor pulse curves. Area fills use `--chart-area: rgb(24 24 27 / 0.08)` Light and `rgb(250 250 250 / 0.10)` Dark.

Neutral surfaces, borders, and inks:

- **Shell:** `--shell: #FAFAFA` Light / `--shell: #09090B` Dark — document ground and sticky sidebar rail.
- **Sidebar accent:** `--sidebar-accent: #F4F4F5` Light / `#27272A` Dark — active sidebar link fill.
- **Canvas:** `--canvas: #FFFFFF` Light / `--canvas: #09090B` Dark — `<main>` workspace background; the sticky topbar overlays at `80%` opacity in Light and `85%` in Dark with `blur(12px)`.
- **Surface:** `--surface: #FFFFFF` Light / `--surface: #121215` Dark — cards, form inputs, ghost buttons, search bar, and active segmented tabs.
- **Popover:** `--popover: #FFFFFF` Light / `#18181B` Dark — raised dropdowns, mobile drawers, toasts, and dialogs.
- **Inset and Secondary:** `--inset: #F4F4F5` and `--secondary: #F4F4F5` Light; `#27272A` for both Dark — recessed KPI and quote tiles, segmented tab tracks, row hovers, and skeleton midpoints.
- **Hairlines and control lines:** `--line: #E4E4E7` and `--line-strong: #71717A` Light; `#27272A` and `#85858E` Dark — `1px` structural dividers and stronger input/control borders. `--control-line` is `#8A8A93` Light / `#6E6E77` Dark.
- **Ink, Sub, and Faint:** `--ink: #09090B`, `--sub: #52525B`, and `--faint: #686870` Light; `--ink: #FAFAFA`, `--sub: #A1A1AA`, and `--faint: #94949D` Dark — maintaining WCAG AA (`>= 4.5:1`) contrast in both themes without CSS inversion filters.

Semantic and channel accents:

- **Success:** `--success: #15803D` on `--success-tint: #F0FDF4` Light / `#4ADE80` on `#052E16` Dark.
- **Danger:** `--danger: #B91C1C` on `--danger-tint: #FEF2F2` Light / `#F87171` on `#2F1418` Dark.
- **Warning:** `--warning: #92400E` on `--warning-tint: #FEFCE8` Light / `#FACC15` on `#2C210E` Dark.
- **Info:** `--info: #1D4ED8` on `--info-tint: #EFF6FF` Light / `#60A5FA` on `#0F2433` Dark.
- **Source indicators:** Google News and TikTok use `--src-gnews` and `--src-tiktok` (`#18181B` Light / `#FAFAFA` Dark), YouTube uses `--src-youtube` (`#DC2626` Light / `#F87171` Dark), and Facebook and Meta Ads use `--src-facebook` and `--src-fbads` (`#2563EB` Light / `#93C5FD` Dark). TikTok Ads uses `--src-ttads` (`#18181B` Light / `#FAFAFA` Dark).

## Typography and hierarchy

- **UI and display stack:** `--font: "Hanken Grotesk", "Kanit Thai", ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"` with self-hosted Hanken Grotesk Latin and Kanit Thai subsets at weights `400–700`.
- **Monospace and tabular numerals:** `--font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace` (`400–600`) with `font-variant-numeric: tabular-nums` on KPIs, table numbers, prices, badge counters, and chart axes.
- **Type scale:** `--fs-xl: 30px` for standalone display, `--fs-page: 24px` for page titles, `--fs-lg: 18px` for section headings, `--fs-section` and `--fs-md: 16px` for card and subsection titles, `--fs-body: 14px` for body text with `--lh-body: 1.5`, `--fs-meta: 13px` for metadata, and `--fs-xs: 12px` for labels and mono captions.
- **Heading hierarchy:** `h1` renders at `24px` with `600`, `-0.025em`, and a `1.3` line height; `h2` at `18px` with `600`, `-0.02em`, and `--lh-tight: 1.25`; `h3` at `16px` with `600`, `-0.015em`, and a `1.3` line height; and `h4` at `14px` with `600` and the body line height.

## Layout, elevation, shapes, and components

- **Responsive shell:** Desktop (`>= 1024px`) fixes a sticky `256px` sidebar from `1280px` up and a `224px` sidebar between `1024px` and `1279px`, with an independently scrolling nav list and sticky footer beside `<main>` (`24px` `.main-body` padding, `24px` page section gaps). Below `1024px`, layout collapses to one column with `16px` padding, a `64px`-anchored `.mobile-nav-drawer`, and minimum `44px` touch targets. The topbar compacts its gaps and search padding at `479px` and below.
- **Radius progression:** `--radius-card` and `--radius-shell` at `12px` for cards, dialogs, drawers, and the cookie banner; `--radius-inset` at `8px` for inset tiles and popovers; `--radius-input`, `--radius-btn`, `--radius-nav`, and `--radius-tag` at `6px` for buttons, inputs, tab tracks, and nav links; `--radius-sm` at `4px` for inline code and keyboard hints; and `--radius-pill` at `9999px` for filter and status pills.
- **Shadow and z-index ladder:** Resting cards use `1px solid var(--line)` plus `--surface-shadow`; floating overlays and the Raily widget use `--surface-shadow-raised` and `--z-layer-*` tokens (table `2`, sticky bulk bar `5`, sticky topbar `20`, popovers `30`, dropdowns `40`, menus and mobile drawer `60`, toasts `80`, Raily launcher `90`, Raily overlay `95`, modals `100`, skip link `120`).
- **Components:** `36px` desktop buttons (`140ms` ease transitions, `scale(0.98)` active press), `53px` hairline data tables, segmented tab tracks, floating bottom-right Raily pill launcher (`44px`) opening a collapsible chat popover above the launcher without covering footer controls, and the Overview 12-day Bangkok-calendar activity chart plus Live Brief card.

## UI consistency rules

- **Navigation state:** the sidebar and Settings section nav use the same `--sidebar-accent` fill and ink text for the current item. The Settings nav wraps into visible rows below `1024px` instead of becoming a clipped horizontal strip.
- **Metrics and evidence:** use a shared background and hairlines for grouped readings, tabular numerals for comparable values, and a bar only when its length represents a meaningful share or magnitude. Keep dates, sources, links, and available actions alongside the reading they explain.
- **Keyboard focus:** interactive controls have an immediate visible outline. Field edges use `--control-line` in both themes, with lighter divider tokens reserved for secondary structure.
- **Action sizing:** page-level filter submits and resets use `.btn` (`36px` desktop); compact table utilities use `.btn-sm` (`32px`). Below `1024px`, controls, table tabs, queue chips, search triggers, and disclosure summaries keep a `44px` minimum touch target.
- **Raily safe area:** `#live-content` reserves a `72px` bottom margin so the floating launcher never covers the last row, form field, or primary action.
- **Persona setup:** the three onboarding steps are semantic sections with `h5` headings, not `fieldset`/`legend` pairs. Step cards keep the shared card fill, `12px` padding, and a `12px` gap between steps.


## Fixture ownership

- `tests/fixtures/mock-fixtures.ts` holds generated snapshot data used by Node tests. Never hand-edit generated blocks or copy private production workspace data into fixtures without owner approval.
- `tests/fixtures/mock-previews.ts` holds hand-maintained demonstration states (source connections, AI outputs, Raily brief/todos/chat, business profile, quota).
- After UI edits, run `node --test tests/node/html_css_architecture.test.cjs`.
