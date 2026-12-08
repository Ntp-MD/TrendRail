# Component Craft: 20 Core UI Components

Reference for [SKILL.md](../SKILL.md). Every interface chooses from a small vocabulary of recurring interactive components. Choosing the right component eliminates entire classes of layout friction before styling even begins.

These rules define the ergonomic floor (usability, non-clipping geometry, accessible keyboard and screen-reader behavior, touch reach), not a visual skin. Style every component in the voice of your product's palette, typography, elevation, and motion character.

## Family 1: Layered Overlays & Surfaces (Interruption Escalation)

Escalate overlay weight only as commitment increases: start with lightweight anchored hints, move to edge sheets for contextual workflows, and reserve blocking modals for decisions that truly require halting the page.

### 1. Tooltip

- **Role:** Transient, non-interactive micro-hint that explains an icon-only control, shortcut, truncated value, or unfamiliar abbreviation.
- **When NOT to use:** Never place buttons, links, form fields, essential warnings, or core comprehension copy inside a tooltip—users cannot reliably tap hover-only hints on touch screens.
- **Craft & Ergonomics Rules:**
  - Trigger on both pointer hover and keyboard focus (`:focus-visible`) with a brief hover delay (`150ms–300ms` in, quick close on exit) and `Escape` dismissal.
  - Position with viewport collision detection so tips flip or shift cleanly instead of clipping against screen edges.
  - Keep copy concise (typically one short phrase) linked via `aria-describedby` or accessible label attributes.
- **Creative Latitude:** Vary tip arrow shapes, surface contrast (inverted ink or translucent frosted glass), or crisp typographic micro-layouts freely while keeping contrast accessible.

### 2. Popover

- **Role:** Lightweight anchored surface that houses interactive controls—menus, filters, pickers, quick actions, date selectors, or rich inspection previews.
- **When NOT to use:** Avoid popovers for multi-field long forms, deep multi-step flows, or critical blocking confirmations.
- **Craft & Ergonomics Rules:**
  - Escape clipping ancestors (`overflow: hidden` or scrolled table wrappers) using root/portal rendering or fixed viewport coordinates with dynamic collision flip/clamp (`>= 8px–12px` viewport margin).
  - Dismiss reliably on outside pointer press, `Escape` (returning focus to the trigger), inner navigation, or scrolling of outer containers, while scrolling smoothly inside if viewport height is tight.
  - Anchor directionally to the originating control with a sub-220ms settle (`opacity` + micro-translate from anchor) and clear boundary contrast or elevation.
- **Creative Latitude:** Customize corner geometry, menu row art direction, hairline borders vs soft ambient shadows, and compact header/footer slots to fit the product mood.

### 3. Bottom sheet

- **Role:** Touch-ergonomic overlay anchored to the bottom edge of compact viewports for contextual pickers, filters, previews, and action lists within comfortable thumb reach.
- **When NOT to use:** Do not force desktop mouse users into a full-width bottom bar when an anchored **Popover** or edge **Drawer** keeps eyes closer to the clicked object.
- **Craft & Ergonomics Rules:**
  - Respect device safe-area bottom insets and contain scroll strictly inside the sheet body (`overscroll-behavior: contain`) with sticky header/grabber and pinned action footer if needed.
  - Support natural snap heights (content-fit, half-height, or near-full) without hijacking native inner scroll gestures; pair drag-to-dismiss with an explicit visible close control for switch/keyboard access.
  - Dim the background cleanly, lock background scroll while modal-active, trap focus on modal sheets, and return focus to the trigger on close.
- **Creative Latitude:** Adapt backdrop blur, top corner curvature, grabber handle proportions, and fluid desktop fallback (sheet on phone -> popover/drawer on wider screens).

### 4. Drawer

- **Role:** Edge-anchored slide-over panel (left, right, top, or bottom) for app navigation, object inspectors, detail editors, shopping carts, or persistent side workspaces.
- **When NOT to use:** Avoid drawers for tiny two-option confirmations (**Modal dialog** or inline confirm is faster) or high-frequency single toggles.
- **Craft & Ergonomics Rules:**
  - Preserve spatial orientation on wide viewports when side-by-side reference helps (non-modal collapsible side panel), and overlay with a dimmed scrim + `Tab`/`Shift+Tab` focus trap on narrow screens.
  - Pin the panel header (with clear title and explicit close control) and footer actions while keeping the center pane independently scrollable with subtle scroll fades when needed.
  - Animate smoothly along the anchored edge within `160ms–240ms`, respect `prefers-reduced-motion`, close on `Escape` and scrim click, and return focus to the opener.
- **Creative Latitude:** Explore full-bleed edge colors, subtle glassmorphism, floating inset margins vs flush rails, or dual-panel subviews tailored to desktop and mobile ergonomics.

### 5. Modal dialog

- **Role:** High-commitment blocking overlay reserved for irreversible confirmations, focused creation flows, critical alerts, or account gates that demand uninterrupted attention.
- **When NOT to use:** Never use a modal dialog for routine notifications (**Toast notification**), casual explanations (**Popover**), or stacking a second modal over an active modal.
- **Craft & Ergonomics Rules:**
  - Expose true dialog semantics (`role="dialog"`, `aria-modal="true"`, `aria-labelledby`), trap `Tab`/`Shift+Tab` cyclically inside the dialog, focus the primary safe action or heading on open, and restore trigger focus on close.
  - Clamp maximum height to the viewport with uniform 4-side card padding, fixed header/footer, and internal body scroll (`overscroll-behavior: contain`) so submit and cancel buttons never fall off-screen.
  - Keep entrance cohesive (`< 250ms`: backdrop dim + focal surface settle) and prevent accidental data loss on backdrop click during dirty or destructive flows.
- **Creative Latitude:** Vary proportions (compact confirm vs editorial command palette), typographic drama, illustration slots, and action alignment while maintaining crystal-clear primary vs secondary weight.

## Family 2: Navigation & Progressive Disclosure

Reveal site structure and secondary detail cleanly so primary flows stay scannable without forcing users to memorize hidden paths or wade through dense walls of links.

### 6. Hamburger menu

- **Role:** Compact menu trigger that collapses secondary or full navigation cleanly on space-constrained screens without crowding the header bar.
- **When NOT to use:** Never hide primary destinations behind a hamburger trigger on desktop/tablet viewports when visible topbar or sidebar space already fits them comfortably.
- **Craft & Ergonomics Rules:**
  - Size the trigger for effortless reach (`48px` on mobile, aligned uniformly with sibling topbar icon buttons on desktop) with dynamic accessible state (`aria-expanded`, `aria-controls`, clear label).
  - Crossfade cleanly between Menu and Close icons using optical blur + subtle scale rather than a jarring one-frame swap.
  - Open into a focus-trapped **Drawer** or **Bottom sheet** with `>= 48px` tall navigation rows, `Escape` dismissal, and immediate focus return to the trigger.
- **Creative Latitude:** Style the glyph geometry (2-line minimalist bars, morphing strokes, or labeled "Menu" pill), drawer choreography, and sub-navigation panels to match brand voice.

### 7. Mega menu

- **Role:** Rich, multi-column navigation panel for deep catalog taxonomies, multi-product suites, or multi-category workspaces where single flat dropdowns turn into long scroll lists.
- **When NOT to use:** Never use a mega menu when a navigation tier has fewer than ~8 links or no meaningful category grouping.
- **Craft & Ergonomics Rules:**
  - Organize links into scannable semantic columns with clear group headings, concise descriptions (only where helpful), and uniform leading edges so the eye scans top-to-bottom quickly.
  - Support pointer hover safely (subtle hover-intent buffer / safe triangle tolerance so moving diagonally into a panel never closes it prematurely) AND full keyboard parity (`Enter`/Space/`ArrowDown` to open, `Tab`/Arrow keys inside, `Escape` to close and return focus).
  - Degrade gracefully on mobile/touch viewports into drill-down panels or nested **Accordion** sections rather than horizontal overflow or tiny hover columns.
- **Creative Latitude:** Integrate featured cards, category icons, live product counts, or editorial spotlight panels inside the open panel as long as link scanning stays effortless.

### 8. Breadcrumbs

- **Role:** Ordered location trail that reflects true structural hierarchy (section -> category -> record) so users know where they stand and can jump up any level cleanly.
- **When NOT to use:** Do not use breadcrumbs as a chronological browser back-history log, for flat single-level apps, or as a substitute for primary navigation.
- **Craft & Ergonomics Rules:**
  - Use semantic navigation (`<nav aria-label="...">` + ordered list), mark the active page with `aria-current="page"` as non-linked or distinct current text, and mark visual separators `aria-hidden="true"`.
  - Handle long page titles or deep paths without horizontal overflow: truncate long segments with ellipsis or collapse middle ancestors into an accessible `...` button/**Popover** while keeping root and parent visible.
  - Keep touch hit targets legible (`>= 44px` height via vertical padding on links when standalone on mobile) with clear hover/focus states.
- **Creative Latitude:** Customize separators (chevrons, slashes, dots), inline workspace/project switchers on breadcrumb segments, and subtle muted ink hierarchy.

### 9. Accordion

- **Role:** Vertically stacked progressive disclosure that expands secondary details, FAQs, settings subsections, or grouped panels in place while keeping surrounding context intact.
- **When NOT to use:** Do not hide critical step-by-step instructions or primary metrics behind collapsed accordions where comparing items side-by-side matters.
- **Craft & Ergonomics Rules:**
  - Make the entire header row a native interactive `<button>` (inside an appropriate heading level) or semantic `<summary>` with `>= 48px` mobile height, never just a tiny corner chevron.
  - Rotate or morph the disclosure cue smoothly (`140ms–200ms`) aligned to open/collapsed state while preserving leading alignment of headings and body copy.
  - Reveal content cleanly without pushing other controls into clipped overflow or unexpected scroll jumps; decide deliberately between multi-open (settings/filters) and single-open (exclusive FAQ) behavior.
- **Creative Latitude:** Express accordions as bordered cards, subtle ruled lists, or seamless editorial bands, and animate height/opacity gently when reduced motion is not active.

## Family 3: Input Controls & Choice Architecture

Match the input control directly to cardinality (binary vs bounded peer options vs multi-tag tokens vs continuous spectrum vs ordered stages) so every control communicates its rules on sight.

### 10. Toggle switch

- **Role:** Instantaneous binary system state switch (`on` / `off`) that takes effect immediately without requiring a separate Save step (e.g., enabling a connector, live alert, or preference).
- **When NOT to use:** Do not use a toggle switch inside batched forms where changes wait for a final Submit button—use a standard checkbox instead.
- **Craft & Ergonomics Rules:**
  - Expose `role="switch"` and `aria-checked="true"|"false"` with a clear label linking the control to its controlled setting, and never rely on track fill color alone (pair position, label text, or thumb icon).
  - Apply optimistic feedback in `< 400ms` with a subtle confirmation pulse or spring thumb glide; roll back cleanly and show an inline error or **Toast notification** if the network fails.
  - Guarantee crisp thumb-to-track and track-to-ground contrast in light and dark modes plus a generous touch hit box (`>= 44px–48px` height).
- **Creative Latitude:** Vary pill radii, thumb icons (check/dash or sun/moon), subtle tactile stretch while sliding, and active color accents while keeping on/off unambiguous.

### 11. Segmented control

- **Role:** Mutual-exclusion selector for **2–5 peer options** presented side by side at equal visual weight (e.g., Day / Week / Month, List / Grid, All / Active / Archived).
- **When NOT to use:** Do not crowd 6+ options or wildly unequal long labels into a single horizontal track—use a **Select**, **Popover** menu, or scrollable filter **Chips** instead.
- **Craft & Ergonomics Rules:**
  - Give every segment identical height (`>= 36px` desktop, `>= 48px` touch) on one baseline, with an unmistakable active state (elevated thumb/pill surface + high-contrast ink) that never depends on subtle hue alone.
  - Wire proper semantics (`role="radiogroup"` with arrow navigation, tabs for view switching, or pressed buttons `aria-pressed`) and allow clean wrapping or horizontal scroll fade if localized copy expands.
  - Keep label widths predictable or preserve smooth indicator transition across segments cleanly under reduced motion.
- **Creative Latitude:** Style as a recessed slate track with a sliding thumb, crisp pill tabs, or minimal underline switcher matching the app's visual density.

### 12. Chips

- **Role:** Compact, tactile tokens representing applied filters, quick date presets, multi-select choices, or removable tag inputs.
- **When NOT to use:** Do not build full page navigation or long primary call-to-action buttons out of dense chip rows, or dump dozens of chips onto a tiny table cell with zero cap.
- **Craft & Ergonomics Rules:**
  - Visually and functionally distinguish clickable filter/choice chips from static status **Badges**; interactive chips need explicit press/focus states, `>= 8px` parent gap, and generous mobile touch height (`44px–48px`).
  - When a chip includes a remove/clear action (`x`), separate toggle vs remove semantics cleanly and keep the remove button target easily tappable without hitting neighbors.
  - For overflowing strips, cap dense sets behind a `+N` **Popover**/**Drawer** or add horizontal edge scroll masks with `:focus-visible` scroll margin.
- **Creative Latitude:** Shape chips as crisp rounded rectangles or full pills, include source/category dots or avatars, and highlight selected chips with subtle fill + border tint.

### 13. Range slider

- **Role:** Direct manipulation control for tuning a bounded continuous or stepped value range (single thumb or dual min/max handles for price, zoom, opacity, dates, or thresholds).
- **When NOT to use:** Avoid a slider alone when users need exact typed precision across wide scales (e.g., entering an exact invoice amount)—pair it with numeric inputs or use a **Stepper**.
- **Craft & Ergonomics Rules:**
  - Display live numeric values, active unit, and clear min/max bounds with tabular digits so numbers never jitter while dragging.
  - Give each thumb a comfortable hit target (`>= 44px–48px` touch radius) and high contrast track fill showing active vs inactive range (never relying on color alone).
  - Support full keyboard control (Left/Right/Up/Down arrows, PageUp/PageDown larger steps, Home/End extremes) and keep dual thumbs cleanly labeled and collision-safe (preventing min/max crossover traps).
- **Creative Latitude:** Add tick marks, histogram distribution overlays behind the track, dynamic value bubbles on drag, or linked min/max input fields for power users.

### 14. Stepper

- **Role:** Appears in two ubiquitous UI forms—use the right grammar for each:
  - **Process stepper (Guided Flow):** Communicates ordered progress across **3–6 sequential steps** (onboarding, checkout, setup wizards) cleanly showing completed, active, and upcoming states.
  - **Numeric stepper (Quantity Control):** Increment/decrement counter (`-`, current value, `+`) for small discrete integer adjustments (quantities, seats, guest counts).
- **When NOT to use:** Never force a process stepper onto free-order tabs where order doesn't matter, or use a numeric stepper for huge leaps like `1` to `500` without direct numeric entry.
- **Craft & Ergonomics Rules:**
  - *Process stepper:* Mark the active step (`aria-current="step"`), visually differentiate done/active/upcoming via checkmarks + text + contrast (never color alone), allow safe review of completed steps, and compact long desktop step bars into `"Step X of Y"` with a progress bar on mobile.
  - *Numeric stepper:* Size `-` and `+` buttons to `>= 44px–48px` on touch with `>= 8px` clear separation or clean shared frame, use tabular numerals for the readout, disable boundary controls clearly at min/max with accessible labels (`Decrease quantity` / `Increase quantity`).
- **Creative Latitude:** Design process steppers vertically in sidebars, compactly in headers, or editorially across cards; style numeric steppers as crisp inline counters or pill controls.

## Family 4: Browsing & Collection Pacing

Help users explore rich media or large structured collections at their own pace without losing orientation, fighting scroll traps, or hiding essential data.

### 15. Carousel

- **Role:** Horizontal showcase for curated imagery, galleries, featured cards, or comparison slides where browsing one focal slice at a time preserves page rhythm.
- **When NOT to use:** Never hide critical primary navigation, warnings, or multi-column tabular comparisons inside an auto-advancing carousel where users miss Slide 2+.
- **Craft & Ergonomics Rules:**
  - Prefer native horizontal overflow with CSS `scroll-snap-type: x mandatory`, `overscroll-behavior-inline: contain`, and subtle peek of the next item or edge **scroll masks** so horizontal scrollability is unmistakable.
  - Provide visible accessible Previous/Next controls and slide position indicators (`Slide 2 of 5`) for non-touch pointers and screen readers, with uniform slide heights so surrounding content never jumps.
  - Never auto-advance without user pause/resume controls; pause automatically on hover and focus, and disable autoplay strictly under `prefers-reduced-motion: reduce`.
- **Creative Latitude:** Craft editorial magazine strips, full-bleed product galleries, synchronized thumbnail rails, or tactile card decks aligned cleanly to your layout grid.

### 16. Pagination

- **Role:** Deterministic, chunked navigation across large structured tables, search results, archives, or catalogs where users compare records, bookmark positions, or return reliably to page `N`.
- **When NOT to use:** Avoid complex numbered page links for tiny lists that fit in one screen, or strict "infinite scroll" when users need to jump back to specific search pages and reach a page footer.
- **Craft & Ergonomics Rules:**
  - Reflect current page and page size in URL state where appropriate, display total count or active item range (`Showing 26–50 of 184 items`), and use `aria-current="page"` on the active page control.
  - Truncate long page ranges predictably (`1 ... 4 [5] 6 ... 20`), clearly disable First/Prev or Next/Last at boundaries, and enforce `>= 44px–48px` mobile hit boxes with `>= 8px` gaps.
  - Scroll back smoothly to the list/table top (without disorienting instant jumps over headers) when changing pages, or show subtle non-blocking busy feedback while fetching the next slice.
- **Creative Latitude:** Pair numbered ranges on desktop with clean `Previous` / `Page X of Y` / `Next` controls on mobile, optional page-size selectors, or deliberate "Load more (N remaining)" pacing for feed-like archives.

## Family 5: Status, Feedback & System States

Every interactive system needs intentional, honest visual language across normal metadata, transient feedback, slow loads, and zero-data boundaries.

### 17. Badges

- **Role:** Compact, non-interactive status, category, or count indicator (`Active`, `Rising`, `Beta`, `12` unread) anchored beside labels, headers, avatars, or table rows.
- **When NOT to use:** Never make static badges look identical to clickable buttons or interactive filter **Chips**, or clutter every item with four competing saturated tags.
- **Craft & Ergonomics Rules:**
  - Keep badge labels non-interactive (`<span>`, not `<button>`), pair subtle tinted background with `>= 4.5:1` foreground contrast in both light and dark themes, and never rely on color alone for meaning.
  - Reserve saturated semantic hues strictly for status/priority (`success`, `warning`, `danger`, `info`); keep neutral labels restrained; cap unbounded counters cleanly (`99+`); avoid endless pulsing loops.
  - Prevent wrapping or compression of badges inside flex/grid titles (`white-space: nowrap`, `flex-shrink: 0`) so numbers/words never fracture vertically.
- **Creative Latitude:** Use subtle hairline pills, solid high-contrast micro-tags, dot-prefixed labels, or brand-tinted highlights that match your typographic scale.

### 18. Toast notification

- **Role:** Brief, non-blocking overlay banner confirming asynchronous outcomes (`Saved`, `Moved to trash`, `Link copied`) without interrupting user flow, ideally supporting quick **Undo** for reversible actions.
- **When NOT to use:** Never hide critical form validation errors, irreversible failure instructions users must read carefully, or multi-step recovery steps inside an auto-vanishing toast—render an inline alert/banner instead.
- **Craft & Ergonomics Rules:**
  - Announce safely via `role="status"` / `aria-live="polite"` (never stealing keyboard focus unexpectedly), keep copy to 1 crisp line + optional single action (`Undo` / `Retry`), and match action button targets cleanly.
  - Auto-dismiss normal confirmations after `3s–5s` while pausing timers on hover or focus; never auto-dismiss actionable errors unless the user closes them or the issue resolves.
  - Anchor cleanly above sticky action bars, floating launchers, and mobile bottom sheets/safe areas so toasts never obscure primary buttons.
- **Creative Latitude:** Stack multiple toasts cleanly, add crisp semantic icon accents or Undo countdown tracks, and position top-center, bottom-end, or edge-floating to suit desktop and mobile ergonomics.

### 19. Skeleton screen

- **Role:** Low-contrast structural placeholder mimicking actual card, text, avatar, and table row shapes during loads exceeding `~300ms` so the layout paints calmly without jarring jumps.
- **When NOT to use:** Do not flash a skeleton screen for sub-`150ms` cached/optimistic transitions (wait briefly or show immediate state), or draw fake charts/text shapes that contradict the real layout height.
- **Craft & Ergonomics Rules:**
  - Match the target component's exact container aspect ratio, padding (`16px` / `24px`), row heights, and column tracks so content swaps in with zero Cumulative Layout Shift (CLS).
  - Animate subtly via calm pulse or sweep strictly under `@media (prefers-reduced-motion: no-preference)`, falling back to a quiet static surface tint under reduced motion.
  - Mark decorative skeletons `aria-hidden="true"` alongside an accessible container status (`aria-busy="true"` or screen-reader loading status) until real data mounts.
- **Creative Latitude:** Tune shimmer direction, skeleton block radius tokens, and calm tinted contrast to feel organic inside light and dark themes.

### 20. Empty state

- **Role:** Intentional, helpful canvas shown when a collection has zero items yet, filters match no results, data fails to load, or the viewer lacks access.
- **When NOT to use:** Never leave a blank card, bare table headers with emptiness below, or raw developer text (`[]`, `No rows`, `undefined`) instead of guiding the user.
- **Craft & Ergonomics Rules:**
  - Give empty-state cards uniform 4-side padding, clear leading or centered alignment (consistent within its context), one plain explanation of *why* nothing appears, and **at most one clear next action** (`Add item`, `Clear filters`, `Connect source`, or `Retry`).
  - Distinguish first-use onboarding emptiness from "no filter matches" (always offer a one-click `Reset filters` action!) and error/permission states (explain recovery cleanly without blame).
  - Preserve intentional proportions on both full pages and compact dashboard cards so empty widgets never collapse to awkward slivers.
- **Creative Latitude:** Use tasteful bespoke line-art, product-authentic preview silhouettes, quiet typographic minimalism, or concise onboarding tips that turn zero-state moments into welcoming clarity.

## Component Selection Guide (Decision Shortcuts)

- **Overlay Escalation Ladder:** Non-interactive hint -> **Tooltip**; anchored filter/menu/quick form -> **Popover**; mobile thumb-zone sheet -> **Bottom sheet**; persistent navigation or spacious workspace inspector -> **Drawer**; blocking irreversible decision -> **Modal dialog**.
- **Choice Control Selector:** Immediate on/off setting -> **Toggle switch**; 2–5 mutually exclusive peer views -> **Segmented control**; multi-filter or removable tokens -> **Chips**; continuous bounded numeric range -> **Range slider**; guided multi-step workflow or small `+/-` counter -> **Stepper**.
- **Collection Navigation & Browsing:** Hierarchical location trail -> **Breadcrumbs**; deep multi-column global IA -> **Mega menu**; compact small-screen navigation trigger -> **Hamburger menu**; in-place vertical subsections -> **Accordion**; curated horizontal spotlight -> **Carousel**; deterministic record/table pages -> **Pagination**.
- **System Feedback Quartet:** Passive count/status pill -> **Badges**; transient non-blocking outcome + undo -> **Toast notification**; layout-locked async loading -> **Skeleton screen**; zero/filtered/no-access recovery -> **Empty state**.
