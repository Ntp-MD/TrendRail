---
name: TrendRail
description: Warm-neutral light operate workspace pairing Finexy architectural card geometry with self-hosted Kanit typography and WCAG AA contrast.
colors:
  brand-flame: "#F05A28"
  brand-ember: "#B4340A"
  brand-ember-deep: "#9C2B07"
  warm-apricot-tint: "#FFE9DE"
  roasted-sienna: "#8C2B0B"
  canvas-stone: "#EAEAEA"
  rail-alabaster: "#F4F4F4"
  paper-white: "#FFFFFF"
  inset-fog: "#F5F5F5"
  hairline-mist: "#E2E2E2"
  stroke-pewter: "#CCCCCC"
  charcoal-ink: "#141414"
  graphite-sub: "#525252"
  slate-faint: "#666666"
  obsidian-inverse: "#181818"
  obsidian-hover: "#2A2A2A"
  forest-success: "#166534"
  mint-success-tint: "#EAF7EF"
  crimson-danger: "#B91C1C"
  rose-danger-tint: "#FEF1F1"
  ochre-warning: "#854D0E"
  cream-warning-tint: "#FFF6E0"
  cobalt-info: "#1E40AF"
  ice-info-tint: "#EFF6FF"
  source-youtube: "#C93D0E"
  source-facebook: "#0369A1"
  source-fbads: "#6D28D9"
typography:
  display:
    fontFamily: '"Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "32px"
    fontWeight: 500
    lineHeight: 1.12
    letterSpacing: "-0.025em"
    fontFeature: '"cv11", "ss01"'
  headline:
    fontFamily: '"Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.12
    letterSpacing: "-0.02em"
    fontFeature: '"cv11", "ss01"'
  title:
    fontFamily: '"Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "17px"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  body:
    fontFamily: '"Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.006em"
    fontFeature: '"cv11", "ss01"'
  label:
    fontFamily: '"Kanit", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0.04em"
rounded:
  card: "22px"
  inset: "16px"
  input: "12px"
  btn: "10px"
  tag: "8px"
  sm: "6px"
  pill: "9999px"
spacing:
  space-1: "4px"
  space-1h: "6px"
  space-2: "8px"
  space-2h: "10px"
  space-3: "12px"
  space-4: "16px"
  space-4h: "18px"
  space-5: "24px"
  space-6: "32px"
components:
  button-primary:
    backgroundColor: "{colors.obsidian-inverse}"
    textColor: "{colors.paper-white}"
    typography: "{typography.body}"
    rounded: "{rounded.btn}"
    padding: "8px 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.obsidian-hover}"
    textColor: "{colors.paper-white}"
  button-brand:
    backgroundColor: "{colors.brand-ember}"
    textColor: "{colors.paper-white}"
    typography: "{typography.body}"
    rounded: "{rounded.btn}"
    padding: "8px 16px"
    height: "40px"
  button-brand-hover:
    backgroundColor: "{colors.brand-ember-deep}"
    textColor: "{colors.paper-white}"
  button-ghost:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.charcoal-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.btn}"
    padding: "8px 16px"
    height: "40px"
  button-ghost-hover:
    backgroundColor: "{colors.inset-fog}"
    textColor: "{colors.charcoal-ink}"
  button-danger:
    backgroundColor: "{colors.crimson-danger}"
    textColor: "{colors.paper-white}"
    typography: "{typography.body}"
    rounded: "{rounded.btn}"
    padding: "8px 16px"
    height: "40px"
  card-surface:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.charcoal-ink}"
    rounded: "{rounded.card}"
    padding: "18px"
  card-hero-highlight:
    backgroundColor: "{colors.warm-apricot-tint}"
    textColor: "{colors.charcoal-ink}"
    rounded: "{rounded.card}"
    padding: "18px"
  inset-tile:
    backgroundColor: "{colors.inset-fog}"
    textColor: "{colors.charcoal-ink}"
    rounded: "{rounded.inset}"
    padding: "12px"
  input-field:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.charcoal-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.input}"
    padding: "8px 12px"
    height: "40px"
  chip-filter:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.charcoal-ink}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
    height: "34px"
  chip-filter-active:
    backgroundColor: "{colors.obsidian-inverse}"
    textColor: "{colors.paper-white}"
  pill-status:
    backgroundColor: "{colors.inset-fog}"
    textColor: "{colors.graphite-sub}"
    typography: "{typography.label}"
    rounded: "{rounded.tag}"
    padding: "4px 10px"
  nav-item:
    backgroundColor: "{colors.rail-alabaster}"
    textColor: "{colors.graphite-sub}"
    typography: "{typography.body}"
    rounded: "{rounded.input}"
    padding: "8px 12px"
    height: "40px"
  nav-item-active:
    backgroundColor: "{colors.obsidian-inverse}"
    textColor: "{colors.paper-white}"
---

# Design System: TrendRail

## Overview

**Creative North Star: "The Warm-Neutral Operate Desk"**

TrendRail is a light-only social intelligence and market-evidence workspace designed for busy small-business owners who need verified answers rather than decorative dashboards. Built on Finexy's crisp architectural neutral stepping, the interface anchors every screen on a cool stone canvas (`#EAEAEA`) so the sticky alabaster navigation rail (`#F4F4F4`) and rounded `22px` white work cards (`#FFFFFF`) read clearly at a glance without ambient card shadows. Recessed `16px` fog tiles (`#F5F5F5`) group evidence snippets, KPIs, and checklist records inside cards, while high-contrast obsidian (`#181818`) anchors routine primary actions and active navigation pills.

Self-hosted Kanit typography (Latin and Thai) gives bilingual Thai/English market records and source snippets steady proportions without relying on heavy display weights. Every secondary ink, hairline border, and burnt-orange accent has been hardened to meet WCAG AA contrast across light surfaces, ensuring owners can scan competitor promotions, price readings, and Raily evidence citations rapidly on desktop or mobile. The system explicitly rejects dark themes, user-facing theme toggles, soft-blur AI glow gradients, and heavy ambient elevation on resting surfaces.

**Key Characteristics:**
- Light-only tonal layering across four neutral planes (`#EAEAEA` canvas, `#F4F4F4` rail, `#FFFFFF` cards, `#F5F5F5` inset tiles) separated by crisp `1px` hairlines (`#E2E2E2`) instead of resting shadows.
- Signature orange reserved strictly for brand presence, trend charts, and high-intent search triggers, hardened to burnt ember (`#B4340A`) and roasted sienna (`#8C2B0B`) wherever text or icons require WCAG AA contrast.
- Self-hosted Kanit (`400`, `500`, `600`) with tight negative heading tracking (`-0.025em` to `-0.015em`) and `tabular-nums` alignment across every count, date, price, and table column.
- Generous `22px` outer card rounding stepping down concentrically through `16px` inset tiles, `12px` form controls, `10px` buttons, `8px` status pills, and `9999px` filter chips.

## Colors

A disciplined warm-neutral light palette where matte gray planes carry structural hierarchy, solid obsidian anchors routine controls, and burnt orange highlights high-intent collection and live signal cues.

### Primary
- **Brand Flame** (`#F05A28`): Signature Finexy orange used strictly for non-text strokes and active visual indicators—market pulse chart lines, progress track fills, focus ring borders, and active status dots.
- **Brand Ember** (`#B4340A`): WCAG AA hardened interactive orange (stepped darker from Finexy's `#D9440F` draft value) used for the primary search/fetch CTA button fill, brand wordmark accent, inline action links, Raily avatar badge, and form caret color.
- **Brand Ember Deep** (`#9C2B07`): Hover and pressed fill state for burnt-ember collection buttons.
- **Warm Apricot Tint** (`#FFE9DE`): Soft warm-orange wash reserved for hero highlight cards inside the Live Brief, running job status chips, notice icon medallions, and new-item badges.
- **Roasted Sienna** (`#8C2B0B`): High-contrast dark orange ink paired on warm apricot washes (`#FFE9DE`) to maintain readable contrast on brand badges and alerts.

### Neutral
- **Canvas Stone** (`#EAEAEA`): Outer workspace background behind the shell rail and main work column, also reused as unfilled progress tracks and shimmer highlights.
- **Rail Alabaster** (`#F4F4F4`): Sticky desktop sidebar shell and Raily drawer header/footer chrome, distinguishing navigation from white active work cards.
- **Paper White** (`#FFFFFF`): Primary card surface, top utility bar, text input background, ghost button fill, popover surface, and text ink on obsidian inverse controls.
- **Inset Fog** (`#F5F5F5`): Borderless recessed tile background (`16px` radius) for nested KPI stats, assistant evidence answers, timeline items, search bar pills, disabled fields, and table row hover highlights.
- **Hairline Mist** (`#E2E2E2`): Hardened `1px` structural hairline (darkened from `#EAEAEA` for visible separation against white cards) used for card borders, table dividers, and disclosure separators.
- **Stroke Pewter** (`#CCCCCC`): Stronger `1px` control stroke for form inputs, secondary ghost buttons, resting filter chips, and onboarding step badges.
- **Charcoal Ink** (`#141414`): Primary ink for headings, body text, strong titles, active data table links, and the TikTok channel indicator.
- **Graphite Sub** (`#525252`): WCAG AA hardened secondary ink (darkened from `#575757` / `#707070`) for field labels, table column headers, muted notes, and resting navigation links.
- **Slate Faint** (`#666666`): WCAG AA tertiary ink for navigation section labels, timestamps, placeholders, strike-through old prices, and disabled input text.
- **Obsidian Inverse** (`#181818`): Near-black inverse fill for primary action buttons, active navigation links, selected filter chips, user chat bubbles, sticky bulk action bars, toast notifications, and the login brand panel.
- **Obsidian Hover** (`#2A2A2A`): Hover state fill for obsidian inverse primary buttons.

### Semantic & Source Accents
- **Forest Success** (`#166534`): Positive verification ink, completed job and onboarding indicators, and the TikTok Ads channel accent, paired with **Mint Success Tint** (`#EAF7EF`) washes.
- **Crimson Danger** (`#B91C1C`): Destructive action fills, error borders, and failed job status ink, paired with **Rose Danger Tint** (`#FEF1F1`) washes.
- **Ochre Warning** (`#854D0E`): Caution, abstained verification, and watch-horizon badge ink, paired with **Cream Warning Tint** (`#FFF6E0`) washes.
- **Cobalt Info** (`#1E40AF`): Informational badge ink and Google News channel accent, paired with **Ice Info Tint** (`#EFF6FF`) washes.
- **Channel Identity Accents**: YouTube uses **Source YouTube** (`#C93D0E`), Facebook uses **Source Facebook** (`#0369A1`), Meta Ads Library uses **Source FB Ads** (`#6D28D9`), Google News shares **Cobalt Info** (`#1E40AF`), TikTok shares **Charcoal Ink** (`#141414`), and TikTok Ads shares **Forest Success** (`#166534`).

### Named Rules
**The Contrast-Hardened Orange Rule.** Vibrant flame orange (`#F05A28`) is restricted to non-text strokes, progress bars, indicator dots, and low-opacity chart fills (`rgb(240 90 40 / 0.14)`); every readable orange text label, link, wordmark accent, or filled button must use burnt ember (`#B4340A`) or roasted sienna (`#8C2B0B` on `#FFE9DE`) to uphold WCAG AA contrast.

**The Obsidian-First Action Rule.** Standard primary actions, selected filter pills, and active navigation destinations anchor in solid obsidian (`#181818`), keeping burnt orange scarce so high-intent collection actions and live trend signals register immediately.

## Typography

**Display Font:** Kanit (`"Kanit"`, fallback `-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`)
**Body Font:** Kanit (self-hosted Latin and Thai WOFF2 subsets in weights `400`, `500`, `600`, and `700`; `400`, `500`, and `600` carry the interface)
**Mono / Code Font:** System monospace stack (`ui-monospace, "Cascadia Code", "Segoe UI Mono", monospace`) at `12px` (`2px 6px` padding, `6px` radius, `#F5F5F5` background, `1px solid #E2E2E2`) for query terms, IDs, and technical key-value chips.

**Character:** Compact geometric Thai and Latin proportions tuned for bilingual evidence density—relying on disciplined size steps, medium (`500`) headings with tight negative tracking, and OpenType stylistic alternates (`"cv11", "ss01"`) rather than bold-heavy display styling.

### Hierarchy
- **Display** (`500`, `32px`, `1.12` line-height, `-0.025em` tracking): Standalone landing, login, and notice page titles.
- **Headline** (`500`, `24px`, `1.12` line-height, `-0.02em` tracking): Shell topbar page heading, section `h2` headings, brand login wordmark, and prominent KPI and price figures.
- **Title** (`500`, `17px`, `1.25` line-height, `-0.015em` tracking): Card titles, loading states, analysis leads, and modal dialog titles, supported by compact `15px` (`600` weight, `1.5` line-height) subheadings.
- **Body** (`400`, `14px`, `1.5` line-height, `-0.006em` tracking, `65–72ch` max measure in prose and legal blocks): Primary workspace prose, table cells, chat transcripts, notices, and form inputs, paired with `13px` secondary metadata, form labels, and chip text.
- **Label** (`500`, `12px`, `1.3` line-height, `0.04em` tracking, uppercase on section headers and table columns): Navigation group headings, uppercase table headers, status pills, badge counters, chart axis ticks, and timestamps.

### Named Rules
**The Tabular Figures Rule.** Numeric counters, KPI figures, table cells, price comparisons, and chart axis ticks always enable `font-variant-numeric: tabular-nums` so numbers align cleanly across rows and never shift layout during updates.

**The Medium-Weight Discipline Rule.** Headings use weight `500` with tight negative tracking (`-0.015em` to `-0.025em`) instead of heavy `700` bold; weight `600` is reserved strictly for `15px` subheadings, the `20px` brand wordmark, status titles, and numeric step badges.

## Layout

Desktop (`>= 1024px`) frames the application inside a centered `max-width: 1600px` shell with `16px` outer padding and a `24px` gutter separating a sticky `240px` alabaster navigation rail from a flexible main workspace column. Inside the main column, a `16px`-gapped vertical stack opens with a `22px`-rounded top utility bar containing a pill search field (`max-width: 380px`, `40px` height), usage and freshness indicators, workspace switcher, onboarding launcher, and user menu, followed by the page title row (`24px` heading plus running-job chip) and route content.

Route grids adapt to operational density without horizontal overflow:
- **LeadStudio Overview**: Two-column split (`1fr` sticky Raily chat pane capped at `calc(100dvh - 32px)` beside `1.15fr` Live Brief evidence pane) separated by `24px`.
- **Evidence & Analysis Grids**: Overview secondary splits run `1.5fr / 1fr`, Price Monitor runs `1fr / 1.1fr`, and Settings runs `220px` sticky section navigation beside `1fr` forms (`max-width: 52ch` helper prose).
- **Standalone Shells**: Authentication and device pairing center inside `1120px` (`1fr / 440px` split), notice views center inside `720px`, and legal or client share views center inside `1040px`.
- **Card & Tile Grids**: KPI cards (`minmax(200px, 1fr)`), form grids (`minmax(220px, 1fr)`), source connector directories (`minmax(290px, 1fr)`), and term rank grids (`minmax(220px, 1fr)`) reflow automatically across available column width.

Below `1024px`, the layout collapses to a single-column stack (`8px` shell padding, `8px` main gap, `112px` bottom clearance for floating controls): the desktop rail hides, a wrapping top mobile navigation bar appears with full-width fixed dropdown drawers (`136px` top offset), LeadStudio switches between Chat and Brief tabs, all buttons, chips, and inputs scale up to `44px` minimum height, and dense table columns fold cleanly into inline metrics and wrapped action rows.

### Named Rules
**The Parent-Owned Rhythm Rule.** Vertical and horizontal spacing comes strictly from parent flex or grid `gap` tokens (`24px` page sections, `16px` card internals, `8px` control clusters, `4px` field stacks) and symmetric uniform or axis-paired padding—never child outer margins or asymmetric 1- or 3-side padding.

## Elevation & Depth

TrendRail is flat by default and border-defined at rest; elevation shadows never appear on cards, sidebar chrome, inset tiles, or table containers. Spatial hierarchy is communicated through stepped matte planes (`#EAEAEA` canvas → `#F4F4F4` rail → `#FFFFFF` cards bordered by `1px solid #E2E2E2` → `#F5F5F5` inset tiles), reserving drop shadows exclusively for transient, out-of-flow overlays. Semantic z-index tokens manage overlay stacking cleanly from table headers (`2`) and sticky bulk bars (`5`) up through mobile nav drawers (`20`), popovers (`30`), account/workspace menus (`60`), toasts (`80`), floating launcher (`90`), Raily overlay (`95`), modal dialogs (`100`), and skip links (`120`).

### Shadow Vocabulary
- **Popover & Overlay Elevation** (`box-shadow: 0 18px 50px -12px rgb(16 16 16 / 0.22), 0 4px 12px -4px rgb(16 16 16 / 0.08)`): Used exclusively on floating popovers (workspace switcher, user account menu, source picker, table tools), modal dialogs (`440px` process dialogs and `560px` overlay panels over a `rgb(20 20 20 / 0.45)` backdrop), the floating/docked Raily drawer and launcher pill, mobile navigation drawers, sticky bottom bulk-action bars, and bottom-right toast alerts.
- **Keyboard Focus Ring** (`box-shadow: 0 0 0 2px rgb(240 90 40 / 0.6)`): Crisp `2px` flame-orange halo rendered on `:focus-visible`, paired with `#F05A28` border highlighting on form inputs.

### Named Rules
**The Flat-At-Rest Rule.** Resting cards, navigation rails, inset tiles, and table panels carry zero drop shadow; depth at rest relies exclusively on `1px` `#E2E2E2` hairlines and neutral surface contrast, while shadows signal out-of-flow floating layers only.

## Shapes

Form language is governed by a concentric nested rounding hierarchy anchored by Finexy's signature `22px` outer card frame:
- **Outer Containers (`22px`)**: Standard work cards, hero highlight cards, sticky desktop sidebar rail, top utility bar, login brand panel, and modal/Raily card shells.
- **Nested & Floating Panels (`16px`)**: Inset stat and evidence tiles, chat message bubbles, empty states, cookie notice banners, popover dropdown panels, sticky bulk bars, and toast cards.
- **Controls & Navigation Links (`12px`)**: Text inputs, select menus, textareas, sidebar nav links, notice alert boxes, onboarding step rows, and Raily sub-cards.
- **Action Buttons (`10px`)**: Primary, burnt-ember, ghost, danger, and settings navigation buttons.
- **Compact Badges & Micro-Actions (`8px` / `6px`)**: Status pills, compact mini-buttons, menu links, and `6px` inline code chips.
- **Full Pills (`9999px`)**: Topbar search pill, workspace and user triggers, filter and prompt chips, avatars, nav badge counters, progress bars, and indicator dots.

Borders stay crisp at `1px` width (`#E2E2E2` on structural containers, table dividers, and horizontal rules; `#CCCCCC` on interactive form inputs, ghost buttons, and resting chips), while table panels and docked assistant drawers clip overflow cleanly (`overflow: hidden`) to preserve rounded outer silhouettes.

## Components

Every interactive control pairs crisp hairline boundaries or solid obsidian contrast with fast `140ms cubic-bezier(0.2, 0.7, 0.2, 1)` state transitions and `scale(0.98)` tactile press feedback.

### Buttons
Decisive, medium-weight (`500`) actions with `40px` desktop height (`36px` small variant, `32px` compact mini-button, `44px` minimum on mobile).
- **Shape:** Rounded rectangle (`10px` radius for standard/small buttons; `8px` radius for compact table mini-buttons).
- **Primary:** Solid obsidian `#181818` fill, `#FFFFFF` text, `1px solid #181818`, `8px 16px` padding; **Brand Search CTA** switches fill/border to burnt ember `#B4340A` (hover `#9C2B07`).
- **Hover / Focus / Active:** Primary hovers to `#2A2A2A`; ghost hovers to `#F5F5F5` with `#525252` border; all enabled buttons compress to `transform: scale(0.98)` on active press and show the `2px` flame-orange focus halo on `:focus-visible`; disabled buttons drop to `#F5F5F5` fill with `#525252` text and `#E2E2E2`/`#CCCCCC` border.
- **Secondary / Danger:** Ghost uses `#FFFFFF` fill, `#141414` text, `1px solid #CCCCCC`; Danger uses `#B91C1C` fill with `#FFFFFF` text (or `#FEF1F1` fill with `#B91C1C` border/ink on compact destructive mini-buttons).

### Chips
Compact pill filters and semantic status badges built for dense table and studio scanning.
- **Filter & Prompt Chips:** Full pill (`9999px` radius), `34px` min-height (`44px` on mobile), `4px 12px` padding, `#FFFFFF` fill with `1px solid #CCCCCC` stroke; hover shifts to `#F5F5F5` with `#525252` border, and active selection inverts to `#181818` obsidian with `#FFFFFF` text.
- **Status Pills:** Tag-rounded (`8px` radius), `4px 10px` padding, `12px` weight `500`, mapping semantics to high-contrast tinted pairs: neutral (`#F5F5F5` / `#525252`), verified/done (`#EAF7EF` / `#166534`), error/failed (`#FEF1F1` / `#B91C1C`), watch/abstained (`#FFF6E0` / `#854D0E`), info (`#EFF6FF` / `#1E40AF`), and brand-new/running (`#FFE9DE` / `#8C2B0B`).

### Cards / Containers
Flat architectural containers relying on stepped neutral planes and `1px` hairlines.
- **Corner Style:** `22px` for primary work cards and hero highlight cards; `16px` for nested inset tiles, records, and empty states.
- **Background:** `#FFFFFF` on standard work cards, `#FFE9DE` on Live Brief hero highlights, `#F5F5F5` on inset tiles.
- **Shadow Strategy:** Zero resting shadow (flat per Elevation & Depth); `1px solid #E2E2E2` border on work cards (tinted burnt-orange border `rgb(201 61 14 / 0.25)` on hero highlight cards), borderless on inset tiles.
- **Internal Padding:** `18px` with `16px` vertical gap on standard cards; `12px` on inset tiles.

### Inputs / Fields
Clean, predictable single-line and multi-line form controls with explicit `4px`-gapped `13px` `#525252` labels.
- **Style:** `12px` radius, `40px` min-height (`44px` on mobile), `8px 12px` padding, `#FFFFFF` background, `1px solid #CCCCCC` stroke, `#141414` ink, `#666666` placeholder text, and `#B4340A` caret.
- **Focus:** Border shifts to `#F05A28` with `0 0 0 2px rgb(240 90 40 / 0.6)` outer halo; composite search fields apply focus styling to the outer wrapper (`:focus-within`) while keeping the inner input borderless.
- **Error / Disabled:** Disabled controls fall back to `#F5F5F5` background and `#666666` text; validation messages render inside `#FEF1F1` tinted `12px` notice blocks with `#B91C1C` text.

### Navigation
Clear spatial separation between persistent desktop chrome and collapsible mobile navigation.
- **Desktop Rail:** Sticky `240px` `#F4F4F4` container (`22px` radius, `1px solid #E2E2E2`, `16px` padding) displaying the `20px` wordmark, `12px` uppercase `#666666` group headers, and `40px`-high `12px`-radius links with `17px` SVG icons and `9999px` pill item counters; hovering shifts background to `#FFFFFF` (`#141414` text), and active items invert to `#181818` obsidian with `#FFFFFF` text and translucent white pill counters.
- **Mobile Navigation (`< 1024px`):** Wrapping `#FFFFFF` bar (`16px` radius, `1px solid #E2E2E2`) with `44px` touch buttons that open fixed `16px`-radius `#FFFFFF` dropdown panels elevated by popover shadow.

### Data Tables
Airy, horizontally scrollable tabular views inside `22px` card wrappers.
- **Structure:** `12px` uppercase `#525252` column headers over `1px solid #E2E2E2` row borders, `57px` minimum row height (`12px` cell padding), tabular numerals, `#F5F5F5` row hover wash, `9999px` pill filter tabs (`#181818` active), and a sticky bottom `#181818` bulk-action bar with translucent white ghost buttons when rows are checked.

### Raily Assistant & Live Studio
TrendRail's signature evidence-first workspace pairing conversational analysis with live structured findings.
- **Raily Drawer & Launcher:** Persistent `#181818` pill launcher (`46px` height, `#F05A28` status dot, popover shadow, hovering to `#B4340A` with `-2px` vertical lift) opening a `420px` floating (or `460px` / `38vw` docked) `22px`-radius panel with `#F4F4F4` header/footer, `#B4340A` `32px` circular avatar, `#181818` right-aligned user bubbles, `#F5F5F5` assistant evidence cards with verified (`#EAF7EF`) / abstained (`#FFF6E0`) badges, and `1px`-bordered `12px` citation cards.
- **Market Pulse Chart:** Two-series inline SVG chart comparing workspace market signals (`#F05A28` solid `2.5px` stroke over `rgb(240 90 40 / 0.14)` area wash) against competitor baseline (`#141414` dashed `2px` `4 4` stroke) over `#E2E2E2` grid lines and `#666666` tabular axis labels.

## Do's and Don'ts

### Do:
- **Do** step light surfaces cleanly across `#EAEAEA` canvas, `#F4F4F4` rail, `#FFFFFF` `22px` cards with `1px solid #E2E2E2` borders, and `#F5F5F5` `16px` inset tiles.
- **Do** harden all readable orange text, wordmark accents, inline action links, and orange CTA buttons to `#B4340A` (or `#8C2B0B` on `#FFE9DE`), keeping `#F05A28` strictly for strokes, chart lines, dots, and progress bars.
- **Do** anchor routine primary buttons, active nav links, and selected filter chips in `#181818` obsidian so burnt orange remains a high-signal accent.
- **Do** apply `font-variant-numeric: tabular-nums` to KPI metrics, prices, table columns, counters, and chart axes.
- **Do** enforce `44px` minimum height on all interactive buttons, inputs, chips, and navigation controls below `1024px`.
- **Do** govern spacing from parent flex/grid `gap` tokens (`24px`, `16px`, `8px`, `4px`) and symmetric padding, keeping all overlay stacking inside semantic z-index tokens.
- **Do** render inline SVG icons across interactive controls and preserve an unbroken heading hierarchy (`32px` → `24px` → `17px` → `15px`).

### Don't:
- **Don't** place `#F05A28` text or small icons on `#FFFFFF`, `#F4F4F4`, or `#EAEAEA` light backgrounds—contrast falls below WCAG AA.
- **Don't** add drop shadows to resting cards, sidebar rails, inset tiles, or table wrappers; reserve popover elevation shadows strictly for out-of-flow floating overlays.
- **Don't** introduce dark mode, theme-switching toggles, ambient AI glow gradients, or unlayered CSS resets.
- **Don't** push siblings apart with child outer margins, use asymmetric 1- or 3-side padding, or hardcode numeric z-index values or static layout inline styles.
- **Don't** elevate routine headings to weight `700`; keep the medium (`500`) weight hierarchy with negative letter spacing.
- **Don't** mix conflicting corner radii on sibling cards or nested tiles; maintain the concentric `22px` → `16px` → `12px` → `10px` → `8px` → `6px` progression.
