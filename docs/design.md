---
name: TrendRail
description: Operational glass over a living signal field for evidence-led market work.
colors:
  brand: "#22c55e"
  action: "#15803d"
  action-hover: "#116232"
  on-action: "#ffffff"
  accent: "#0891b2"
  danger: "#dc2626"
  warning: "#ffb800"
  brand-soft-light: "#d9f2e5"
  brand-ink-light: "#166534"
  brand-soft-dark: "rgba(34,197,94,.16)"
  brand-ink-dark: "#86efac"
  light-bg: "#dceaf6"
  light-shell: "rgba(255,255,255,.42)"
  light-panel: "rgba(255,255,255,.58)"
  light-panel-inset: "rgba(255,255,255,.40)"
  light-line: "rgba(15,23,42,.13)"
  light-text: "#0f172a"
  light-muted: "#475569"
  light-input: "rgba(255,255,255,.64)"
  dark-bg: "#070d1b"
  dark-shell: "rgba(10,17,32,.52)"
  dark-panel: "rgba(18,28,48,.56)"
  dark-panel-inset: "rgba(15,23,42,.42)"
  dark-line: "rgba(148,163,184,.22)"
  dark-text: "#f1f5f9"
  dark-muted: "#b6c2d4"
  dark-input: "rgba(11,18,34,.54)"
  dark-link: "#4ade80"
  dark-accent: "#22d3ee"
  dark-danger: "#f87171"
typography:
  display:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "clamp(38px, 4vw, 56px)"
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: "-0.03em"
  headline:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "clamp(24px, 2.2vw, 36px)"
    fontWeight: 700
    lineHeight: 1.34
    letterSpacing: "-0.025em"
  page-title:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "-0.2px"
  section-title:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "14px"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "-0.1px"
  body:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  body-small:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  control:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "normal"
  metadata:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "11px"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "0.03em"
  metric:
    fontFamily: '"Inter","LINE Seed Sans TH","Noto Sans Thai","Segoe UI",Arial,sans-serif'
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.5px"
rounded:
  xs: "4px"
  sm: "6px"
  btn: "8px"
  md: "10px"
  toast: "12px"
  card: "16px"
  pill: "999px"
spacing:
  space-1: "4px"
  space-1h: "6px"
  space-2: "8px"
  space-2h: "10px"
  space-3: "12px"
  space-3h: "14px"
  space-4: "16px"
  space-5: "24px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.on-action}"
    typography: "{typography.control}"
    rounded: "{rounded.btn}"
    padding: "9px 16px"
  button-primary-hover:
    backgroundColor: "{colors.action-hover}"
    textColor: "{colors.on-action}"
    typography: "{typography.control}"
    rounded: "{rounded.btn}"
    padding: "9px 16px"
  button-ghost-light:
    backgroundColor: "{colors.light-panel-inset}"
    textColor: "{colors.light-text}"
    typography: "{typography.control}"
    rounded: "{rounded.btn}"
    padding: "9px 16px"
  button-ghost-dark:
    backgroundColor: "{colors.dark-panel-inset}"
    textColor: "{colors.dark-text}"
    typography: "{typography.control}"
    rounded: "{rounded.btn}"
    padding: "9px 16px"
  input-light:
    backgroundColor: "{colors.light-input}"
    textColor: "{colors.light-text}"
    typography: "{typography.metadata}"
    rounded: "{rounded.btn}"
    padding: "8px 12px"
  input-dark:
    backgroundColor: "{colors.dark-input}"
    textColor: "{colors.dark-text}"
    typography: "{typography.metadata}"
    rounded: "{rounded.btn}"
    padding: "8px 12px"
  card-light:
    backgroundColor: "{colors.light-panel}"
    textColor: "{colors.light-text}"
    rounded: "{rounded.card}"
    padding: "16px"
  card-dark:
    backgroundColor: "{colors.dark-panel}"
    textColor: "{colors.dark-text}"
    rounded: "{rounded.card}"
    padding: "16px"
---

# Design System: TrendRail

## Overview

**Creative North Star: "Operational glass over a living signal field"**

TrendRail is a focused operations console suspended over a living signal field, not a stack of opaque SaaS cards. Cool mint, cyan, and violet atmosphere sits behind neutral translucent panes; fine luminous inset edges, controlled blur, and deep soft shadows reveal hierarchy while evidence and controls stay visually solid.

The system serves dense, repeatable work in Thai and English. It preserves the existing sidebar, compact topbar, content structure, and action placement across dashboard, mockup, public/legal/share, authentication, pairing, dialogs, and notifications. Light and dark themes are equal expressions of the same system; motion is brief and functional, and reduced motion removes nonessential movement.

**Key Characteristics:**
- Two-tier operational glass (`--glass-shell` for navigation chrome, `--panel` for workspace cards, `--panel-2` with `--glass-inset-shadow` for controls and inset evidence) over a fixed atmospheric CSS signal field.
- Signal green reserved for actions, current routes, progress, and positive states.
- Compact Inter and LINE Seed Sans TH typography with tabular evidence metrics.
- Stable rows and grids, dual-rim luminous inset edges, and deep diffuse elevation.
- Responsive layouts and explicit states that remain legible in both themes.

## Colors

The palette pairs recognizable brand green with a cool ambient field and quiet neutral glass; semantic colors carry state without turning the workspace into a mosaic.

### Primary
- **Signal Green** (`brand`): Charts, live indicators, progress, completed steps, and fresh positive signals.
- **Deep Action Green** (`action`): Primary buttons, checked controls, the support launcher, and high-intent actions.
- **Action Hover Green** (`action-hover`): The darker light-theme hover state for primary actions.
- **Soft Green / Green Ink** (`brand-soft-light`, `brand-ink-light`, `brand-soft-dark`, `brand-ink-dark`): Selected navigation, subtle confirmation surfaces, badges, and success copy in their respective themes.

### Secondary
- **Signal Cyan** (`accent`, `dark-accent`): Information accents and cool drafts; cyan also appears in the ambient field rather than as a second action color.

### Tertiary
- **Operational Red** (`danger`, `dark-danger`): Errors, destructive actions, and failure states only.
- **Amber Warning** (`warning`): Stale, pending, rate-limit, and attention states with theme-specific warning ink.

### Neutral
- **Light Field and Glass** (`light-bg`, `light-shell`, `light-panel`, `light-panel-inset`, `light-input`): A frosted-sky linear base with translucent white shell, working, and inset surfaces anchored by dual-rim specular edges.
- **Dark Field and Glass** (`dark-bg`, `dark-shell`, `dark-panel`, `dark-panel-inset`, `dark-input`): A deep obsidian-indigo base with luminous slate-blue glass panes rather than opaque black boxes.
- **Text and Metadata** (`light-text`, `light-muted`, `dark-text`, `dark-muted`): High-contrast foregrounds with quieter but readable supporting copy.
- **Edges** (`light-line`, `dark-line`, `--glass-rim`): Structural inset lines reinforced by bright top specular highlights and crisp perimeter edges.
- **Signal Field**: Fixed (`background-attachment: fixed`) multi-quadrant radial atmosphere—ocean-cyan and emerald-mint on the left, warm coral-peach upper-right, and lavender-violet lower-right in light mode; emerald-teal, azure-cyan, rose, and violet pools in dark mode. The field is pure CSS, not a shipping raster asset, and stays static during scrolling.

**The Signal Green Rule.** Brand green marks actions, current navigation, live progress, and positive evidence; cyan and violet belong to the ambient field or informational accents, not competing primary actions. Source-channel colors remain source identities only.

## Typography

**Display Font:** Inter with LINE Seed Sans TH, Noto Sans Thai, Segoe UI, Arial, and sans-serif fallbacks.
**Body Font:** The same self-hosted Inter + LINE Seed Sans TH stack.
**Label/Mono Font:** The shared stack for labels; the existing system monospace stack is reserved for codes, invite links, and tool identifiers.

**Character:** Compact, direct, and operational. Inter carries Latin UI rhythm while LINE Seed Sans TH preserves Thai readability; weight, spacing, and numeric alignment create hierarchy without introducing a separate display face.

### Hierarchy
- **Display** (700, 38–56px fluid, 1.02 line height, -0.03em tracking): Authentication brand statements only; tight but not ornamental.
- **Headline** (700, 24–36px fluid, 1.34 line height, -0.025em tracking): The market brief's evidence-led story heading.
- **Page title** (700, 20px, -0.2px tracking): Compact topbar route identity; it steps down to 18px on phones.
- **Section title** (700, 14px, -0.1px tracking): Card, table, and workspace section headings.
- **Body** (400, 14px, 1.5 line height): Default interface copy; legal reading uses the same size at 1.75 line height and up to 70ch.
- **Body small** (400, 13px, 1.5 line height): Dense evidence, record copy, and support messages.
- **Control / metadata** (600 or 400, 12px): Buttons, navigation, table content, links, and supporting details; 10px is reserved for the smallest auxiliary marks.
- **Label** (700, 11px, 0.03em tracking, uppercase where established): Field labels and compact categorization; selected variants use 0.06–0.16em only where already defined.
- **Metric** (700, 30px, 1.1 line height, -0.5px tracking, tabular numerals): Overview KPIs; smaller 20–24px metric roles serve dense cards and shared summaries.

**The One Family Rule.** Inter and LINE Seed Sans TH remain the product voice on every surface. Create emphasis through the existing 10–56px ramp, weights 400–800, line height, and tracking—not a new font family or decorative headline treatment.

## Layout

The application shell keeps a 228px sticky, full-height sidebar beside a flexible main column. Desktop main padding is 22px 26px 28px, becoming 20px 22px 40px at 1440px and 16px at 920px. The topbar stays compact and wraps its controls; the content below retains 16px page gaps. Public reading surfaces use measured containers: 820px for legal, 1040px for shared summaries, 560px for notices, and a 420px authentication card.

Spacing follows the existing 4px-based rhythm: 4, 6, 8, 10, 12, 14, 16, and 24px. Parent flex and grid gaps own separation. Standard cards use 16px padding and 12px internal gaps, tightening to 14px padding at 600px. Content grids preserve working density: four KPI columns become two at 1200px; the analysis workspace moves from three columns to two at 1180px and one at 820px; reusable source grids auto-fit columns with a 250px minimum.

At 920px the sidebar gives way to a four-column mobile navigation with an expandable glass panel. At 600px primary controls and interactive targets become at least 44px high, tables simplify or become labeled records, and fixed notifications respect viewport edges and safe areas. User and workspace menus become fixed viewport panels at 640px. The support drawer docks at 380px from 1120px upward and becomes full-width at 760px. Authentication stacks at 900px; shared-summary columns stack at 720px.

**The Clear Containing Block Rule.** At 600px and below, generic cards disable backdrop-filter; the topbar does not use it at any width because it owns fixed queue and workspace overlays. Fixed popovers must not use a filtered ancestor as their positioning context. These surfaces retain their translucent backgrounds, inset edges, and shadows—only the blur is removed.

## Elevation & Depth

Depth uses a two-tier translucent glass hierarchy with dual-rim specular highlights and diffuse structural shadows. Standard glass cards use 22px blur with 170% saturation; the sidebar shell uses 28px blur with 180% saturation, and floating popovers, dialogs, toasts, and drawers use 28px blur with 175% saturation. The fixed ambient page field remains static behind scrolling panes. Overlays add a dimmed backdrop with 2px blur, while foreground evidence retains solid text and control contrast.

### Shadow Vocabulary
- **Card:** A luminous inner edge (`--glass-edge`), top specular highlight (`--glass-highlight`), subtle outer contour in light mode, and a soft 12px/32px light-theme or 14px/36px dark-theme shadow.
- **Inset Control / Group:** `--glass-inset-shadow` pairs a subtle structural rim (`--glass-rim`) with a top edge highlight so ghost buttons, inputs, table cells, chips, and nested disclosures read crisply in both themes.
- **Large card:** The authentication treatment combines the dual-rim perimeter with a 26px/64px light or 28px/70px dark diffuse shadow.
- **Floating glass:** Popovers, dialogs, toasts, and drawers mix 84–88% panel opacity into `--bg` alongside `--shadow-glass` for clear separation over scrolling content.
- **Interactive lift:** Fine-pointer controls rise 1px over 200ms; the support launcher rises 2px. Pressed controls compress to 0.985–0.97 scale rather than gaining more shadow.
- **Focus:** A 3px green ring, at 24% opacity in light theme and 28% in dark theme, replaces the browser outline without removing visibility.

Color transitions use 300ms, control transitions 200ms, fast feedback 150ms, and layout transitions 500ms. Entry motion may use 600ms; loading pop uses 280ms. Reduced motion removes transforms, lifts, pulses, and nonessential animation while retaining immediate state changes.

**The Layered Glass Rule.** Use translucency, a fine inset edge, and a diffuse shadow together; stronger blur belongs to floating layers, not every nested region. Never use glass as a reason to lower foreground contrast or hide evidence and state.

## Shapes

The silhouette is gently rounded and nested. The radius scale is 4, 6, 8, 10, 12, 16, and 999px: 16px for primary panels and process dialogs, 12px for popovers, onboarding, and toasts, 10px for inset groups, 8px for buttons and fields, and pill geometry for statuses, compact filters, and the support launcher. Avatars and step markers are circular.

Most edges come from inset shadows rather than heavy outlines. Fields use a low-contrast inset line; active navigation adds a fine green inset edge. Panels clip their contents only when the composition needs it, such as briefs, sticky workspaces, and drawers. The support message bubble's 12px/12px/4px/12px corner and chart bars' top-only rounding are local functional exceptions, not a general asymmetric-radius language.

## Components

### Buttons
- **Shape:** Gently rounded controls (8px), 12px/600 typography, 9px 16px padding, and a 42px minimum height; small controls use 6px 12px and 34px.
- **Primary:** Deep action green with white text and a subtle white inset highlight. Hover darkens the fill and adds a restrained lift on fine pointers.
- **Ghost / Danger:** Ghost controls use translucent inset glass with a luminous edge; danger controls use operational red with white text. Both retain clear hover and focus states.
- **State:** Pressed controls compress slightly; disabled controls reduce opacity and show the unavailable cursor. Phone layouts raise interactive targets to 44px.

### Inputs / Fields
- **Style:** Translucent theme input fill, an inset structural line, 8px radius, 12px type, 8px 12px padding, and a 40px minimum height.
- **Focus / Hover:** Focus uses the 3px green ring; hover subtly mixes foreground color into the fill. Placeholders use the quieter metadata color.
- **Authentication:** Login fields are deliberately larger at 46px high, 14px type, and 12px radius; password visibility and other controls keep explicit keyboard focus.

### Navigation
- **Style:** 12px medium-weight links with 10px-radius targets. Quiet surrounding routes use muted text and transparent or inset hover fills.
- **Current:** A soft green fill, stronger green text, 600 weight, and a fine green inset edge establish one clear route. Mobile navigation keeps the same selected language in 44px targets.
- **Menus:** Workspace, account, source, and tools menus are 12px-radius strong-glass popovers with 8px-radius items; small-screen menus become fixed viewport panels.

### Chips / Status Pills
- **Filters:** Inset neutral glass, 8px radius, 12px type, and a 32px minimum height; hover introduces soft green and selection uses the active-route tint.
- **Statuses:** Fully rounded pills with 11px/600 type, 8px horizontal padding, and a 22px minimum height. Green, amber, red, blue, teal, and neutral variants communicate explicit state rather than decoration.

### Cards / Evidence
- **Cards:** 16px-radius neutral glass with 16px padding and 12px gaps. Standard elevation supplies the perimeter; nested regions use quieter inset glass instead of another heavy floating shadow.
- **Tables and records:** 12px type, tabular numerals, 6px row separation, inset row fills, and 8px leading/trailing row corners preserve a stable reading rhythm. Sticky table headers use glass; narrow layouts simplify columns or expose labeled rows without changing meaning.
- **KPIs and briefs:** Large tabular numbers and compact labels lead. The featured brief adds a dark green evidence stage with a fluid 24–36px headline, source meters, and a pale-mint action, then returns to neutral glass for metrics and tools.

### Dialogs / Notifications
- **Dialogs:** Up to 420px wide with a viewport margin, 16px radius, strong glass, and the large floating shadow. Backdrops dim and lightly blur; content stays scrollable within the viewport.
- **Toasts and job feedback:** 12px-radius strong glass with 12–14px padding, concise 12px copy, semantic icons, and non-overlapping bottom-right stacking. The active job overlay uses a darker translucent treatment with bright foreground tokens.
- **Motion:** Short fade, rise, and progress transitions clarify arrival and work in progress; reduced-motion mode keeps the information without the movement.

### Authentication / Public / Support
- **Authentication and pairing:** A dark mint/cyan brand panel balances a neutral glass form. The split layout stacks at 900px while preserving the same controls, language switching, and theme behavior.
- **Legal and shared summaries:** The same field and glass support longer reading and evidence lists. Print resets shared summaries to opaque light surfaces, removes actions and floating UI, and avoids breaking cards and records.
- **Rail support:** A green pill launcher opens a 400px strong-glass drawer with inset evidence, citations, messages, and composer. It docks at desktop widths and becomes a full-width mobile sheet with safe-area spacing.

## Do's and Don'ts

### Do:
- Do keep the existing information architecture, control placement, Thai and English copy, and light/dark theme parity when extending a surface.
- Do place neutral translucent panes over the established mint, cyan, and violet field, with readable foreground text above the atmosphere.
- Do use the 4px-based spacing rhythm, 16px card padding, 12px card gaps, and stable tabular row metrics.
- Do preserve the 3px visible focus ring, explicit state colors, 44px phone targets, and reduced-motion behavior.
- Do disable card blur at 600px and below and keep the topbar free of backdrop-filter at every width while retaining translucent material and shadows.
- Do use stronger 28px glass for floating popovers, dialogs, notifications, and drawers that must separate from the workspace.

### Don't:
- Don't introduce a new display face, decorative type treatment, or replacement for Inter + LINE Seed Sans TH.
- Don't turn the ambient field into a competing animated background or require raster artwork to establish the theme.
- Don't use cyan, violet, or source-channel colors as substitutes for the primary action green.
- Don't stack strong blur and heavy shadows on every nested region; use quieter inset glass for internal grouping.
- Don't restore backdrop-filter to phone cards or the topbar without solving fixed-popover containment.
- Don't sacrifice evidence contrast, responsive behavior, keyboard access, or explicit loading, empty, error, selected, and disabled states for visual effect.
