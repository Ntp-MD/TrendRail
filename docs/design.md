# Design System

## Design direction: Kyoto Indigo

TrendRail uses the Kyoto Indigo two-plane visual system with Light mode as the default (`:root`) and server-rendered cookie persistence (`trendrail-theme`) into Kyoto Indigo Dark (`:root[data-theme="dark"]`). Light mode pairs Washi Paper surfaces with Deep Aizome Japanese Indigo brand ink, while Dark mode layers Deep Ink Night surfaces with Soft Indigo accents. Saturated color stays reserved for semantic status and source identity.

Visual and interaction craft follows [Polish UI Craft](../.agents/skills/polish-ui-craft/SKILL.md) and supports the two-tier product direction in [docs/master-plan.md](master-plan.md): a zero-friction Free No-Login Chat surface and a logged-in Workspace Command Center uniting Raily Assistant, Watchdog competitor monitoring, and private workspace knowledge. Page composition remains flexible so surfaces can be rearranged without breaking design tokens or tests.

## CSS architecture and cascade rules

Shared stylesheets load exclusively from `apps/web/app/layout.tsx` in fixed cascade order so client-side navigation never unmounts styles or triggers layout or theme shifts:

1. `apps/web/public/assets/css/variables.css` — `@font-face` declarations for self-hosted Hanken Grotesk, JetBrains Mono, and Kanit Thai plus `@layer reset` Light and Dark design tokens.
2. `apps/web/public/assets/css/base.css` — document reset, margin normalization, and base typography inside `@layer reset`.
3. `apps/web/public/assets/css/component.css` — shared semantic controls, buttons, cards, chips, tables, and Raily styles inside `@layer components`.
4. `apps/web/public/assets/css/layout.css` — responsive shell primitives, navigation chrome, and `< 1024px` mobile drawer inside `@layer layout`.
5. `apps/web/public/assets/css/scoped.css` — route- and feature-scoped rules inside `@layer scoped` without redefining top-level shared semantic classes.

Hard rules enforced by [AGENTS.md](../AGENTS.md) and `tests/node/html_css_architecture.test.cjs`:

- Declare cascade order `@layer reset, components, layout, scoped;` once across root stylesheets.
- Never use `!important`, numeric `z-index` literals (always use `--z-layer-*` tokens), or static layout/spacing inline styles.
- Control spacing from parent containers via flex or grid `gap` tokens rather than sibling outer margins; apply only uniform or axis-paired symmetric padding (never 1-side or 3-side padding).
- Preserve HTML landmarks (`<header>`, `<main>`, `<nav>`, `<section>`, `<article>`, `<aside>`), unbroken `h1` to `h4` heading order, and explicit `type` attributes on every `<button>`.
- New interactive controls use shadcn/ui primitives from `apps/web/components/ui` styled with semantic tokens from `apps/web/app/globals.css`.

## Color tokens (Light default / Dark theme)

Primary brand and emphasis:

- **Brand:** `--brand: #1E3A5F` Light / `--brand: #7EB0EC` Dark — primary button fills, active filter and Raily chips, user chat bubbles, usage bars, and focus carets.
- **Brand hover:** `--brand-hover: #162D4A` Light / `#95BFF0` Dark — hover fill for primary buttons and primary Raily controls.
- **Brand 400 and Brand 600:** `--brand-400: #3B6294` and `--brand-600: #162D4A` Light; `#A4C7F2` and `#5B93D6` Dark — wordmark accents and inline action links.
- **Brand tint and Brand ink:** `--brand-tint: #EFF4FA` on `--brand-ink: #1E3A5F` Light; `#142338` on `#7EB0EC` Dark — soft badge washes, running job chips, and active monitor triggers.
- **On brand:** `--on-brand: #FAF9F5` Light / `#071324` Dark — text ink on solid brand fills.
- **Inverse:** `--inverse: #121821` Light / `#F1F4F8` Dark with `--on-inverse: #FAF9F5` Light / `#0A0E14` Dark — inverted controls and high-contrast marks.
- **Brand border, ring, and selection:** `--brand-border: rgb(30 58 95 / 0.18)` Light / `rgb(126 176 236 / 0.24)` Dark, `--brand-ring: rgb(30 58 95 / 0.16)` Light / `rgb(126 176 236 / 0.24)` Dark, and `--selection: rgb(30 58 95 / 0.16)` Light / `rgb(126 176 236 / 0.24)` Dark.
- **Auth panel:** `--auth-panel: #0A0E14` Light / `#111822` Dark with `--auth-panel-fg: #F1F4F8`, `--auth-panel-sub: #94A4BA`, `--auth-panel-accent: #7EB0EC`, and `--auth-panel-live: #34D399`.

Secondary and chart series:

- **Chart indigos:** `--chart-1: #1E3A5F`, `--chart-2: #3B6294`, `--chart-3: #6B87AB`, `--chart-4: #9DB2CC`, and `--chart-5: #CBD4DF` in Light; `--chart-1: #7EB0EC`, `--chart-2: #5B93D6`, `--chart-3: #94A5BC`, `--chart-4: #637794`, and `--chart-5: #3D4F69` in Dark, with `--chart-area: rgb(30 58 95 / 0.10)` Light and `rgb(126 176 236 / 0.14)` Dark.

Neutral surfaces, borders, and inks:

- **Shell and Canvas:** `--shell: #FAF9F5` Light / `#0A0E14` Dark; `--canvas: #FFFFFF` Light / `#0A0E14` Dark; `--sidebar-accent: #F1EFE8` Light / `#1A2332` Dark; `--topbar-bg: rgb(250 249 245 / 0.84)` Light / `rgb(10 14 20 / 0.86)` Dark.
- **Surface, Popover, Inset, and Secondary:** `--surface: #FFFFFF` Light / `#111822` Dark; `--popover: #FFFFFF` Light / `#182130` Dark; `--inset: #F3F1EB` and `--secondary: #F1EFE8` Light / `#1C2738` Dark.
- **Hairlines and control lines:** `--line: #E4E2DA`, `--line-strong: #697383`, and `--control-line: #828B99` Light; `#223044`, `#7C8DA6`, and `#74859E` Dark.
- **Ink, Sub, and Faint:** `--ink: #121821`, `--sub: #4C5666`, and `--faint: #5E6878` Light; `#F1F4F8`, `#A3B2C7`, and `#94A5BC` Dark — maintaining WCAG AA (`>= 4.5:1`) contrast in both themes without CSS inversion filters.

Semantic and channel accents:

- **Success:** `--success: #15803D` on `--success-tint: #F0FDF4` Light / `#4ADE80` on `#06291A` Dark.
- **Danger:** `--danger: #B91C1C` on `--danger-tint: #FEF2F2` Light / `#F87171` on `#2E1419` Dark.
- **Warning:** `--warning: #92400E` on `--warning-tint: #FEFCE8` Light / `#FACC15` on `#2B210E` Dark.
- **Info:** `--info: #1E40AF` on `--info-tint: #EFF6FF` Light / `#7EB0EC` on `#12233A` Dark.
- **Source indicators:** `--src-gnews` and `--src-tiktok` (`#121821` Light / `#F1F4F8` Dark), `--src-youtube` (`#DC2626` Light / `#F87171` Dark), `--src-facebook` and `--src-fbads` (`#1E40AF` Light / `#93C5FD` Dark), and `--src-ttads` (`#121821` Light / `#F1F4F8` Dark).

## Typography, elevation, and UI consistency rules

- **Font stacks:** `--font` pairs self-hosted Hanken Grotesk and Kanit Thai (`400–700`) with at least `1.35–1.5` line-height for Thai diacritic safety; `--font-mono` uses JetBrains Mono (`400–600`) with `tabular-nums` on KPIs, prices, timestamps, and counters.
- **Type scale:** `--fs-xl: 30px`, `--fs-page: 24px`, `--fs-lg: 18px`, `--fs-md: 16px`, `--fs-body: 14px`, `--fs-meta: 13px`, and `--fs-xs: 12px`, keeping mobile inputs at least `16px`.
- **Radius and elevation:** `--radius-card` / `--radius-shell: 12px`, `--radius-inset: 8px`, `--radius-input` / `--radius-btn` / `--radius-nav` / `--radius-tag: 6px`, `--radius-sm: 4px`, and `--radius-pill: 9999px`; resting surfaces use `1px solid var(--line)` plus `--surface-shadow`, while raised overlays use `--surface-shadow-raised` and `--z-layer-*` tokens.
- **Touch and keyboard safety:** Desktop actions use `36px` (`.btn`) or `32px` (`.btn-sm`), while `< 1024px` interactive controls maintain at least a `44px` touch target (`48px` for primary touch actions) with `>= 8px` spacing and immediate visible `:focus-visible` outlines.
- **Metrics and evidence:** Show source links, freshness timestamps, and units alongside claims; distinguish missing or unavailable values from confirmed zeroes.
- **Fixture ownership:** `tests/fixtures/mock-fixtures.ts` holds generated snapshot data and `tests/fixtures/mock-previews.ts` holds explicitly labeled demonstration states. After UI edits, run `node --test tests/node/html_css_architecture.test.cjs`.
