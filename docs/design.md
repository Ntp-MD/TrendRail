# Design System

## Design direction: Kyoto Indigo

TrendRail uses the Kyoto Indigo two-plane workspace system with Light mode as the default (`:root`) and server-rendered cookie persistence (`trendrail-theme`) into Kyoto Indigo Dark (`:root[data-theme="dark"]`) toggled from the topbar. Light mode pairs Washi Paper surfaces with Deep Aizome Japanese Indigo brand ink, while Dark mode layers Deep Ink Night surfaces with Soft Indigo accents; saturated color stays reserved for semantic status and source identity.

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

- **Brand:** `--brand: #1E3A5F` Light / `--brand: #7EB0EC` Dark — primary button fills, active filter and Raily chips, user chat bubbles, usage bars, and focus carets.
- **Brand hover:** `--brand-hover: #162D4A` Light / `#95BFF0` Dark — hover fill for primary buttons and the Raily launcher pill.
- **Brand 400 and Brand 600:** `--brand-400: #3B6294` and `--brand-600: #162D4A` Light; `#A4C7F2` and `#5B93D6` Dark — wordmark accents and inline action links.
- **Brand tint and Brand ink:** `--brand-tint: #EFF4FA` on `--brand-ink: #1E3A5F` Light; `#142338` on `#7EB0EC` Dark — soft badge washes, running job chips, and active monitor triggers.
- **On brand:** `--on-brand: #FAF9F5` Light / `#071324` Dark — text ink on solid brand fills.
- **Inverse:** `--inverse: #121821` Light / `#F1F4F8` Dark with `--on-inverse: #FAF9F5` Light / `#0A0E14` Dark — inverted controls and high-contrast marks.
- **Brand border, ring, and selection:** `--brand-border: rgb(30 58 95 / 0.18)` Light / `rgb(126 176 236 / 0.24)` Dark, `--brand-ring: rgb(30 58 95 / 0.16)` Light / `rgb(126 176 236 / 0.24)` Dark, and `--selection: rgb(30 58 95 / 0.16)` Light / `rgb(126 176 236 / 0.24)` Dark — field outlines, focus halos, and text selection.
- **Auth panel:** `--auth-panel: #0A0E14` Light / `#111822` Dark with `--auth-panel-fg: #F1F4F8`, `--auth-panel-sub: #94A4BA`, `--auth-panel-accent: #7EB0EC`, and `--auth-panel-live: #34D399` — sticky bulk-selection bar and optional auth split showcase panel.

Secondary and chart series:

- **Chart indigos:** `--chart-1: #1E3A5F`, `--chart-2: #3B6294`, `--chart-3: #6B87AB`, `--chart-4: #9DB2CC`, and `--chart-5: #CBD4DF` in Light; `--chart-1: #7EB0EC`, `--chart-2: #5B93D6`, `--chart-3: #94A5BC`, `--chart-4: #637794`, and `--chart-5: #3D4F69` in Dark — ordered chart series and competitor pulse curves. Area fills use `--chart-area: rgb(30 58 95 / 0.10)` Light and `rgb(126 176 236 / 0.14)` Dark.

Neutral surfaces, borders, and inks:

- **Shell:** `--shell: #FAF9F5` Light / `--shell: #0A0E14` Dark — document ground and sticky sidebar rail.
- **Sidebar accent:** `--sidebar-accent: #F1EFE8` Light / `#1A2332` Dark — active sidebar link fill.
- **Canvas:** `--canvas: #FFFFFF` Light / `--canvas: #0A0E14` Dark — `<main>` workspace background; the sticky topbar overlays via `--topbar-bg: rgb(250 249 245 / 0.84)` at `84%` opacity in Light and `rgb(10 14 20 / 0.86)` at `86%` opacity in Dark with `blur(12px)`.
- **Surface:** `--surface: #FFFFFF` Light / `--surface: #111822` Dark — cards, form inputs, ghost buttons, search bar, and active segmented tabs.
- **Popover:** `--popover: #FFFFFF` Light / `#182130` Dark — raised dropdowns, mobile drawers, toasts, and dialogs.
- **Inset and Secondary:** `--inset: #F3F1EB` and `--secondary: #F1EFE8` Light; `#1C2738` for both Dark — recessed KPI and quote tiles, segmented tab tracks, row hovers, and skeleton midpoints.
- **Hairlines and control lines:** `--line: #E4E2DA` and `--line-strong: #697383` Light; `#223044` and `#7C8DA6` Dark — `1px` structural dividers and stronger input/control borders. `--control-line` is `#828B99` Light / `#74859E` Dark.
- **Ink, Sub, and Faint:** `--ink: #121821`, `--sub: #4C5666`, and `--faint: #5E6878` Light; `--ink: #F1F4F8`, `--sub: #A3B2C7`, and `--faint: #94A5BC` Dark — maintaining WCAG AA (`>= 4.5:1`) contrast in both themes without CSS inversion filters.

Semantic and channel accents:

- **Success:** `--success: #15803D` on `--success-tint: #F0FDF4` Light / `#4ADE80` on `#06291A` Dark.
- **Danger:** `--danger: #B91C1C` on `--danger-tint: #FEF2F2` Light / `#F87171` on `#2E1419` Dark.
- **Warning:** `--warning: #92400E` on `--warning-tint: #FEFCE8` Light / `#FACC15` on `#2B210E` Dark.
- **Info:** `--info: #1E40AF` on `--info-tint: #EFF6FF` Light / `#7EB0EC` on `#12233A` Dark.
- **Source indicators:** Google News and TikTok use `--src-gnews` and `--src-tiktok` (`#121821` Light / `#F1F4F8` Dark), YouTube uses `--src-youtube` (`#DC2626` Light / `#F87171` Dark), and Facebook and Meta Ads use `--src-facebook` and `--src-fbads` (`#1E40AF` Light / `#93C5FD` Dark). TikTok Ads uses `--src-ttads` (`#121821` Light / `#F1F4F8` Dark).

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
