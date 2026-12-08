# Hidden Panels & Triggered Surfaces Audit

Reference for [SKILL.md](../SKILL.md). Static first-paint audits miss a large share of every modern web app or platform because critical workflows live behind buttons, icons, tabs, hover states, breakpoint menus, or nested triggers. Treat every hidden or conditionally revealed surface as a first-class page: discover it systematically, open it across breakpoints and themes, test nested triggers inside it, and verify dismissal and cleanup.

## Why Hidden Panels Cause Missed Bugs

- First-paint screenshots and initial DOM reads never exercise collapsed drawers, modals, popovers, dropdown menus, inactive tabs, conditional inline forms, or mobile-only overflow sheets.
- Stacking and **Top Layer** bugs (such as a portaled modal dialog opening behind a native `popover` or `<dialog>` Top Layer on mobile) are invisible in CSS review and only surface when you open Panel B from inside Panel A and hit-test the rendered pixels.
- Untranslated strings, raw enum values (such as `"fact"` instead of a localized label), missing dark/light contrast overrides, broken `Escape` ordering, and read-only permission leaks hide disproportionately inside triggered panels.

## Phase 1: Exhaustive Discovery Protocol (Zero Blind Spots)

Run both a **Source Inventory** (whenever you have repository access) and a **Live Runtime Discovery** pass (on the running website or platform). Neither pass alone catches everything.

### A. Source Inventory (When Code Access Exists)

1. **Overlay & disclosure primitives:** Search for modal/dialog/drawer/sheet/popover/menu/select/combobox/command/tooltip/hover-card/accordion/tabs/collapsible/toast components and portal calls (`createPortal`, `DialogContent`, `SheetContent`, `PopoverContent`, `DropdownMenuContent`, `SelectContent`, `TabsContent`).
2. **Native HTML disclosure & Top Layer hooks:** Search for `popover=`, `popoverTarget`, `showPopover`, `hidePopover`, `<dialog`, `showModal`, `<details`, `<summary`, `inert`, and `[hidden]`.
3. **Hidden routes, URL gates & custom events:** Search for query/hash triggers (`?preview=`, `?modal=`, `?section=`, `?tab=`, `#hash` listeners), custom `window.addEventListener(...)` openers, keyboard shortcut listeners (`Cmd/Ctrl+K`, `?`, `/`), `localStorage`/`sessionStorage` dismissal keys, and role/state gates (`canWrite`, `isOwner`, `role`, error/empty/loading conditional branches).
4. **Breakpoint-only CSS triggers:** Search CSS for responsive visibility switches (`display: none` toggled inside `@media (max-width: ...)` or `@media (min-width: ...)`) that reveal mobile-only hamburger drawers, overflow `...` menus, bottom sheets, or desktop-only side panels and mega menus.

### B. Live Runtime Discovery (Browser / Platform Sweep)

1. **Multi-breakpoint trigger harvest:** Before hunting triggers, visit the route at **both** desktop (`1440px`) and mobile (`390px`) — plus tablet (`768px`–`1024px`) when layout shifts there — because many triggers (`☰`, overflow `...`, mobile filter sheets, desktop mega menus) only exist or become visible at specific widths.
2. **DOM attribute sweep:** Query every live disclosure hook on the page: `[aria-haspopup]`, `[aria-expanded]`, `[aria-controls]`, `[popovertarget]`, `[popover]`, `details > summary`, `[role="tab"]`, `[data-slot$="-trigger"]`, plus icon-only controls (`...`, `⋮`, `⚙`, `☰`, `🔍`, `?`, user avatars, filter funnels, floating chat launchers, and row-level action buttons).
3. **Gesture, hover & conditional-state probes:** Exercise pointer hover and keyboard `:focus-visible` (tooltips, hover cards, mega menus, hover-revealed row buttons), right-click (context menus), global shortcuts (`Cmd/Ctrl+K`, `?`), inline expanders (e.g., clicking thumbs-down to open a correction form or clicking Edit to reveal an inline editor), and destructive action triggers (Delete/Archive confirmation dialogs).
4. **Recursive nested scan (Depth >= 2):** Every time you open Panel A, immediately re-run the trigger sweep *inside* Panel A. Record and open every nested surface: modal inside chat drawer/popover, `<select>` or date picker inside modal, tabs inside modal, dropdown menu inside bottom sheet, tooltip inside table/drawer, confirmation dialog launched from a dropdown menu item.

## Phase 2: Complete Hidden-Surface Taxonomy (Check Every Category)

Confirm whether each category exists on the current route or platform and include every found instance in your pass:

- **Native popovers & floating panels:** Chat drawers, notification trays, quick switchers, floating inspectors using `popover="auto"` or `popover="manual"`.
- **Modal dialogs & alert confirmations:** Create/edit modals, destructive confirmations, account/preview gates, detail lightboxes.
- **Side drawers & bottom sheets:** Navigation drawers, mobile hamburger panels, nested sub-navigation panels, filter sheets, item inspectors.
- **Anchored menus & pickers:** Dropdown menus, kebab `...` row menus, context menus, select/combobox/autocomplete listboxes, date/time pickers.
- **Hover/focus & navigation overlays:** Tooltips, hover cards, mega menus.
- **In-place disclosures:** `<details>/<summary>` blocks, accordions, expandable scan receipts/logs, "Show more" panels.
- **Inactive tab panels & multi-step stages:** Non-default `role="tabpanel"` views, wizard/stepper steps 2..N, segmented-control subviews.
- **Conditional inline forms & sub-flows:** Inline feedback/correction inputs, quick-add forms, inline row editors, empty/error/permission-restricted states.
- **Breakpoint-specific controls:** Mobile overflow menus hidden on desktop, desktop sidebars/rails collapsed on mobile.
- **Transient feedback surfaces:** Toasts, undo banners, validation/rejection alerts, cookie/consent notices, skeleton loaders.

## Phase 3: 9-Point Inspection Gate for Every Opened Panel

For each discovered hidden panel, test at desktop (`1440px`) and mobile (`390px`), in both light and dark themes, and across active locales:

1. **Stacking, Top Layer & real hit-testing:** Never assume a panel is usable just because it exists in the DOM. Run a live hit test (`document.elementFromPoint(centerX, centerY)`) on the opened panel's center and primary controls to prove `panel.contains(hit)` is `true` and no sibling layer covers it. Pay special attention to opening a portaled modal/select/menu from inside a native `popover` or `<dialog>` Top Layer: native Top Layer elements render above normal DOM `z-index` portals, so hide/coordinate the outer popover while the inner dialog is open (and restore it on close) or promote layers cleanly.
2. **Viewport clamping & overflow safety:** Verify the opened panel stays completely within the viewport (`left >= 0`, `right <= innerWidth`, `top >= 0`, `bottom <= innerHeight`), creates zero page horizontal overflow (`scrollWidth <= innerWidth`), is never clipped by an ancestor with `overflow: hidden` or `overflow: auto`, and constrains tall content with internal scroll (`max-height`, `overflow-y: auto`, `overscroll-behavior: contain`) so primary submit and close controls remain reachable.
3. **Header & trigger resilience inside the panel:** Check the panel's own header bar on `390px` mobile. Confirm titles never crush into broken mid-word wraps when paired with status pills, secondary buttons, and close icons; allow clean wrapping or compact labels while preserving `>= 44px–48px` tap targets and `>= 8px` gaps.
4. **Nested sub-views, tabs & pickers:** Click every tab, accordion, `<select>`, and inner menu inside the panel. Confirm `<select>` triggers render localized human labels (never raw enum keys), tab counts and empty/populated lists render cleanly, and inner dropdowns do not clip against the panel's scroll box.
5. **Dismissal order & keyboard focus lifecycle:** Press `Escape` **once** and verify only the topmost panel closes (never closing an outer popover behind a stuck modal). Verify cyclic `Tab`/`Shift+Tab` trapping inside blocking modals, reliable focus restoration to the originating trigger on close, and safe backdrop click behavior when a form has unsaved edits.
6. **Theme contrast & multi-script typography inside the panel:** Toggle light and dark themes *while the panel is open*. Inspect muted text, links (especially classes shared with inverted cards), badges, input borders, disabled controls, and destructive actions for `>= 4.5:1` text contrast and `>= 3:1` UI contrast, plus clean Thai/CJK upper/lower diacritic clearance inside compact selects, tabs, and pills.
7. **Locale completeness in hidden states:** Switch to every supported language and re-open each panel, tab, select menu, empty state, error alert, and ARIA label to catch untranslated copy leaking inside secondary states.
8. **Validation, error, permission & live-sync states:** Exercise empty submissions, server validation/rejection errors (confirming `400` client errors produce specific, helpful messages rather than generic `500` failures), pending/saving button labels (`Saving…`), read-only/viewer role behavior (mutation triggers should be hidden or cleanly gated instead of failing with unexpected `403` alerts), and live trigger badge/counter updates after a mutation completes without needing a page reload.
9. **Close cleanup & state isolation:** Confirm closing a panel leaves no orphan backdrop, stuck body scroll-lock, or lingering error alert when reopened, and verify dismissible panels honor their intended persistence scope (e.g., dated `localStorage` dismissal keys).

## Phase 4: Audit Reporting & Coverage Proof

Never mark a UI audit complete after checking only visible first-paint regions. Include a concise **Hidden Panels Checked** list in every audit report noting:

- Each discovered trigger and panel type (including nested Depth >= 2 panels)
- Which viewports, themes, and locales were exercised
- Concrete pass/fail findings (with hit-test or screenshot proof for any stacking/clipping bug)
- Any hidden panel that could **not** be opened (e.g., restricted to a different role, billing plan, or external sign-in) stated explicitly as unchecked so no blind spot is silently hidden
