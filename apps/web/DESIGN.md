---
name: TrendRail
description: Cool-slate Chronicle operate workspace pairing a flush 240px slate sidebar, 56px frosted topbar, and 18px Cobalt Blue cards across Light default and Dark themes with Hanken Grotesk, JetBrains Mono, and Kanit typography.
colors:
  cobalt-brand: "#285DD2"
  cobalt-hover: "#1F4FB8"
  cobalt-400: "#4B7BE5"
  cobalt-tint: "#E5EEFF"
  cobalt-ink: "#1543A8"
  on-brand: "#F7FAFE"
  cyan-accent: "#0593BF"
  slate-shell: "#EAEFF6"
  sidebar-accent: "#DEE5F0"
  cool-canvas: "#F4F7FA"
  pure-surface: "#FDFEFF"
  inset-mist: "#EDF0F6"
  secondary-mist: "#E9EEF5"
  hairline-slate: "#DBE0E8"
  stroke-slate: "#D2D8E1"
  abyssal-ink: "#0D1420"
  sub-slate: "#4B5465"
  faint-slate: "#535C6D"
  inverse-hover: "#1E293B"
  auth-navy: "#101E3B"
  auth-panel-fg: "#F1F6FC"
  auth-panel-sub: "#B9C8DF"
  auth-panel-accent: "#7EB1FF"
  auth-panel-live: "#56D298"
  chart-slate-3: "#90A5CB"
  chart-slate-4: "#ADC0D8"
  chart-slate-5: "#CFD8E5"
  success-emerald: "#006839"
  success-tint: "#E7F6EE"
  danger-crimson: "#C51D28"
  danger-tint: "#FDECEC"
  warning-amber: "#854E04"
  warning-tint: "#FFF6E3"
  info-cerulean: "#005D8B"
  info-tint: "#E6F4FA"
  source-fbads: "#5B4BD6"
  dark-shell: "#080B12"
  dark-canvas: "#0B0E15"
  dark-surface: "#131720"
  dark-popover: "#171C25"
  dark-inset: "#1C202A"
  dark-secondary: "#1E232D"
  dark-line: "#262B36"
  dark-line-strong: "#2D333E"
  dark-ink: "#EBEFF4"
  dark-sub: "#9BA5B5"
  dark-faint: "#8C97A8"
  dark-inverse-hover: "#D6DFEB"
  dark-on-inverse: "#070D1A"
  dark-cobalt-brand: "#5D92F6"
  dark-cobalt-400: "#7CA8FF"
  dark-cobalt-hover: "#74A3FA"
  dark-cobalt-tint: "#1C2842"
  dark-cobalt-ink: "#B9D2FF"
  dark-cyan-accent: "#50B9DF"
  dark-auth-navy: "#0D1528"
  dark-chart-3: "#6D81A5"
  dark-chart-4: "#4F5B72"
  dark-chart-5: "#3A4353"
  dark-success: "#65C98C"
  dark-success-tint: "#10291D"
  dark-danger: "#FD736F"
  dark-danger-tint: "#2F1418"
  dark-warning: "#E8B45E"
  dark-warning-tint: "#2C210E"
  dark-info: "#6DBBE8"
  dark-info-tint: "#0F2433"
  dark-source-fbads: "#9B8CFF"
typography:
  display:
    fontFamily: '"Hanken Grotesk", "Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "32px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.025em"
  headline:
    fontFamily: '"Hanken Grotesk", "Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "24px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.025em"
  title:
    fontFamily: '"Hanken Grotesk", "Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  body:
    fontFamily: '"Hanken Grotesk", "Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.006em"
  label:
    fontFamily: '"Hanken Grotesk", "Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  mono:
    fontFamily: '"JetBrains Mono", ui-monospace, "Cascadia Code", "Segoe UI Mono", monospace'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
rounded:
  card: "18px"
  shell: "14px"
  inset: "12px"
  input: "10px"
  btn: "10px"
  nav: "8px"
  tag: "8px"
  sm: "6px"
  pill: "9999px"
spacing:
  space-1: "4px"
  space-1h: "6px"
  space-2: "8px"
  space-2h: "10px"
  space-3: "12px"
  space-3h: "14px"
  space-4: "16px"
  space-4h: "18px"
  space-5: "24px"
  space-6: "32px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-brand}"
    textColor: "{colors.on-brand}"
    typography: "{typography.body}"
    rounded: "{rounded.btn}"
    padding: "8px 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-hover}"
    textColor: "{colors.on-brand}"
  button-ghost:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.abyssal-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.btn}"
    padding: "8px 16px"
    height: "36px"
  button-ghost-hover:
    backgroundColor: "{colors.inset-mist}"
    textColor: "{colors.abyssal-ink}"
  button-danger:
    backgroundColor: "{colors.danger-crimson}"
    textColor: "{colors.on-brand}"
    typography: "{typography.body}"
    rounded: "{rounded.btn}"
    padding: "8px 16px"
    height: "36px"
  icon-button:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.sub-slate}"
    rounded: "{rounded.btn}"
    width: "34px"
    height: "34px"
  card-surface:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.abyssal-ink}"
    rounded: "{rounded.card}"
    padding: "18px"
  inset-tile:
    backgroundColor: "{colors.inset-mist}"
    textColor: "{colors.abyssal-ink}"
    rounded: "{rounded.inset}"
    padding: "12px"
  input-field:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.abyssal-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.input}"
    padding: "8px 12px"
    height: "38px"
  chip-filter:
    backgroundColor: "{colors.pure-surface}"
    textColor: "{colors.abyssal-ink}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
    height: "32px"
  chip-filter-active:
    backgroundColor: "{colors.cobalt-brand}"
    textColor: "{colors.on-brand}"
  pill-status:
    backgroundColor: "{colors.inset-mist}"
    textColor: "{colors.sub-slate}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  nav-item:
    backgroundColor: "{colors.slate-shell}"
    textColor: "{colors.abyssal-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.nav}"
    padding: "6px 10px"
    height: "36px"
  nav-item-active:
    backgroundColor: "{colors.sidebar-accent}"
    textColor: "{colors.abyssal-ink}"
  auth-panel:
    backgroundColor: "{colors.auth-navy}"
    textColor: "{colors.auth-panel-fg}"
    rounded: "{rounded.card}"
    padding: "32px"
---

# Design System: TrendRail

## Overview

**Creative North Star: "The Cool-Slate Intelligence Ledger"**

TrendRail is an evidence-first social and market intelligence workspace built around Chronicle's cool-slate two-plane architecture. On desktop, a flush `240px` slate navigation rail (`#EAEFF6` in Light default; `#080B12` in Dark) meets a full-bleed elevated main workspace (`#F4F7FA` Light; `#0B0E15` Dark) along a crisp `1px` border seam, topped by a sticky `56px` frosted utility header. Inside that canvas, `18px`-rounded cards (`#FDFEFF` Light; `#131720` Dark) pair `1px` structural hairlines with whisper-thin ring-and-feather shadows, while recessed `12px` inset tiles group KPI readings, evidence quotes, and queue details without visual clutter.

Self-hosted `Hanken Grotesk` (`400–700`) and `JetBrains Mono` (`400–600`, tabular numerals) pair with self-hosted `Kanit` (`400–700`) so English controls and Thai market source snippets align cleanly on first paint. Cobalt Blue (`#285DD2` Light; `#5D92F6` Dark) anchors primary actions, brand marks, active filter chips, and primary market trend curves, paired with Cyan (`#0593BF` Light; `#50B9DF` Dark) for competitor comparisons. The system explicitly rejects warm-orange Finexy chrome, rounded outer card wrappers on `<main>`, heavy opaque drop shadows, unlayered CSS, and `!important` overrides.

**Key Characteristics:**
- Cool-slate two-plane hierarchy pairing a flush `240px` sidebar rail (`#EAEFF6` / `#080B12`) with a full-bleed canvas (`#F4F7FA` / `#0B0E15`), sticky `56px` frosted topbar, and `18px` elevated cards (`#FDFEFF` / `#131720`).
- Light default theme (`:root`) with server-rendered cookie persistence and instant topbar toggle into Chronicle Dark (`:root[data-theme="dark"]`), maintaining WCAG AA contrast across every surface and badge.
- Tri-font self-hosted stack combining `Hanken Grotesk` for Latin UI, `Kanit` for Thai script, and `JetBrains Mono` (`tabular-nums`) for KPI numbers, price quotes, timestamps, code chips, and chart axes.
- Dual-tier ring-and-feather shadow discipline where resting cards carry a subtle micro-ring shadow while popovers, dialogs, drawers, and the floating Raily assistant rise onto deeper raised elevation.

## Colors

A crisp cool-slate neutral hierarchy across Light and Dark modes where Cobalt Blue leads high-signal interactions and Cyan provides clear secondary analytical contrast.

### Primary
- **Cobalt Brand** (`#285DD2`; Dark `#5D92F6`): Primary button fills, brand monogram tile, active filter and Raily chips, user chat bubbles, usage progress fills, focus ring borders, and form carets.
- **Cobalt Hover** (`#1F4FB8`; Dark `#74A3FA`): Hover fill for primary buttons and the floating Raily launcher pill.
- **Cobalt 400** (`#4B7BE5`; Dark `#7CA8FF`): Lighter cobalt step supporting wordmark accents, inline action links, and active settings navigation states (`#285DD2` Light / `#7CA8FF` Dark).
- **Cobalt Tint** (`#E5EEFF`; Dark `#1C2842`): Soft ice-blue fill for card icon badges, running job chips, user avatars, `New` status pills, active price-monitor buttons, and active mobile nav items.
- **Cobalt Ink** (`#1543A8`; Dark `#B9D2FF`): High-contrast cobalt ink paired on **Cobalt Tint** (`#E5EEFF` / `#1C2842`) washes.
- **On Brand** (`#F7FAFE`; Dark `#070D1A`): High-contrast foreground ink for Cobalt Brand buttons, active filter chips, and user chat bubbles.
- **Auth Navy** (`#101E3B`; Dark `#0D1528`): Deep navy background reserved for the login split brand panel and sticky bulk-selection action bar, paired with **Auth Panel Foreground** (`#F1F6FC`), **Auth Panel Sub** (`#B9C8DF`), **Auth Panel Accent** (`#7EB1FF`), and **Auth Panel Live** (`#56D298`).

### Secondary
- **Cyan Accent** (`#0593BF`; Dark `#50B9DF`): Secondary analytical curve for competitor pulse trends and the Facebook channel indicator.
- **Chart Slate Scale**: Supporting multi-series steps using **Chart Slate 3** (`#90A5CB`; Dark `#6D81A5`), **Chart Slate 4** (`#ADC0D8`; Dark `#4F5B72`), and **Chart Slate 5** (`#CFD8E5`; Dark `#3A4353`), alongside low-opacity Cobalt area fills (`rgb(40 93 210 / 0.12)` Light; `rgb(93 146 246 / 0.16)` Dark).

### Neutral
- **Slate Shell** (`#EAEFF6`; Dark `#080B12`): Persistent desktop sidebar rail and document body ground.
- **Sidebar Accent** (`#DEE5F0`; Dark `#1C202A`): Hover and active background fill for sidebar navigation items.
- **Cool Canvas** (`#F4F7FA`; Dark `#0B0E15`): Main workspace column background behind cards and the Raily drawer header/footer; the sticky topbar renders over this plane at `86%` opacity (`rgb(244 247 250 / 0.86)` Light; `rgb(11 14 21 / 0.86)` Dark) with `blur(12px)`.
- **Pure Surface** (`#FDFEFF`; Dark `#131720`): Primary card surface, form input fill, ghost button background, workspace search box, and active segmented tab fill.
- **Popover Surface** (`#FDFEFF`; Dark `#171C25`): Slightly lifted surface in Dark mode for dropdown menus, source pickers, mobile drawers, toasts, and dialogs.
- **Inset Mist** (`#EDF0F6`; Dark `#1C202A`): Recessed `12px`-radius tile background for KPI stats, empty states, records, timeline entries, segmented tab tracks, table row hover washes, and disabled controls.
- **Secondary Mist** (`#E9EEF5`; Dark `#1E232D`): Shimmer skeleton midpoint and term pill hover state.
- **Hairline Slate** (`#DBE0E8`; Dark `#262B36`): `1px` border separating the sidebar seam, topbar bottom edge, cards, tables, and dividers.
- **Stroke Slate** (`#D2D8E1`; Dark `#2D333E`): Stronger `1px` control border for inputs, selects, textareas, hover borders, and scrollbars.
- **Abyssal Ink** (`#0D1420`; Dark `#EBEFF4`): Primary text ink for headings, body copy, active nav links, and the TikTok channel indicator.
- **Sub Slate** (`#4B5465`; Dark `#9BA5B5`): Secondary ink for field labels, table column headers, muted metadata, card subtitles, and resting icons.
- **Faint Slate** (`#535C6D`; Dark `#8C97A8`): Tertiary ink for release stamps, placeholders, chart X-axis labels, timestamps, and strikethrough old prices.

### Semantic & Source Accents
- **Success Emerald** (`#006839`; Dark `#65C98C`): Verified status pills, live freshness dots, completed onboarding steps, and TikTok Ads channel accents, paired with **Success Tint** (`#E7F6EE`; Dark `#10291D`) washes.
- **Danger Crimson** (`#C51D28`; Dark `#FD736F`): Destructive actions, failed states, error alerts, and the YouTube channel accent, paired with **Danger Tint** (`#FDECEC`; Dark `#2F1418`) washes.
- **Warning Amber** (`#854E04`; Dark `#E8B45E`): Stale freshness dots, abstained verification badges, and watch-horizon pills, paired with **Warning Tint** (`#FFF6E3`; Dark `#2C210E`) washes.
- **Info Cerulean** (`#005D8B`; Dark `#6DBBE8`): Informational pills, paired with **Info Tint** (`#E6F4FA`; Dark `#0F2433`) washes.
- **Channel Identity Accents**: YouTube (`#C51D28` / `#FD736F`), Google News (Cobalt Chart 1 `#285DD2` / `#5D92F6`), TikTok (Abyssal Ink `#0D1420` / `#EBEFF4`), Facebook (Cyan Chart 2 `#0593BF` / `#50B9DF`), Meta Ads Library (`#5B4BD6` / `#9B8CFF`), and TikTok Ads (Success Emerald `#006839` / `#65C98C`).

### Named Rules
**The Signal-Not-Wash Rule.** Reserve saturated Cobalt Brand (`#285DD2` / `#5D92F6`) and semantic fills for compact interactive controls, status pills, active filter chips, and data strokes; keep large workspace cards on Pure Surface (`#FDFEFF` / `#131720`) so high-signal data stands out immediately.

**The Dual-Theme Contrast Parity Rule.** Every ink, tinted badge, border, and shadow token must adapt via `:root[data-theme="dark"]` overrides rather than CSS inversion filters, preserving `>= 4.5:1` readable contrast in both Light and Dark themes.

## Typography

**Display & Body Font:** `"Hanken Grotesk", "Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`
**Mono / Numerals Font:** `"JetBrains Mono", ui-monospace, "Cascadia Code", "Segoe UI Mono", monospace`

**Character:** Crisp neo-grotesque proportions from Hanken Grotesk carry English dashboard navigation and headlines cleanly, while self-hosted Kanit handles Thai script seamlessly within the same stack and JetBrains Mono locks every metric, price, timestamp, and query tag onto tabular columns.

### Hierarchy
- **Display** (`600`, `32px`, `1.3` line-height, `-0.025em` tracking): Standalone retired and notice page headings.
- **Headline** (`600`, `24px`, `1.3` line-height, `-0.025em` tracking): Shell page `h1` headings and prominent KPI, brief, summary, and price figures (`JetBrains Mono` `tabular-nums`).
- **Title** (`600`, `20px`, `1.25` line-height, `-0.02em` tracking): Section `h2` headings and login brand panel headline, supported by `17px` (`--fs-md`) loading titles and analysis leads and `15px` (`600` weight, `1.3` line-height, `-0.015em` tracking) `h3` card headings and brand wordmark.
- **Body** (`400`, `14px`, `1.5` line-height, `-0.006em` tracking, `52–72ch` max measure in prose and legal copy): Workspace prose, form controls, navigation links, table cells, and chat transcripts, paired with `13px` (`--fs-meta`) secondary labels, table headers, subtitles, breadcrumbs, and chips.
- **Label & Mono** (`500`–`600`, `12px`, `1.4` line-height): Compact status pills, sidebar section headings, nav badge counters, inline `code` tags (`2px 6px` padding, `6px` radius, `1px` border), chart X-axis ticks, and `11px` keyboard hints (`⌘K`) and SVG axis labels.

### Named Rules
**The Tabular Monospace Alignment Rule.** Numeric KPIs, data-table metric columns, price readings, usage counters, badge counts, and chart axes always use `JetBrains Mono` with `font-variant-numeric: tabular-nums` so numbers align vertically and never jitter when live data updates.

**The Bilingual Script Pairing Rule.** Serve Hanken Grotesk, JetBrains Mono, and the Kanit Thai subsets locally. The browser requests each face when the page uses its script and weight.

## Layout

Desktop (`>= 1024px`) frames the authenticated workspace as a full-bleed two-column CSS Grid (`240px minmax(0, 1fr)`, zero outer padding, zero column gap): a flush sticky `240px` sidebar (`12px` padding, `12px` vertical gap, `1px` right border) sits beside a full-bleed `<main>` column (`border-radius: 0`, `padding: 0`) so inner cards never create nested-card chrome. The main column opens with a sticky `56px` translucent frosted topbar (`8px 24px` padding) housing the desktop sidebar toggle, breadcrumb, vertical divider, usage/freshness cluster, `240px` `⌘K` search field, workspace switcher, onboarding trigger, Light/Dark theme toggle, and account menu, followed by `.main-body` (`width: 100%`, centered, `24px` padding, `16px` vertical gap) and `24px`-gapped `.page` sections.

Route layouts adapt cleanly across operational views:
- **Overview** opens with a 2:1 grid. The main card shows daily collection counts for the twelve days ending on the latest dated item in scope, using Bangkok calendar days. The adjacent cards show the source distribution and latest item. Four metric cards summarize the full selection. On phones the cards stack above Live Brief.
- **LeadStudio** keeps Live Brief in the dashboard. The bottom-right Raily button opens the business conversation above the launcher. Product help remains available inside the widget on supported deployments.
- **Evidence, Monitor & Settings**: Overview secondary grids run `1.5fr / 1fr`; Price Monitor splits `1fr / 1.1fr`; Settings places a `220px` sticky section nav (`top: 72px`) beside a `1fr` stack (`52ch` helper prose).
- **Card & Directory Grids**: KPI grids (`minmax(200px, 1fr)`), form grids (`minmax(220px, 1fr)`), source connector cards (`minmax(300px, 1fr)`), and term rank grids (`minmax(220px, 1fr)`) reflow fluidly without horizontal overflow.
- **Standalone Shells**: Login and device pairing center inside `1120px` (`1fr / 440px` split); notice pages center inside `720px`; legal and client share reports center inside `1040px`.

Below `1024px`, the grid collapses to a single column (`minmax(0, 1fr)`): the desktop sidebar hides, `.main-body` tightens to `12px` padding and `12px` gap, the `56px` topbar condenses (`8px 12px` padding, hiding breadcrumbs, status metrics, `⌘K` kbd hint, and mockup/version pills so the search bar flexes fluidly), a `44px` menu trigger opens a fixed full-width `.mobile-nav-drawer` (`top: 64px`, `12px` side insets, `18px` radius), LeadStudio introduces mobile `Chat` / `Brief` tabs, all touch targets expand to `44px` minimum height, and wide table columns fold into inline row metrics and action rows.

### Named Rules
**The Flush-Frame Two-Plane Rule.** Keep `<main>` flush (`border-radius: 0`, `padding: 0`) beside the `1px`-bordered `240px` sidebar rail so `18px` cards sit cleanly on the `#F4F7FA` / `#0B0E15` canvas without double-framed outer corners.

**The Parent-Owned Rhythm Rule.** Control all vertical and horizontal spacing through parent flex/grid `gap` tokens (`24px` page sections, `16px` card internals, `8px` control groups, `4px` field stacks) and symmetric uniform or axis-paired padding—never child outer margins or 1- or 3-side padding.

## Elevation & Depth

Chronicle pairs a whisper-thin ring-and-feather resting shadow (`--surface-shadow`) with `1px` hairline borders on cards and active tabs, stepping up to a deeper raised shadow (`--surface-shadow-raised`) for floating popovers, dialogs, drawers, toasts, and the Raily assistant. Stacking stays governed strictly by semantic z-index tokens: table headers (`2`), sticky bulk bar (`5`), sticky topbar (`20`), popovers (`30`), dropdowns (`40`), menus & mobile drawer (`60`), toasts (`80`), floating launcher (`90`), Raily overlay (`95`), modals (`100`), and skip-to-content alerts (`120`).

### Shadow Vocabulary
- **Surface Ring (`--surface-shadow`)**: Light `0 0 0 1px rgb(13 20 32 / 0.05), 0 1px 2px rgb(13 20 32 / 0.06)`; Dark `0 0 0 1px rgb(255 255 255 / 0.06), 0 1px 2px rgb(0 0 0 / 0.4)` — resting cards, cookie banners, summary stat tiles, active segmented tabs, and active Settings nav links.
- **Surface Raised (`--surface-shadow-raised`)**: Light `0 0 0 1px rgb(13 20 32 / 0.06), 0 12px 28px -18px rgb(23 44 85 / 0.55)`; Dark `0 0 0 1px rgb(255 255 255 / 0.08), 0 16px 36px -20px rgb(0 0 0 / 0.75)` — floating popovers, mobile nav drawer, process and job modal dialogs (over `rgb(13 20 32 / 0.45)` / `rgb(0 0 0 / 0.65)` backdrop), toasts, sticky bulk bar, Raily launcher/panel, and login brand panel.
- **Shell Elevation (`--shell-shadow`)**: Light `0 1px 3px rgb(13 20 32 / 0.09), 0 1px 2px -1px rgb(13 20 32 / 0.06)`; Dark `0 0 0 1px rgb(255 255 255 / 0.07), 0 2px 6px rgb(0 0 0 / 0.5)` — reserved shell-level elevation token.
- **Brand Accent Shadow (`--shadow-brand`)**: `0 12px 28px -14px rgb(40 93 210 / 0.45)` — optional high-emphasis Cobalt elevation.
- **Focus Ring (`--ring`)**: `0 0 0 2px rgb(40 93 210 / 0.35)` (Dark `0 0 0 2px rgb(93 146 246 / 0.45)`) — rendered on `:focus-visible` and composite `:focus-within` search wrappers.

### Named Rules
**The Whisper-Ring Card Rule.** Keep resting card shadows razor-thin and close to the surface edge (`1px` alpha ring + `2px` drop) while reserving deep `28px–36px` spread shadows strictly for floating, modal, or split-brand surfaces.

**The Tokenized Layer Ladder Rule.** Never hardcode numeric `z-index` integers in stylesheets; bind every elevated element to `--z-layer-*` tokens so drawers, popovers, toasts, and modals never collide.

## Shapes

Form language follows a concentric stepped radius scale:
- **Outer Cards & Overlays (`18px`)**: Primary work cards, hero highlight cards, disclosure cards, brief summaries, mobile nav drawer, process/loading dialogs, Raily drawer panel, and login brand panel.
- **Shell Banners (`14px`)**: Cookie consent banner.
- **Inset & Floating Containers (`12px`)**: Inset KPI and quote tiles, empty states, records, timeline items, onboarding boxes, chat bubbles, dropdown/popover panels, sticky bulk bar, and toasts.
- **Controls & Inputs (`10px`)**: Action buttons, icon buttons, brand monogram tile, text inputs, selects, textareas, topbar search box, workspace/user menu triggers, segmented tab track, notice blocks, and Raily sub-cards.
- **Navigation Links & Compact Controls (`8px`)**: Sidebar nav items, mobile drawer links, segmented tab buttons, Settings nav links, `32px` card icon squares, chart bar fills, compact mini-buttons, and popover menu items.
- **Micro Chips (`6px`)**: Inline `code` snippets and `⌘K` keyboard shortcut hints.
- **Full Pills (`9999px`)**: Filter and prompt chips, semantic status pills, Raily launcher pill, avatars, progress bars, indicator dots, and scrollbar thumbs.

Structural borders remain crisp at `1px` (`--line` on cards, topbar, sidebar seam, table rows, and horizontal rules; `--line-strong` on inputs, selects, and control hover boundaries), with `overflow: hidden` on table panels, progress tracks, and docked assistant drawers.

## Components

Interactive controls pair crisp boundaries and high-contrast Cobalt fills with `140ms cubic-bezier(0.2, 0.7, 0.2, 1)` (`--dur-fast` / `--ease-chronicle`) color and border transitions (`200ms` `--dur-mid` available for slower transitions) and `scale(0.98)` tactile active press feedback.

### Buttons
Compact, medium-weight (`500`) controls (`36px` desktop min-height, `32px` small/mini variants, `34px` square icon triggers, `44px` minimum on mobile).
- **Shape:** Rounded rectangle (`10px` radius for `.btn` and `.icon-btn`; `8px` radius for table `.mini-btn`).
- **Primary:** Solid Cobalt Brand (`#285DD2` / Dark `#5D92F6`) fill and `1px` border with On Brand (`#F7FAFE` / Dark `#070D1A`) text, `8px 16px` padding (`6px 12px` on `.btn-sm`).
- **Hover / Focus / Active:** Primary shifts to Cobalt Hover (`#1F4FB8` / `#74A3FA`); Ghost shifts to Inset Mist (`#EDF0F6` / `#1C202A`) with `--line-strong` border; enabled `.btn` compresses to `transform: scale(0.98)` on `:active`; keyboard focus draws `--ring`; disabled buttons fall back to `--inset` fill, `--line` / `--line-strong` border, and `--sub` text.
- **Ghost / Danger:** Ghost uses `--surface` fill, `--ink` text, `1px solid var(--line)`; Danger uses `--danger` fill (`#C51D28` / `#FD736F`) with `--on-danger` text (hover `brightness(0.92)`), while destructive mini-buttons use `--danger-tint` fill, `--danger-border`, and `--danger` text.

### Chips & Status Pills
High-legibility full-pill filters and status indicators for dense list and brief scanning.
- **Filter & Prompt Chips:** `9999px` pill, `32px` min-height (`44px` mobile), `4px 12px` padding, `13px` weight `500`, `--surface` fill with `1px solid var(--line)`; hovering shifts to `--inset` with `--line-strong`; active selection switches to `--brand` background/border with `--on-brand` ink.
- **Status Pills:** `9999px` pill, `2px 8px` padding, `12px` weight `500`, `1.4` line-height: neutral (`--inset` / `--sub`), verified/done (`--success-tint` / `--success`), danger/failed (`--danger-tint` / `--danger`), warning/watch (`--warning-tint` / `--warning`), info (`--info-tint` / `--info`), and new/running (`--brand-tint` / `--brand-ink`).

### Cards / Containers
Ring-shadowed containers stepped cleanly above the `#F4F7FA` / `#0B0E15` canvas.
- **Corner Style:** `18px` on `.card`, `.card.compact-disclosure`, summary stat tiles, and client cards; `12px` on `.inset` tiles and records.
- **Background:** Pure Surface (`#FDFEFF` / Dark `#131720`) on cards; Inset Mist (`#EDF0F6` / Dark `#1C202A`) on nested tiles and empty states.
- **Shadow Strategy:** `1px solid var(--line)` plus `--surface-shadow` on cards; borderless on `.inset` tiles.
- **Internal Padding:** `18px` with `16px` vertical gap on `.card` (`16px` on summary cards); `12px` on `.inset` tiles; `32px` `--brand-tint` `8px`-radius icon squares inside `.card-head-title`.

### Inputs / Fields
Predictable controls paired with `4px`-gapped `13px` weight `500` `--sub` labels.
- **Style:** `10px` radius, `38px` min-height (`44px` mobile), `8px 12px` padding, `--surface` fill, `1px solid var(--line-strong)` border, `--ink` text, `--faint` placeholder, and `--brand` caret.
- **Focus:** Border shifts to `--brand` with `--ring` outer halo; composite wrappers (`.workspace-search` and `.context-keyword-input`) carry the border/halo via `:focus-within` while keeping the inner input borderless.
- **Error / Disabled:** Disabled controls shift to `--canvas` fill, `--line` border, and `--sub` text; error alerts render inside `10px`-radius `--danger-tint` notice blocks with `--danger-border` and `--danger` ink.

### Navigation
Clear separation between the flush desktop rail, sticky frosted topbar, and mobile drawer.
- **Desktop Sidebar:** Sticky `240px` flush rail (`12px` padding, `1px solid var(--line)` right edge) presenting the `32px` Cobalt monogram brand lockup, `12px` `--sub` group headings, `36px`-high `8px`-radius links (`6px 10px` padding, `16px` SVG icons, right-aligned tabular `.badge-n` counts), `--sidebar-accent` hover and active fill (`font-weight: 500` on active), and footer legal/version strip. The link list scrolls independently on short screens.
- **Sticky Frosted Topbar & Sub-Nav:** `56px` translucent blurred header containing breadcrumb trail, `240px` `34px`-high `10px`-radius search bar (`⌘K`), `34px`-high workspace/user pill triggers, and `34px` square Light/Dark icon toggle; Settings uses a sticky `220px` sub-nav where `[aria-current="page"]` lifts onto `--surface` with `1px solid var(--line)`, `--surface-shadow`, and `--brand-600` ink.
- **Mobile Navigation (`< 1024px`):** Fixed `18px`-radius popover drawer anchored at `top: 64px` (`12px` left/right margins, `--surface-shadow-raised`) with `44px`-high `8px`-radius links highlighting active routes in `--brand-tint` / `--brand-ink`.

### Data Tables & Segmented Tabs
Clean `53px` hairline tables inside overflow-safe scrollable wrappers.
- **Structure:** `13px` weight `500` `--sub` column headers (`10px 12px` padding, `1px solid var(--line)` border) above `53px` minimum-height rows (`10px 12px` padding, `tabular-nums`, `--inset` hover row wash).
- **Segmented Tabs & Bulk Bar:** `.tbl-tabs` frames `8px`-radius `13px` filter links inside a `4px`-padded `--inset` track (`10px` radius) where `.active` rises onto `--surface` with `--surface-shadow`; row selections pin a sticky `#101E3B` / `#0D1528` `.bulk-bar` (`12px` radius, `--surface-shadow-raised`, translucent white `.btn-ghost` controls).

### Raily Assistant & Live Studio
TrendRail's split conversational studio and live signal workspace.
- **Raily Launcher & Drawer:** `44px`-high `9999px` pill launcher (`var(--brand)` fill, `#56D298` live dot, `--surface-shadow-raised`, `-2px` hover lift) opening a `420px` floating (or `460px` / `38vw` docked) `18px` panel with `--canvas` header/footer, `--brand` right-aligned user bubbles, and `--inset` assistant answers carrying `--success-tint` verified or `--warning-tint` abstained badges.
- **Live Brief Hero & Pulse Chart:** Hero priority cards stay clean on Pure Surface (`--surface`) with a `--brand-tint` `New` pill cue; the inline SVG pulse chart draws Market signals in solid `2.5px` Cobalt (`--chart-1`) over a translucent area wash (`--chart-area`) against Competitor signals in solid `2.2px` Cyan (`--chart-2`) across `1px` `--line` gridlines and `JetBrains Mono` ticks.

### Split Auth Panel
Two-column login showcase pairing a `18px` credential card against a deep navy brand panel (`#101E3B` Light; `#0D1528` Dark) with `32px` padding, `--surface-shadow-raised`, `#F1F6FC` typography, `#7EB1FF` brand wordmark accent, and `#56D298` checkmark icons.

## Do's and Don'ts

### Do:
- **Do** keep the desktop shell flush across a `240px` `#EAEFF6` / `#080B12` sidebar rail and `#F4F7FA` / `#0B0E15` full-bleed `<main>` (`border-radius: 0`), with `18px` Pure Surface cards (`#FDFEFF` / `#131720`) inside `.main-body`.
- **Do** adapt every surface, ink, border, tint, and shadow cleanly across Light (`:root`) and Dark (`:root[data-theme="dark"]`) themes via CSS custom properties, never via filter hacks.
- **Do** anchor primary CTAs, active chips, user chat bubbles, and focus borders in Cobalt Brand (`#285DD2` / `#5D92F6`), reserving Cyan (`#0593BF` / `#50B9DF`) for competitor/secondary analytical series.
- **Do** apply `JetBrains Mono` with `font-variant-numeric: tabular-nums` to KPI numbers, metric columns, prices, counters, badges, and chart axes.
- **Do** govern layout spacing via parent flex/grid `gap` tokens (`24px`, `16px`, `8px`, `4px`) and symmetric uniform or axis-paired padding, enforcing `44px` minimum touch height below `1024px`.
- **Do** route all stylesheet layers (`reset, components, layout, scoped`) and mounts strictly through `apps/web/app/layout.tsx`, using `--z-layer-*` tokens and explicit `<button type>` attributes.

### Don't:
- **Don't** wrap `<main>` in an outer rounded card shell or reintroduce warm-orange Finexy surfaces or borders.
- **Don't** flood full cards with Cobalt or tint washes; keep cards clean Pure Surface (`#FDFEFF` / `#131720`) with subtle `--surface-shadow` and `1px solid var(--line)`.
- **Don't** hardcode colors, numeric `z-index` values, `!important` overrides, static layout inline styles, child outer margins, or 1- or 3-side padding.
- **Don't** redefine top-level shared semantic classes inside `@layer scoped` or mount shared stylesheets inside nested route layouts.
- **Don't** mix uncoordinated corner radii; maintain the `18px` → `14px` → `12px` → `10px` → `8px` → `6px` → `9999px` progression.
- **Don't** skip heading levels (`h1` → `h2` → `h3` → `h4`) or introduce uppercase micro-eyebrows over cards in new surfaces.
