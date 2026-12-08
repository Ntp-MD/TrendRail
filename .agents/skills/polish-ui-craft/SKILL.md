---
name: polish-ui-craft
description: >-
  Universal UI/UX design, component craft, spacing, interaction physics, and
  resilience audit skill for web and app interfaces. Combines creative freedom
  ("guardrails, not templates") with 14 visual hierarchy principles, all 20
  core UI components (Bottom sheet, Drawer, Modal dialog, Toast notification,
  Mega menu, Popover, Tooltip, Hamburger menu, Accordion, Stepper, Segmented
  control, Toggle switch, Carousel, Range slider, Chips, Breadcrumbs, Skeleton
  screen, Pagination, Badges, Empty state), 5 structural spacing rules (8/16/24
  scale, proximity grouping, single leading margin, equal 4-side padding, 48px
  touch targets), 9 ergonomics/interaction rules (<400ms Doherty response,
  masks, focus staging), anti-slop visual/layout/data restraint guardrails,
  forms/validation, data tables, search/combobox/command palettes, AI streaming
  and chat surface craft, typography measure and dark-mode contrast, content
  overflow/data resilience, exhaustive hidden/triggered panel discovery
  (modals, drawers, popovers, nested overlays, breakpoint-only menus, inactive
  tabs, inline disclosures), and full-spectrum viewport audits.
---

# Universal UI/UX & Component Craft

Apply this skill whenever designing, selecting components for, building, polishing, or auditing any interface—dashboards, SaaS tools, consumer apps, mobile flows, e-commerce, or editorial pages—so every view reads effortlessly within 5 seconds, feels unmistakable and alive under the cursor or thumb, stays resilient under extreme data, and preserves distinct visual personality.

## Creative Sovereignty: Guardrails, Not Templates

This skill sets an **ergonomic and legibility floor**, never a cookie-cutter skin. High craft means strong structural discipline paired with bold, authentic product identity.

- **Non-Negotiable Craft Floor:** Readable contrast (`>= 4.5:1` normal text, `>= 3:1` UI graphics), non-clipping multi-script typography (including tall diacritics and Thai/CJK accents), touch-safe hit targets (`48px` primary / `>= 8px` separation on touch screens), `< 400ms` perceived feedback, keyboard/focus access across every overlay and control, `prefers-reduced-motion` safety, and intentional empty/loading/error/overflow states.
- **Open Expressive Canvas:** Brand palette, surface mood (warm editorial, brutalist crisp, frosted glass, deep dark monochrome, vibrant playful), type pairings, visual hierarchy drama, grid asymmetry, card density mood, illustration/icon style, and signature micro-interactions belong completely to the product's creative direction.
- **Creative Override Rule:** When an intentional brand or art-direction choice calls for expressive scale, custom motion curves, or unconventional layout framing, honor that creative choice cleanly while ensuring it never violates legibility, collision safety, keyboard navigation, or edge-case resilience.

## Core Polish Intents (4 Outcomes)

1. **Immediate Comprehension:** A user understands where they are, what changed, and what to do next within 5 seconds.
2. **Deliberate Execution:** Every spacing interval, component choice, alignment edge, and color role looks intentional rather than accidental.
3. **Predictable Responsiveness:** Every pointer, touch, and keyboard action responds smoothly under `400ms` with honest system state.
4. **Edge-Case Parity:** Empty, slow, long-string, extreme-number, narrow-mobile, and error states feel just as finished as the ideal state.

## Decision Heuristics (When Rules Conflict)

1. Clarity beats visual clutter; purposeful rhythm beats rigid density.
2. System-wide consistency beats isolated one-off tweaks, while brand voice stays expressive.
3. Remove friction and noise before adding chrome, dividers, or extra containers.
4. Reach for proven ergonomic conventions first unless a bespoke pattern demonstrably improves speed or delight.
5. Hide secondary complexity behind progressive disclosure without hiding essential active context.

## Task-Based Reference Routing (Load Only What Fits)

To keep context focused, read this `SKILL.md` first and open only the reference files matching the active task rather than loading every guide on a small fix:

- **New page, dashboard, or redesign:** Read [Design Principles](./references/principles.md), [Anti-Slop Guardrails](./references/anti-slop-guardrails.md), [Spacing Craft](./references/spacing-craft.md), and [Component Craft](./references/component-craft.md).
- **Forms, settings, data tables, search, or `Cmd/Ctrl+K`:** Read [Forms, Data Tables, and Search Craft](./references/forms-tables-search.md) plus [Spacing Craft](./references/spacing-craft.md) and [Content Display Intents](./references/content-intents.md).
- **AI assistant, chat drawer, or streaming workspace:** Read [AI, Streaming, and Chat Surface Craft](./references/ai-chat-craft.md) plus [Hidden Panels & Triggered Surfaces Audit](./references/hidden-panels-audit.md) and [Interaction Craft](./references/interaction-craft.md).
- **Micro-interactions, motion, overlays, or responsiveness fixes:** Read [Interaction Craft](./references/interaction-craft.md), [Component Craft](./references/component-craft.md), and [Content Display Intents](./references/content-intents.md).
- **Full UI, responsive, or hidden-panel audit:** Read [Hidden Panels & Triggered Surfaces Audit](./references/hidden-panels-audit.md), [Anti-Slop Guardrails](./references/anti-slop-guardrails.md), and [Content Display Intents](./references/content-intents.md).

## Ordered 6-Stage Craft Pipeline

Move through these six stages in order when building new surfaces or diagnosing and polishing existing ones:

### Stage 1: Information, Visual Hierarchy & Anti-Slop Restraint

Structure what matters above the fold, group related concepts by proximity rather than boxes, enforce one clear focal point per region, keep color meaningful, and design for accessibility first. Consult [Design Principles](./references/principles.md) for all 14 universal UI and visual hierarchy principles, and [Anti-Slop Guardrails](./references/anti-slop-guardrails.md) to eliminate generic AI defaults (blanket gradients/glass/glow, starter 4-KPI dashboard templates, decorative emoji/eyebrow pills/pulsing dots, dead controls, fabricated metrics, and endless idle loops) while preserving intentional brand character.

### Stage 2: Component Selection & Pattern Craft (20 Core UI Components)

Pick the exact UI grammar that matches the interaction's commitment level, cardinality, and viewport before writing layout CSS. Consult [Component Craft](./references/component-craft.md) for full selection rules, ergonomics, and creative latitude across all five families:

- **Layered Overlays & Surfaces:** **Tooltip** (micro hover/focus hint), **Popover** (anchored collision-safe interactive menu/picker), **Bottom sheet** (thumb-zone touch overlay with safe-area padding), **Drawer** (edge slide-over nav/workspace inspector), **Modal dialog** (blocking commitment dialog with focus trap and viewport-clamped scrolling body).
- **Navigation & Progressive Disclosure:** **Hamburger menu** (compact trigger for constrained screens opening drawer/sheet navigation), **Mega menu** (structured multi-column deep navigation), **Breadcrumbs** (structural location hierarchy with `aria-current="page"`), **Accordion** (in-place vertical section disclosure).
- **Input Controls & Choice Architecture:** **Toggle switch** (instant `role="switch"` binary state with `< 400ms` optimistic feedback), **Segmented control** (2–5 visible peer choices), **Chips** (tactile filter, choice, or removable tag tokens), **Range slider** (bounded numeric/dual-handle tuning with live readout and full keyboard steps), **Stepper** (both 3–6 stage *Process stepper* workflows and discrete `-` / value / `+` *Numeric stepper* counters).
- **Browsing & Collection Pacing:** **Carousel** (scroll-snap horizontal spotlight with visible edge cues and accessible Prev/Next controls), **Pagination** (URL-synced, accessible chunked table/catalog navigation).
- **Status, Feedback & System States:** **Badges** (passive high-contrast count/status metadata), **Toast notification** (`aria-live` non-blocking outcome confirmation with optional Undo), **Skeleton screen** (layout-matched loading geometry for waits `> 300ms`), **Empty state** (clear explanation plus one actionable recovery path for zero, filtered, error, or no-access states).
- **Composite Workflows & Streaming Surfaces:** Consult [Forms, Data Tables, and Search Craft](./references/forms-tables-search.md) for form validation, mobile input ergonomics (`>= 16px`, `inputMode`), sortable/selectable tables, and debounced search/combobox/`Cmd+K` flows. Consult [AI, Streaming, and Chat Surface Craft](./references/ai-chat-craft.md) for AI tool-execution transparency, non-fighting sticky-bottom auto-scroll, clean Markdown/code rendering, Stop/Retry controls, and chat-to-modal Top Layer coordination.

### Stage 3: Spatial Rhythm & Layout Craft (5 Rules)

Consult [Spacing Craft](./references/spacing-craft.md) for density adaptations and checklists:

1. **One scale (8, 16, 24):** Build spacing rhythm on `8px`, `16px`, and `24px` (plus `4px` micro pairing strictly between labels and fields).
2. **Group by proximity:** Separate items inside a logical group by `8px` and distinct groups or stacked cards by `24px` (`16px` inside dense mobile surfaces).
3. **One leading margin:** Align headings, descriptions, metadata, form labels, and primary actions cleanly down a shared inline-start rail.
4. **Equal 4-side card padding:** Give cards, sheets, dialogs, and popovers symmetric padding (`16px` compact / `24px` primary), separating inner elements via parent layout gap instead of uneven insets or outer margins.
5. **Room for thumbs:** Make touch/mobile (`< 1024px`) primary interactive targets `48px` tall (`44px x 44px` minimum where layout-locked) with `>= 8px` clear gap between neighboring controls.

### Stage 4: Interaction & Ergonomics Craft (9 Principles)

Consult [Interaction Craft](./references/interaction-craft.md) for timing targets, reduced-motion safety, and component pairings:

1. **Pulse to confirm:** Acknowledge discrete state confirmations (**Toggle switch**, copy buttons, bookmark/done actions) with a one-shot `220ms–320ms` pulse paired with readable feedback.
2. **Expand the same element:** Morph **Popover**, inline search, and **Accordion** panels directly from their anchor trigger without teleporting focus.
3. **Crossfade icons with blur:** Transition binary swaps (**Hamburger menu**, sidebar toggle, copy, theme) over `140ms–200ms` via opacity, subtle scale, and optical blur while keeping SVGs `aria-hidden="true"`.
4. **Rubber band past the edge:** Give **Bottom sheet**, **Drawer**, **Popover**, and tactile **Chips** gentle spring settles and `overscroll-behavior: contain` without hijacking native scroll physics.
5. **Reveal with masks:** Signal hidden horizontal overflow on **Carousel**, **Chips** strips, and wide tables with dynamic `mask-image` fades and focus `scroll-margin`.
6. **Stage the focus:** Choreograph **Modal dialog**, **Drawer**, and **Bottom sheet** entrances under `250ms` with backdrop dimming, cyclic `Tab` focus trapping, `Escape` dismissal, and trigger focus restoration.
7. **Fitts's law:** Keep object actions close to headers/rows, desktop toolbar siblings equal in height, and mobile controls comfortably sized and spaced (`48px` / `>= 8px` gap).
8. **Hick's law:** Surface one clear primary action per region, tuck secondary options behind progressive disclosure (**Popover**, **Accordion**, **Drawer**), and display active filter **Chips** or **Badges** visibly.
9. **Doherty threshold (< 400ms):** Respond under `400ms` via optimistic updates with rollback on reversible toggles, honest pending widths on irreversible submits, and **Skeleton screen** placeholders for slower fetches.

### Stage 5: Content Resilience & Display Fixes

Consult [Content Display Intents](./references/content-intents.md) whenever long strings break flex/grid containers, tabular numbers jitter, **Badges** or **Chips** crush icons, sticky table headers disappear, charts tangle, dates lack context, or hover states lock out touch users. Keep long-form copy within a comfortable `55–75ch` reading measure, keep mobile inputs `>= 16px` to prevent iOS auto-zoom, enforce multi-script line-heights (`>= 1.35–1.5` for Thai diacritics and tall glyphs), and verify dark-mode comfort and muted contrast across nested surfaces.

### Stage 6: Full-Spectrum Verification & Resilience Audit

Validate built interfaces end-to-end across desktop (`1440px`), laptop/tablet (`1024px`), phone (`390px`), and ultra-narrow (`320px`) viewports, light and dark themes, and all active locales. Never audit only first-paint visible content: follow [Hidden Panels & Triggered Surfaces Audit](./references/hidden-panels-audit.md) to discover and test every surface revealed only after a click, tap, hover, shortcut, URL parameter, or breakpoint switch.

1. **Hidden Panels & Nested Overlay Discovery Audit:** Follow [Hidden Panels & Triggered Surfaces Audit](./references/hidden-panels-audit.md) to run both a source inventory (modals, drawers, sheets, native `popover`/`<dialog>`/`<details>`, URL/hash/role gates, breakpoint-only `...` overflow menus) and a multi-breakpoint live DOM trigger harvest (`1440px` + `390px`). Recursively scan *inside* every opened panel for Depth >= 2 nested triggers (modal inside chat popover, `<select>` or tabs inside modal, confirm dialog inside dropdown). For each opened panel, run live hit-testing (`document.elementFromPoint`) to prove no native Top Layer or sibling backdrop covers it, confirm viewport collision flipping/clamping, zero clipping by overflow ancestors, internal scrolling, sticky footer actions, clean single-`Escape` top-most dismissal + focus return, and uniform toolbar heights.
2. **Multi-Script Typography & Spacing Audit:** Verify symmetric 4-side card padding, shared leading edges, unbroken headings (including inside narrow `390px` panel headers), crisp upper/lower vowel and diacritic clearance (including Thai/CJK/Latin mixes), and `>= 48px` touch targets (`44px` minimum floor) with `>= 8px` spacing below `1024px`.
3. **Stress & Edge-Case Parity Audit:** Inject `0` items and empty search results (**Empty state**), slow loads (**Skeleton screen**), `120`-character unbroken strings (`min-width: 0`, `overflow-wrap: anywhere`, contained scrollers), and extreme figures (`0`, `null`, negative numbers, `9,999,999,999`) verifying zero raw `null`/`NaN` leaks, localized select/tab labels (no raw enum keys), clean `400` validation vs `500` error copy, viewer/read-only gating, and zero horizontal page scroll.
4. **Keyboard, Screen-Reader & Reduced-Motion Audit:** Verify logical `Tab` order, visible `:focus-visible` indicators, focus traps inside overlays, single-`Escape` top-layer dismissal + trigger focus return, semantic ARIA roles/live regions (**Toast notification**, **Toggle switch**, **Segmented control**, **Breadcrumbs**, **Pagination**, **Stepper**), zero console/hydration errors, zero orphan backdrops/scroll-locks after close, and clean fallback under `prefers-reduced-motion: reduce`.
5. **Coverage Proof:** Record every hidden panel opened (and explicitly list any hidden panel that could not be triggered due to role, plan, or external auth) so no hidden surface is silently skipped.

## Project Adaptation

This skill stays universal across frameworks and codebases. Always pair it cleanly with the active project's own engineering constraints:

- Map spacing, radii, typography, motion durations, elevation, and z-index layers to the active project's design tokens and CSS architecture first rather than inventing parallel constants.
- Reuse the project's established UI primitives (design-system buttons, dialogs, popovers, forms, toasts) whenever present, keeping brand styling cohesive.
- Follow the repository's own verification commands, lint rules, and change-delegation workflow when modifying protected source paths.

## Universal Polish Self-Review Checklist

- Does the view communicate system status, hierarchy, and next action within 5 seconds?
- Does every interaction use the most fitting component from the 20-component catalog rather than forcing an over-heavy modal or hidden hover trap?
- Are `8 / 16 / 24` rhythm, single leading edges, symmetric 4-side card padding, and `48px` mobile targets (`>= 8px` gaps) consistent across every state?
- Do overlays never clip, respond in `< 400ms`, trap and restore focus cleanly, and degrade gracefully under `prefers-reduced-motion: reduce`?
- Were *every* hidden and trigger-revealed panel (including mobile-only overflow menus, inactive tabs, inline expanders, URL/role-gated panels, and Depth >= 2 nested overlays) discovered, opened across desktop and mobile, hit-tested (`elementFromPoint`) against Top-Layer conflicts, tested in light/dark themes and every locale, and explicitly accounted for in the audit report?
- Do **Skeleton screen**, **Empty state**, **Toast notification**, error, and extreme-data stress states preserve layout stability and look as crafted as the happy path?
- Do forms, data tables, search/combobox flows, and any AI/streaming chat surfaces uphold [Forms, Data Tables, and Search Craft](./references/forms-tables-search.md) and [AI, Streaming, and Chat Surface Craft](./references/ai-chat-craft.md) (inline bound errors, `>= 16px` mobile inputs, non-fighting streaming scroll, Stop/Retry, and clean Markdown)?
- Does the UI pass [Anti-Slop Guardrails](./references/anti-slop-guardrails.md) (token-driven restraint, concentric radii with optional `corner-shape: squircle` on prominent rounded surfaces, honest workflow-first layout, working controls, no decorative emoji/pulsing dots/redundant pills, and real or honestly empty data)?
- Is the creative voice distinct and intentional while upholding the ergonomic floor?
