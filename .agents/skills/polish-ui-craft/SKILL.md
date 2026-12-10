---
name: polish-ui-craft
description: >-
  Use when designing, building, polishing, or auditing web or app interfaces.
  Covers hierarchy and visual restraint, spacing and touch targets, 20 core
  components, forms, tables, search, AI chat, content resilience, accessibility,
  and triggered-surface audit evidence.
---

# Polish UI Craft

Use this skill for dashboards, tools, consumer apps, stores, chat, settings, and editorial pages from information architecture through shipped state. The guidance is framework-neutral. Apply it with the product's own components, tokens, and constraints.

## Craft Standard

- **Hard gate: no first-paint verdict.** Never close an audit after checking only first paint. An audit is complete only when a Trigger Inventory exists and every applicable group in the Trigger Matrix (see Discovery) has been exercised; anything untested is reported as N/A or Blocked with a reason, never silently passed.
- **Fixed floor, open skin.** Preserve readable contrast, non-clipping text in every script, touch-safe targets, fast feedback, keyboard and screen-reader access, reduced-motion safety, and honest empty, loading, error, and overflow states. Palette, surfaces, type pairing, density, composition, illustration, and signature motion remain the product's creative choice.
- **Four outcomes.** Help users understand their position, changes, and next action within five seconds. Make every interval and component choice look deliberate. Respond to pointer, touch, and keyboard within `400ms` with honest state. Finish edge cases as carefully as the happy path.
- **Conflict order.** Follow this priority order. Choose clarity, then system consistency, subtraction of unnecessary chrome, familiar ergonomics, and progressive disclosure that keeps essential context visible.
- **Creative override.** Intentional expressive scale, motion, or framing may depart from these defaults, but never at the cost of legibility, collision safety, keyboard operation, or resilience.

## Design Principles and Visual Restraint

### Fourteen principles

1. **Purpose.** Serve the user's active question. Put system status, blockers, and the next action where they can be seen without deep scrolling. Keep deeper inspection available without crowding the entry view.
2. **Flow.** Orient first, then navigation, records, and detail on demand. Keep raw secondary metadata out of overview screens. Connect summary values to their filtered detail or source workflow.
3. **Hierarchy.** Lead attention with size, weight, contrast, accent, and placement. Establish one focal point per region, align content to predictable scan paths, and reserve strong emphasis so it keeps its authority.
4. **Gestalt.** Group with proximity before borders, rules, or nested cards. Give equivalent controls equivalent grammar, align to shared grid anchors, and keep figure and ground distinct in both themes. Avoid boxes inside boxes.
5. **Rhythm and consistency.** Limit spacing steps, radii, and type sizes. Render the same pattern the same way everywhere, keep a calm vertical cadence, and follow proven conventions unless an alternative clearly improves speed or delight.
6. **Data-ink.** Give weight to content, controls, and data. Remove ornamental dividers, heavy frames, and fake depth. Label data directly where possible and keep axes, gridlines, and captions quieter than the signal.
7. **Preattentive cues.** Make errors, active filters, and changes register through contrast in hue, luminance, weight, or shape. Reserve semantic color for semantic meaning. Encode quantities with aligned position or length. Avoid areas, angles, and faint gradients that are hard to judge.
8. **Cognitive load.** Chunk complex settings and workflows. Show primary controls first and disclose secondary parameters progressively. Keep active filters, steps, modes, and location visible. Declare timeframes, units, and sources.
9. **Interaction physics.** Put frequent actions near their object. Confirm hover, press, focus, busy, success, and failure states. Make interactive elements look interactive and static badges look static. Prefer reversible actions, drafts, and Undo over interruption.
10. **Perceived performance.** Reserve geometry before content arrives. Match skeletons to the eventual layout, update safe actions optimistically, and animate only to explain origin, continuity, or feedback.
11. **Data trust.** Show freshness, source, and units where staleness could mislead. Replace raw `null`, `undefined`, and stack errors with useful states. Keep precision, sign, and formatting consistent. Start bars at zero and label truncation or outlier scales.
12. **Detail craft.** Optically align icons, glyphs, and edges. Keep strokes crisp and radii concentric. Prevent orphan headings and clipped diacritics. Check every component with empty, single, dense, long, extreme, offline, and error data.
13. **Aesthetic usability.** Sloppiness reads as fragility. Disciplined structure makes expressive brand choices feel trustworthy.
14. **Accessibility.** Never communicate by color alone. Maintain contrast, visible focus, landmarks and roles, full keyboard operation, live announcements where needed, and reduced-motion fallbacks.

### Anti-slop restraint

- Derive surfaces, borders, accents, and type behavior from semantic tokens and the product's art direction. Do not default to blue-purple gradients, neon dark mode, blurred hero orbs, or stock grid backgrounds.
- Limit `backdrop-filter` glass and glow to one or two focal elements per view. Leave surrounding chrome, cards, and navigation solid. Reserve shadows for real elevation. Keep most controls, inputs, buttons, and badges on the design system's radius scale, and reserve pill radii for cases that need them.
- Spend the primary accent only on key actions, active states, and focal indicators. Even a restrained interface needs identity. Build it through typographic scale, density, imagery, and precise interaction states.
- Design around the user's decision. Avoid starter-shell patterns such as a generic sidebar with four KPI cards, equal filler cards, arbitrary bento grids, filler panels, and tables copied from a template. Vary structure by real content weight.
- Treat navigation as first-class UI. Group destinations logically, mark the active route with shape or weight as well as color, expose a real collapse control with `aria-expanded`, and ship only links and actions that work. Remove row menus with no working actions.
- Title every chart with the question it answers. If one figure or sentence answers better, skip the chart. Put the field that drives the next table decision early in each row.
- Keep decorative emoji out of headings, buttons, navigation, and section labels unless user-authored. Avoid redundant eyebrow pills above an H1, meaningless colored card stripes, arrows appended to every button, decorative "AI" capsules, and fake pulsing status dots. Use an indicator only for a real live, active, warning, or error state.
- Make motion finite and purposeful. Never run idle floating, bouncing, or pulsing loops. Use motion to stage a transition, confirm an action, or explain spatial change, then settle.
- Do not fabricate totals, deltas, feeds, or people. Show real data, an honest empty state that names the cause and next action, or an explicitly labeled prototype placeholder. Use instructional input placeholders. Do not fill them with dummy personal records.
- Write direct, grounded interface copy tied to real behavior. Remove hype, slogans, and unverified claims. Give media explicit dimensions or `aspect-ratio`, load the primary hero image directly in HTML with eager loading and high fetch priority, and defer non-critical third-party scripts.

## Spacing, Targets, and Layout

Use parent flex or grid gap with semantic spacing tokens to separate siblings. Let density flex by product intent, but keep the base progression intact.

1. **One scale.** Build the rhythm from `8px`, `16px`, and `24px`, then `32px`, `48px`, and `64px` for larger editorial sections. Reserve `4px` only for label-to-field or metric-label-to-value micro couplings. Avoid arbitrary `13px`, `19px`, or `22px` gaps.
2. **Proximity.** Separate members of one cluster by `8px`. Separate distinct groups, sections, or stacked cards by `24px`, or `16px` inside compact mobile layouts. Never put neighboring clickable controls closer than `8px`.
3. **One leading rail.** Align headings, descriptions, metadata, labels, and primary actions down a shared inline-start edge. Reserve a second deliberate rail for a clearly split composition.
4. **Symmetric surface padding.** Give cards, dialogs, drawers, sheets, popovers, banners, and empty states equal padding on all four sides, using `16px` compact and `24px` primary. Create internal rhythm with parent gap. Keep skeleton and empty-state frames on the same padding so transitions do not jump. Add device safe-area clearance deliberately where required.
5. **Room for thumbs.** Below `1024px`, make primary interactive targets `48px` tall, with a `44px x 44px` floor only where layout forbids more. Keep at least `8px` between neighboring targets. Preserve crisp `36px–40px` desktop controls where appropriate.

Verify `1440px`, `1024px`, `390px`, and `320px`, adding tablet widths when the layout changes there. No alignment, label, or container may create horizontal page overflow.

## Component Choice and Craft

Escalate overlay weight with commitment. Use a tooltip for a hint, a popover for an anchored interactive surface, a bottom sheet for mobile thumb reach, a drawer for persistent navigation or a spacious inspector, and a modal only for blocking decisions. Match choice controls to cardinality. Use a switch for binary state, a segmented control for two to five peers, chips for tokens or filters, a slider for a bounded range, and a stepper for ordered stages or small integer changes. Use breadcrumbs for hierarchy, accordions for in-place disclosure, carousels for curated horizontal sets, pagination for deterministic slices, badges for passive metadata, toasts for transient outcomes, skeletons for geometry-matched waits, and empty states for recovery.

Style all components in the product's voice while preserving the behavior below.

### Layered overlays and surfaces

- **Tooltip.** A transient, non-interactive hint for an icon, shortcut, abbreviation, or clipped value. Trigger on pointer hover and `:focus-visible`, usually after `150ms–300ms`, close quickly on exit, support `Escape`, and flip or shift at viewport edges. Link it with an accessible description. Never place buttons, fields, warnings, or required comprehension inside it.
- **Popover.** An anchored surface for menus, filters, pickers, quick actions, and short forms. Do not use it for long forms, deep flows, or blocking confirmation. Render through a portal or fixed coordinates to escape clipping and apply collision flip with an `8px–12px` viewport margin. Dismiss on outside press, `Escape`, inner navigation, and relevant outer scroll. Return focus to the trigger. Allow internal scrolling in tight viewports and settle in under `220ms`.
- **Bottom sheet.** A thumb-zone surface for compact viewports. Respect bottom safe area, keep scrolling inside the body with `overscroll-behavior: contain`, support content-fit, half, and near-full snap heights without hijacking native gestures, and pair drag dismissal with a visible close control. Dim the background, lock page scroll, trap focus, restore the trigger, and use a popover or drawer for desktop pointer users where that keeps context closer.
- **Drawer.** An edge panel for navigation, inspectors, editors, carts, or a side workspace. Use a non-modal collapsible panel beside content on wide screens. Use a scrim and focus trap when overlaid on narrow screens. Pin the titled header and footer actions, scroll the middle independently, animate along the edge in `160ms–240ms`, close on `Escape` and scrim press, respect reduced motion, and return focus. Avoid tiny two-choice confirmations here.
- **Modal dialog.** Reserve it for irreversible confirmation, focused creation, critical alerts, or gates that need full attention. Do not use it for routine notifications or casual detail, and do not stack modals. Expose dialog semantics with `role="dialog"`, `aria-modal="true"`, and `aria-labelledby`. Cycle `Tab` and `Shift+Tab`, focus a safe action or the heading, and restore the opener. Clamp height to the viewport, keep symmetric padding, pin header and footer, scroll the body with containment, and finish entrance under `250ms`. Guard dirty work from backdrop dismissal.

### Navigation and disclosure

- **Hamburger menu.** A compact trigger for constrained screens. Do not hide primary desktop destinations that already fit. Give it a `48px` mobile target, `aria-expanded`, `aria-controls`, and a clear label. Crossfade menu and close glyphs, open a focus-trapped drawer or sheet with navigation rows at least `48px` tall, and support `Escape` plus immediate focus return.
- **Mega menu.** A multi-column panel for deep, grouped catalogs or product suites, typically with at least eight links and meaningful headings. Align columns to shared rails. Support hover intent or a safe triangle into the panel and full keyboard parity. Open with `Enter`, `Space`, or `ArrowDown`, move within with arrows and `Tab`, and close with `Escape` while returning focus. Degrade to drill-down panels or accordions on touch screens.
- **Breadcrumbs.** Reserve this pattern for a true structural trail from section to category to record. Use primary navigation and browser history for their own jobs. Use a labeled navigation landmark and ordered list, mark the current page with `aria-current="page"`, and hide separators from assistive technology. Collapse middle segments behind an accessible ellipsis control while keeping root and parent visible. Give standalone mobile links at least `44px` height.
- **Accordion.** Vertical in-place disclosure for FAQs, settings, or grouped details. Do not hide primary metrics or content that must be compared side by side. Make the full header row a button in a heading, or a semantic summary, with at least `48px` mobile height. Animate the cue in `140ms–200ms`, preserve leading alignment, avoid scroll jumps or clipping, and choose single-open or multi-open behavior deliberately.

### Input controls and choice

- **Toggle switch.** Use it for immediate binary system state. Batched forms that wait for Save use a checkbox. Apply `role="switch"`, `aria-checked`, and a bound visible label. Preserve position, label, or thumb icon as well as color. Update optimistically within `400ms`, glide or pulse subtly, and roll back with an inline error or toast on failure. Keep thumb, track, and ground distinct in both themes and provide a `44px–48px` hit area.
- **Segmented control.** Two to five mutual-exclusion options of comparable weight. Use a select, menu, or scrollable chips for more or for very uneven labels. Give segments equal height (`36px` desktop, `48px` touch), a strong active state beyond hue, and appropriate radio-group, tab, or pressed-button semantics with arrow-key behavior. Let localized labels wrap or scroll without collapsing.
- **Chips.** Compact filters, choices, presets, or removable tags. Make them clearly interactive and distinct from passive badges, with focus and press states, at least `8px` between them, and `44px–48px` touch height. Separate toggle from remove behavior and keep the remove target from colliding with the chip body. Cap dense strips with a `+N` popover or drawer, or use horizontal scroll with edge masks and focus margins.
- **Range slider.** Direct tuning of a bounded single or dual-handle range. Show live value, unit, bounds, and tabular digits, and distinguish active and inactive track by more than color. Give each thumb a `44px–48px` hit area. Support arrows, `PageUp`/`PageDown`, `Home`, and `End`. Label dual handles and prevent crossover. Pair with numeric inputs when exact values matter.
- **Stepper.** Choose the right form. A process stepper shows three to six ordered steps, supports review of completed work, marks the active step with `aria-current="step"`, and conveys done, current, and upcoming states with checks and text labels while using color as reinforcement. On mobile, compact it to "Step X of Y" with progress. A numeric stepper handles small integer changes with `-`, value, and `+`, touch targets of `44px–48px`, clear separation, tabular digits, and explicit disabled boundary labels. Add direct entry for large jumps.

### Browsing and collections

- **Carousel.** A curated horizontal showcase. Prefer native scroll with `scroll-snap-type` and `overscroll-behavior-inline: contain`, a visible peek, or edge masks. Provide accessible Previous and Next controls and slide position (`Slide 2 of 5`), keep slide heights uniform, and never place essential navigation, warnings, or comparisons only on later slides. Autoplay requires visible pause and resume, must pause on hover and focus, and must be disabled under reduced motion.
- **Pagination.** Deterministic navigation for large record sets, search results, and archives. Reflect page and page size in URL state where appropriate, show total count or visible range, mark the current page with `aria-current="page"`, and truncate long ranges predictably. Disable boundary controls clearly, use `44px–48px` mobile targets with `8px` gaps, and return to the list top with a calm busy state when the page changes. Prefer this over fragile infinite scroll when users need to return to a slice or reach a footer.

### Status and system states

- **Badges.** Passive status, category, or count metadata. Use a non-interactive element, keep foreground contrast at least `4.5:1` in both themes, never rely on hue alone, and reserve saturated semantic colors for real status. Cap large counts (`99+`), prevent wrapping or flex shrinkage beside long titles, and do not make badges look like buttons or filter chips.
- **Toast notification.** A brief non-blocking outcome such as saved, copied, or moved, ideally with Undo. Use `role="status"` or `aria-live="polite"` without stealing focus, keep copy to one line plus one action, auto-dismiss normal confirmations after `3s–5s`, and pause the timer on hover or focus. Keep actionable errors until dismissed or resolved. Place toasts clear of sticky bars, launchers, and mobile safe areas. Never hide validation or irreversible recovery instructions in a toast.
- **Skeleton screen.** A low-contrast structural preview for waits beyond about `300ms`. Cached transitions under `150ms` should show their immediate state. Match the real container aspect ratio, padding, row heights, and column tracks to prevent layout shift. Mark decorative blocks `aria-hidden` and expose `aria-busy="true"` or an equivalent loading status. Animate only under no-preference, with a static tint under reduced motion.
- **Empty state.** A deliberate panel for first use, no filter matches, load failure, or no permission. Explain why the area is empty and offer at most one clear next action, such as add, clear filters, connect a source, or retry. Distinguish first-use from filtered and permission variants, give filtered results a one-click reset, avoid blame, use the same four-side padding as loaded content, and prevent compact cards from collapsing into slivers.

## Interaction and Motion

Map timing and easing to semantic tokens. Gate non-essential springs, blurs, shimmers, and autoplay under `prefers-reduced-motion: no-preference`, and preserve full keyboard and assistive access for every pointer or touch interaction.

1. **Confirm once.** Acknowledge toggles, copy, save, completion, or starring with a single `220ms–320ms` pulse or settle, paired with readable text, icon change, or live announcement. Never loop it.
2. **Expand from the anchor.** Grow popovers, mega menus, accordions, and inline search from their trigger and keep spatial continuity. Escape clipping ancestors with fixed or root layering, collision awareness, and focus restoration on collapse.
3. **Crossfade icons.** Swap menu/close, copy/check, theme, and sound glyphs over `140ms–200ms` with opacity, subtle scale, and light optical blur in a fixed-size slot. Hide decorative SVGs from assistive technology and update the accessible button label immediately.
4. **Settle past the edge.** Use restrained spring or scale feedback on chips, thumbs, popover reveals, and sheet snaps without overriding native scroll. Contain internal momentum with `overscroll-behavior: contain`.
5. **Reveal with masks.** Use position-aware edge fades for horizontal carousels, chip strips, wide tables, and scrollable overlay bodies, removing a fade when flush to that edge. Do not mutate server-rendered attributes before hydration. Give keyboard-scrolled targets enough `scroll-margin` to stay clear of sticky chrome.
6. **Stage focus.** Dim the backdrop and enter blocking overlays within `250ms`. Deliberately focus the surface. Trap focus cyclically. Close only the topmost layer on `Escape`. Restore focus to the opener. Guard dirty forms from accidental dismissal.
7. **Fitts's law.** Keep row and card actions near their object, give desktop toolbar siblings equal height, and size mobile controls for thumbs (`48px` primary, `44px` floor, `8px` separation). Place frequent mobile actions within thumb reach at the bottom of the viewport.
8. **Hick's law.** Offer one primary action per region. Put secondary options behind a popover, accordion, drawer, or progressive disclosure, keep peer switches bounded, and show active filters, steps, and location so users can see current choices without holding them in memory.
9. **Doherty threshold.** Keep every action feeling immediate under `400ms`. For reversible actions, update optimistically and roll back with clear recovery. For sensitive or irreversible mutations, preserve button width, show an inline spinner or `aria-busy`, and block duplicate submits. Use geometry-matched skeletons beyond about `300ms` and resolve to a deliberate empty or error view.

## Forms, Tables, and Search

### Forms and validation

- Give every control a persistent visible label bound to it. Never use placeholder text as the only label. Bind helper text and errors with `aria-describedby`. Set `aria-invalid` when validation fails. Use semantic `type`, `inputMode`, and `autocomplete` values for mobile keyboards.
- Keep text inputs, textareas, and selects at least `16px` on touch viewports to prevent iOS focus zoom. Allow paste in every field, including codes, URLs, passwords, and formatted identifiers. Normalize harmless whitespace on submit so valid input is accepted.
- **Audit joined input and toggle focus.** Test a field joined to an attached control, such as a password input with show/hide or a toggle inside the field frame, with keyboard, pointer, and forced-colors rendering. Both parts need a visible focus indicator. Focusing the input must produce one continuous rounded perimeter with no seam, doubled stroke, stray outline, or collision with the toggle. Cover every reachable public and auth state with synthetic input.
- Validate after the user leaves a field or submits the form. Clear an error as soon as the value becomes valid. Write specific guidance ("Enter a valid email address" or "This key cannot be stored here"). Avoid generic copy such as "Invalid input". On failed submit, focus the first invalid control or a linked form summary and scroll it into comfortable view.
- Prevent duplicate submits while a mutation is in flight, preserve button width, and update the label or busy state. Guard dirty edits in dialogs, drawers, and settings from silent loss. Match friction to reversibility. Apply immediate action plus Undo to reversible changes. Reserve a blocking confirmation that names the exact target and consequence for irreversible ones.

### Data tables

- Put the identifying and decision-driving columns early. Remove filler columns copied from a starter table. Use tabular numerals, right-align numbers and currency, left-align text, and give timestamps consistent widths.
- Make sortable headers native buttons inside header cells with `aria-sort="ascending"`, `"descending"`, or `"none"` plus a visible direction indicator beyond color.
- When rows are selected, show the count, a clear selection action, and bulk actions in a stable toolbar or floating bar that never covers headers, pagination, or sticky footers.
- Do not hide essential row actions solely behind pointer hover. Keep frequent actions visible or place every working action in a `...` popover. Keep menus free of dead ends.
- Separate first-use emptiness from filtered emptiness. Offer a create path in the first case and a one-click filter reset in the second.
- For narrow screens, choose and test one deliberate strategy per table. A bounded horizontal scroller with `min-width: 0`, `overflow-x: auto`, optional sticky opaque first column, and edge fades can hold a dense comparative table with zero document overflow. Responsive card rows can preserve the title, key metric or status, and accessible row actions with `48px` touch targets.

### Search and command palettes

- Debounce remote queries by `200ms–350ms`. Cancel or ignore stale responses so an older request cannot replace newer results.
- Distinguish loading, zero results, and fetch failure. Show subtle inline or skeleton progress, name the active query in a no-match message with a clear action, and show a Retry action on failure so the dropdown never goes blank.
- Provide a keyboard-reachable Clear button whenever text exists and return focus to the field after clearing.
- In a combobox or command palette, support `ArrowDown` and `ArrowUp` with predictable wrap or clamp, `Enter` to select, and `Escape` to clear or close. Apply `role="combobox"`, `aria-expanded`, `aria-controls`, and `aria-activedescendant` or roving focus.
- Render localized display labels for selected values and options, never raw database keys or enum values. Show platform-appropriate shortcut hints, disable global shortcuts while typing in unrelated fields, and restore focus to the originating trigger on close.

## Content, Typography, and Data Resilience

### Text and typography

- Truncate single lines with ellipsis at container bounds, but let wrappers, scrollers, tables, and long flex or grid children shrink with `min-width: 0` or `minmax(0, 1fr)`. Lock icons and badges with `flex-shrink: 0` so long titles cannot crush them.
- Clamp preview prose with a clear expansion path. Collapse the middle of identifiers and codes while keeping their leading and trailing segments. Wrap unbroken URLs, hashes, and 120-character tokens inside their container with `overflow-wrap: anywhere`. Add a truncation tooltip only when text is actually clipped, and always copy the full underlying value.
- Use a face that separates look-alike characters such as `0`/`O` and `1`/`l`/`I` for codes and identifiers. Give multi-script and Thai diacritic text line-height of at least `1.35–1.5`, with overflow safety for upper and lower marks. Keep body text around `14px–16px`, mobile inputs at least `16px`, long-form copy at `55–75ch`, and visible size and weight separation from H1 to body. Balance prominent heading wraps.
- Remove redundant chrome, keep prose in clear human language, and preserve a clear reading order for screen readers.

### Numbers and data display

- Use tabular figures and consistent alignment in numeric columns. Reserve minimum widths so ticking counters and slider readouts do not jitter.
- Compact very large KPI values gracefully and expose the exact figure on demand. Keep tiny non-zero activity distinct from zero, and distinguish a real `0` from missing or unavailable data.
- Use consistent precision, signed deltas with an explicit `+` or `-` and icon or text beyond color, and state shared units once in a header or axis. Label estimates and sampled figures. Never present them as exact.

### Layout stability, density, and overflow

- Reserve geometry for async cards, media, charts, and button busy labels. Mount layout-matched skeletons, explicit aspect ratios, stable scrollbar gutters, and metric-compatible font fallbacks. During revalidation, keep existing results visible with subtle progress while new data arrives.
- Cap crowded chips behind a `+N` trigger, summarize avatar stacks with a counter, show essential table columns first, and move deep metadata into an accordion, drawer, or mobile card. Bound dashboard previews with one clear view-all path.
- Keep filter toolbars focused. Make frequent search and presets visible, keep secondary parameters in a popover or disclosure, show the active count in a badge, and show active choices in removable chips.
- Signal horizontal overflow with directional masks and focus margins. Keep sticky table headers opaque and pin identifying columns when useful. Render popovers, tooltips, and row menus above clipping ancestors with portal or fixed layering, collision flipping, and clamp margins. Keep dialogs, drawers, and sheets within viewport and safe-area bounds with pinned actions and internal scrolling.
- Use `overscroll-behavior: contain` inside scrollable overlays and nested scrollers. Virtualize or chunk very long lists, use URL-synced pagination for reference data, and group rapid live updates without shifting a row out from under an active pointer or focus.
- For charts, surface the top series and consolidate long tails. Focus the selected series or use small multiples. Prefer horizontal bars to diagonal labels when categories are dense, thin time ticks, handle outliers without crushing the baseline, and turn many radial slices into bars. Label marks directly and render an intentional empty frame when zero data exists. Strip axes from sparklines.
- Keep relative timestamps current without flicker, state the timezone when ambiguity matters, deduplicate repeated month or year tokens in ranges, and use fixed-width tabular dates in tables.

### Responsive and visual finish

- Let card collections wrap through intrinsic minimums, and adapt component interiors such as segmented controls, toolbars, steppers, and mega menus down to `320px`. Scale display headings fluidly while keeping body text comfortable. Confirm zero horizontal page overflow at every checked width.
- Give every hover-only detail an equivalent focus and touch path. Keep critical row actions visibly reachable on touch. Hide duplicate decorative layers with `aria-hidden` while preserving accurate labels, live regions, and focus behavior.
- Optically center icons, arrows, badges, and caps. Use crisp strokes and tonal hairlines. Keep nested corners concentric with `innerRadius = max(0, outerRadius - padding)`.
- For prominent rounded surfaces (at least `12px` radius), progressively enhance with `corner-shape: squircle` where smooth G² continuity suits the brand, while keeping `border-radius` as the universal fallback. Do not use superellipses on deliberately sharp, chamfered, or brutalist designs.
- Avoid pure white text on pure black. Use soft high-contrast ink on layered dark surfaces, and verify muted labels, links, borders, badges, chips, segmented pills, and alerts at `>= 4.5:1` text contrast and `>= 3:1` UI contrast in both themes and on every nested surface. De-emphasize disabled controls honestly and explain nearby why a key action is unavailable.

## AI, Streaming, and Chat

### Honest execution and recovery

- Echo a submitted prompt immediately and show pending state within `400ms`. Separate waiting or reasoning, live tool execution, and final streaming. Name the active tool action in plain language.
- Keep a visible Stop control during a running turn. Handle network drops, timeouts, and rate limits with a clear explanation and one-click Retry. Never leave an eternal spinner or silent hang.
- When a tool mutates visible application state, update counters, badges, lists, and filters immediately without requiring a reload. Respect viewer and read-only roles by hiding or clearly gating writes. Return specific validation copy for deliberately blocked sensitive input and avoid a generic server failure.

### Reading calm and rendering

- Auto-follow streamed tokens only while the user is near the bottom. When they scroll up, pause immediately, show a compact Jump to latest control, and leave the viewport in place.
- Keep messages, avatars, action bars, and the composer geometrically stable while text streams. Do not resize surrounding columns mid-response.
- Render paragraphs, lists, emphasis, inline code, fenced blocks, and links consistently in the live thread and in history, feedback logs, and previews. Never leak raw markup.
- Constrain messages with `min-width: 0` and `overflow-wrap: anywhere` for long URLs, JSON, and hashes. Keep code blocks scrollable within their own box with a one-click Copy action.
- Keep sources, timestamps, and tool receipts readable and compact behind inline disclosure so verification is one action away without burying the answer.

### Composer, actions, and overlays

- Support `Enter` to send and `Shift+Enter` for a newline, or clearly label the editor's active shortcut. Block empty or whitespace-only sends, keep the send target at least `44px–48px` on touch, and restore unsent draft text if a request fails.
- Place copy, retry, and feedback controls beside assistant replies with clear, localized saved and pressed states (`aria-pressed="true"`). Keep inline correction forms keyboard accessible and dismissible with `Escape`. Preserve the user's current focus.
- On narrow headers, keep the assistant title, counters, help, and close control balanced and at least `44px–48px` per target. The title must never fracture mid-word.
- Coordinate native Top Layer surfaces. When a chat popover or dialog opens an inner modal, the inner layer must not be trapped behind the outer one. Hide or coordinate the outer layer as needed. A single `Escape` closes only the topmost layer, and closing restores focus to the prior trigger.

## Hidden, Nested, and Triggered Surfaces

Static first-paint review misses critical workflows. Treat every hidden or conditionally revealed surface as a first-class page.

### Discovery

Run both passes when repository access exists, since each one misses cases the other catches.

- **Source inventory.** Search for dialogs, drawers, sheets, popovers, menus, selects, comboboxes, command palettes, tooltips, hover cards, accordions, tabs, disclosures, and toasts, including portal calls. Include native `popover`, popover target handlers, `<dialog>`, `showModal`, `<details>` and `<summary>`, `inert`, and hidden attributes.
- **Non-ARIA and conditional scan.** Do not rely on ARIA alone. Also search `onClick`, `onContextMenu`, `onMouseEnter`, and `onKeyDown` handlers, open-state flags and setters (`isOpen`/`setOpen` and equivalents), and `toast(` calls. Catch conditional rendering that never mounts at first paint (`condition && <…>`, ternary branches), plus form and table state transitions (selected-row bars, dirty guards, wizard steps, pending and error branches).
- Search routes and conditions, including query or hash triggers, custom window events, keyboard shortcuts, storage dismissal keys, role or permission gates, and loading, empty, and error branches. Inspect responsive CSS for display switches that reveal mobile-only menus, overflow actions, sheets, desktop rails, or mega menus.
- **Live trigger harvest.** Visit at `1440px`, `390px`, and relevant tablet widths (`768px–1024px`) because triggers appear at different widths. Query `[aria-haspopup]`, `[aria-expanded]`, `[aria-controls]`, `[popovertarget]`, `[popover]`, `details > summary`, tabs, data-slot triggers, and icon-only controls such as overflow, settings, search, help, avatar, filters, chat launchers, and row actions. Do not stop at ARIA-marked triggers: also harvest every plain `button`, `[role]` element, clickable row, and icon control that carries no ARIA, since these open real surfaces too.
- Probe pointer hover, keyboard focus, right-click, global shortcuts, inline expanders, and destructive triggers. Treat a destructive trigger as a prompt to audit its confirmation UI. Exercise actual destructive submissions or record mutations only with synthetic, disposable data. Every time a panel opens, rerun the trigger sweep inside it. Open nested surfaces to at least depth two, including a modal inside a drawer or chat, a select or picker inside a modal, tabs inside a modal, a row menu inside a sheet, a tooltip inside a table, and a confirmation from a menu item.
- Check every category, including native popovers and floating panels, modals and alerts, side drawers and bottom sheets, anchored menus, select controls, and pickers, tooltips, hover cards, and mega menus, details, accordions, and show-more panels, inactive tab panels and later wizard stages, conditional inline forms and sub-flows, breakpoint-only controls, and transient feedback, validation, consent, and skeleton states.
- **Trigger Matrix.** Build this before detailed inspection, then exercise every applicable group:
  - **Direct:** click, hover, keyboard focus, right-click, global shortcuts.
  - **Sequence and state:** row selection (bulk action bar), dirty form then cancel or navigate (unsaved guard), multi-step or wizard progression, destructive confirmation.
  - **Data and overflow:** 0 items (empty), 1 item, dense list (50+ items, `+N` chip overflow), 120-character unbroken string (truncation tooltip).
  - **Network, async, and transient:** latency over `500ms` (skeleton), forced `4xx`/`5xx`/timeout/offline (error banner, retry, optimistic rollback), transient toasts (pause or hover the timer to check contrast and stacking).
  - **Viewport and scroll:** scroll down and up (sticky header, Jump to latest, edge masks), breakpoint switches `1440px` -> `1024px` -> `390px` -> `320px`.

### Inspection gate

For each opened panel, test desktop and mobile widths, both themes, and every active locale.

1. **Stacking and hit-testing.** Run `document.elementFromPoint` at the panel center and on primary controls. Confirm `panel.contains(hit)` is true and the returned element sits above every backdrop and sibling layer. Test a portaled modal, select, or menu opened from a native Top Layer popover or dialog. Coordinate or hide the outer layer because native Top Layer elements render above normal z-index.
2. **Clamping and overflow.** Keep the panel within all viewport edges, with zero document horizontal overflow and no clipping by overflow ancestors. Constrain height with internal scroll, containment, and reachable primary and close actions.
3. **Header resilience.** At narrow mobile widths, confirm titles wrap cleanly beside status pills, secondary actions, and close controls. Keep tap targets at least `44px–48px` with `8px` gaps.
4. **Nested subviews.** Exercise every tab, accordion, select, date picker, and inner menu. Confirm localized human labels for every enum value, correct counts and empty states, and no clipping against the panel's scroll box.
5. **Dismissal and focus.** Press `Escape` once and verify only the topmost surface closes. Confirm cyclic focus trapping, focus restoration to the opener, and safe backdrop behavior with dirty edits.
6. **Theme and typography.** Toggle light and dark while the panel is open. Check muted text, links, badges, borders, disabled controls, and destructive actions against `>= 4.5:1` text and `>= 3:1` UI contrast. Check Thai, CJK, and accent clearance in compact selects, tabs, and pills.
7. **Locales.** Switch to every supported language and reopen every panel, tab, menu, empty state, error alert, and accessible label. Untranslated strings hide disproportionately in secondary states.
8. **Validation, permission, and sync.** Submit empty forms, trigger server validation and rejection, inspect pending labels, and test viewer or read-only behavior. Confirm actionable `4xx` validation copy for client errors, reserve generic `5xx` copy for server failures, gate mutation triggers, and update badges or counters live after a mutation.
9. **Force transient states.** Do not wait for slow, failing, or fleeting states to occur on their own. Use network interception or throttling, mock `4xx`/`5xx` responses, forced timeouts or offline mode, or dev/test state toggles to surface skeletons past `500ms`, error banners with retry, optimistic rollback, and toasts; pause or hover a toast to check contrast and stacking. Record any state that cannot be forced as Blocked in the Trigger Coverage Summary.
10. **Close cleanup.** Verify no orphan backdrop, stuck body scroll lock, or stale error remains after close. Reopen and confirm intended persistence, including scoped dismissal storage.

### Audit evidence

No UI audit is complete after checking only first paint. Report the discovered triggers and panel types, including depth-two or deeper surfaces. State the viewports, themes, and locales exercised. Record concrete pass or fail findings and include hit-test or screenshot proof for each stacking or clipping issue. Explicitly list any panel that could not be opened because of role, plan, billing, or external authentication so the coverage gap is visible. Close every report with a **Trigger Coverage Summary** by Matrix group (Direct; Sequence and state; Data and overflow; Network, async, and transient; Viewport and scroll): mark each group Tested (Pass/Fail), N/A with a reason, or Blocked with a reason such as role or auth. Never conclude Pass while a group is untested without a stated reason, and do not claim coverage that was not exercised.

## Baseline Acceptance Probes

- Test zero data and empty searches, then confirm an honest empty state.
- Inject a 120-character unbroken string, extreme and negative numbers, and missing values. Confirm the UI never renders raw `NaN` or `null`.
- Tab through the view in logical order and exercise each interaction. Confirm the console and hydration log contain no errors.

## Project Integration and Completion

Derive values from the active project's spacing, radius, typography, motion, elevation, and z-index tokens. Reuse its buttons, dialogs, popovers, forms, and toasts, and follow its lint, architecture, test, and delegation rules. These craft rules define behavior and quality within the project's own system.

Finish when the view communicates status, hierarchy, and next action within five seconds. Also confirm that all visible and revealed surfaces hold at checked widths, themes, and locales, that keyboard, pointer, touch, forced-colors, and reduced-motion paths work, and that real, empty, loading, error, extreme-data, and overflow states retain layout and meaning. The audit account must name every checked or inaccessible surface by trigger group in the Trigger Coverage Summary.
