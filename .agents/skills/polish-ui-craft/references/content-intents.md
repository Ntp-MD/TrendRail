# Content Display & Edge-Case Intents (Problem -> Intent)

Reference for [SKILL.md](../SKILL.md). Apply these display intents across text, numbers, layouts, overlays, lists, charts, time, responsiveness, accessibility, and visual craft so interfaces hold up cleanly under extreme real-world inputs and every script.

## 1. Text Overflow & Multi-Script Legibility
- **Single-line overflow:** Truncate cleanly at container bounds with ellipsis while keeping structural integrity intact.
- **Flex or grid child refusing to shrink:** Allow flex/grid children wrapping tables, scrollers, or long strings to shrink (`min-width: 0` / `minmax(0, 1fr)`) below intrinsic content width so one wide field never blows out outer page width.
- **Adjacent icon or badge clipping:** Lock fixed icon and **Badges** dimensions (`flex-shrink: 0`) so long adjacent titles never crush them.
- **Multi-line narrative overflow:** Cap preview paragraphs gracefully with multi-line clamping and clear expansion options when full reading matters.
- **Identifier or tracking code truncation:** Keep leading and trailing identifier segments visible while collapsing middle characters cleanly when space is tight.
- **Unbroken string overflow:** Wrap continuous URLs, hashes, or 120-character tokens cleanly inside bounds without horizontal document spill.
- **Redundant truncation tooltips:** Trigger overflow **Tooltip** hints only when text is actually truncated rather than adding repetitive pop-ups on short strings.
- **Copy fidelity:** Ensure copy triggers always copy the complete underlying string rather than truncated display text.
- **Ambiguous glyphs:** Render codes and tabular IDs in clear fonts that separate look-alike characters cleanly (`0`/`O`, `1`/`l`/`I`).
- **Multi-script & Thai diacritic clearance:** Give buttons, labels, **Badges**, **Chips**, headings, and dense lines sufficient line-height (`>= 1.35–1.5`) and overflow safety so upper/lower vowel marks, tone marks, and tall ascenders never clip.
- **Comfortable reading measure and minimum sizing:** Constrain long-form prose, descriptions, and help copy to a readable line length (`55–75ch`) so text never stretches unreadably across wide `1440px–2560px` viewports. Keep body copy at `>= 14–16px`, keep mobile form inputs at `>= 16px` to prevent iOS auto-zoom on focus, and preserve unmistakable size/weight separation across `h1 -> h2 -> h3 -> body`.
- **Balanced heading wraps:** Prevent lonely orphan words and awkward single-word drops on prominent headings and subheads.

## 2. Numbers & Metrics
- **Aligned numerical columns:** Use tabular figures (`tabular-nums`) and consistent alignment so digits stack cleanly vertically.
- **Live-update jitter:** Reserve predictable minimum container width with tabular digits so ticking counters or streaming **Range slider** readouts never jitter surrounding labels.
- **Massive KPI figures:** Compact oversized integers gracefully while revealing exact figures via interactive **Tooltip** or inspection view on demand.
- **Near-zero values:** Distinguish tiny real activity (`< 0.1%` / `< 0.01`) cleanly so non-zero signal never masquerades as absolute zero.
- **Column precision:** Standardize decimal rounding across shared comparison columns.
- **Explicit signed deltas:** Prefix gains and drops clearly (`+` / `-`) paired with icons or text rather than relying on green/red alone.
- **Zero vs unavailable:** Distinguish genuine numeric `0` cleanly from missing data or unconfigured integrations (pairing empty indicators with context).
- **Unit clarity:** State shared currency or scale units cleanly once in headers/axes instead of repeating noisy suffixes per cell.

## 3. Layout Stability (Zero Shift)
- **Async data jumps:** Mount geometry-matched **Skeleton screen** blocks with locked card spacing and container minimums prior to load completion.
- **Media and chart jumps:** Reserve explicit aspect ratios and box dimensions before images or interactive visualizations arrive.
- **Scrollbar width jumps:** Maintain stable viewport gutter geometry so transitioning between short and tall states never nudges centered headers sideways.
- **Stale-while-revalidate continuity:** Keep existing filtered results visible with subtle loading indicators while refreshing queries instead of flashing blank states prematurely.
- **Busy button footprint:** Preserve button width while swapping label content cleanly into pending spinner overlays.
- **Font swap stability:** Pair web fonts with metric-compatible system fallbacks so text stays steady through font loading.

## 4. High-Density Content & Filtering
- **Crowded cell tags/chips:** Cap dense inline **Chips** inside rows and summarize remaining tags under a clean `+N` trigger or interactive **Popover**.
- **Crowded avatar stacks:** Show top participants clearly with a clean remainder counter pill.
- **Excess table columns:** Surface essential columns by default and tuck secondary columns cleanly or pivot responsively on narrow screens.
- **Deep row metadata:** Offload secondary attributes cleanly into expandable **Accordion** details, row **Drawer** inspectors, or clean mobile card rows rather than cramming wide rows.
- **Bounded dashboard card lists:** Cap card previews intentionally with one clear link (`View all`) into the full workspace view.
- **Clean filter toolbars:** Keep high-frequency search/presets visible via concise **Segmented control** or quick toggles, tuck secondary parameters behind a **Popover** or disclosure bar with active filter count **Badges**, and reflect active choices in removable **Chips**.

## 5. Scroll, Containment & Floating Surfaces
- **Signal horizontal overflow:** Mark scrollable horizontal **Carousel** rails, **Chips** strips, and wide tables cleanly with directional scroll masks and focus scroll margins.
- **Pinned table context:** Keep sticky headers opaque above scrolled data rows and pin key identifying columns on ultra-wide datasets when appropriate.
- **Collision-safe floating panels:** Render **Popover**, **Tooltip**, and row action menus above overflow-clipping containers using fixed/portal layering, collision flipping, and automatic clamp margins so bottom or edge rows never clip.
- **Viewport-safe dialogs & sheets:** Bound **Modal dialog**, **Drawer**, and **Bottom sheet** heights inside viewport/safe-area limits with sticky action headers/footers and inner body scroll.
- **Single-axis scroll containment:** Use `overscroll-behavior: contain` inside scrollable overlays and scrollers so nested scroll momentum never hijacks parent page scrolling.

## 6. Large Datasets & Real-Time Feeds
- **DOM weight:** Virtualize or chunk long lists smoothly instead of rendering thousands of heavy off-screen nodes.
- **Deterministic browsing:** Prefer URL-synced **Pagination** over fragile infinite scroll on reference lists/tables where users return to specific slices or need footer access.
- **Calm live updates:** Group rapid live updates safely or hold row order steady under active hover/focus rather than shifting rows away under a user's cursor.

## 7. Charts & Visualizations
- **Long-tail categories:** Highlight top series clearly and consolidate trailing noise cleanly.
- **Multi-series clarity:** Focus hovered/selected series while muting sibling lines, or arrange as aligned small multiples.
- **Readable axes:** Rotate or pivot dense category labels into horizontal bars rather than diagonal cramming, and thin dense time ticks intelligently.
- **Outliers & extremes:** Handle outlier spikes cleanly without crushing baseline trends into unreadable flatlines.
- **Small slice restraint:** Switch from crowded radial slices to horizontal bars once category counts grow beyond a few entries.
- **Direct labeling & empty frames:** Place labels adjacent to marks where clean, and show a deliberate **Empty state** frame instead of hollow floating axes when zero data exists.
- **Sparklines:** Strip axes from inline KPI sparklines so directional trend reads cleanly at a glance.

## 8. Time & Dates
- **Live relative freshness:** Keep relative elapsed labels up to date quietly without distracting flicker.
- **Explicit timezones:** Clarify timezone context on ambiguous timestamps or tooltips.
- **Concise ranges:** Deduplicate shared month/year tokens across adjacent date bounds cleanly.
- **Fixed-width timestamps:** Render table date columns in uniform tabular formats so rows align vertically.

## 9. Responsive & Fluid Adaptation
- **Intrinsic wrapping grids:** Let card collections flow smoothly via container minimums rather than rigid brittle breakpoints alone.
- **Component-level responsiveness:** Adapt internal card and panel layouts (**Segmented control**, toolbar clusters, **Stepper** bars, mega menus -> mobile **Drawer** / **Bottom sheet**) cleanly to available space down to `320px`.
- **Fluid typographic scaling:** Scale display headings thoughtfully across mobile and wide monitors while safeguarding comfortable reading body sizes (`14px–16px`).

## 10. Touch, Hover & Assistive Parity
- **Zero hover-only secrets:** Ensure every detail revealed via pointer hover (**Tooltip**, row preview, mega panel) works cleanly via focus and touch tap.
- **Persistent touch actions:** Keep critical row controls visibly reachable via buttons, **Popover** triggers, or bottom-sheet triggers on touch devices rather than hovering-only opacity reveals.
- **Clean assistive hiding:** Hide duplicate visual/icon layers cleanly (`aria-hidden="true"`) while keeping accessible labels, ARIA live regions (**Toast notification**, **Toggle switch**, **Stepper**, **Pagination**), and focus traps accurate.

## 11. Visual Finish & State Polish
- **Optical alignment:** Nudge asymmetric icons, badges, and leading text edges so visual weight feels centered rather than mathematically off-balance.
- **Subtle translucent hairlines & tonal separation:** Separate adjacent surfaces smoothly across light and dark modes without muddy mid-gray borders or heavy fake drop shadows.
- **Dark-mode visual comfort & nested contrast:** Avoid harsh pure white (`#FFFFFF`) text on pure black (`#000000`) glare; pair soft high-contrast foreground ink with deliberate elevated dark surface steps, and verify muted labels, links, and borders still pass `>= 4.5:1` text contrast and `>= 3:1` UI contrast on every nested card, dialog, and inverted surface.
- **Accessible badge & control contrast:** Pair tinted backgrounds with `>= 4.5:1` foreground contrast in both light and dark modes across **Badges**, **Chips**, **Segmented control** pills, and alerts.
- **Honest disabled states:** De-emphasize unavailable controls clearly and explain *why* cleanly nearby when disabling key actions (**Empty state**, permission locks, boundary buttons in **Stepper** or **Pagination**).
