# Forms, Data Tables, and Search Craft

Reference for [SKILL.md](../SKILL.md). Forms, data tables, and live search or command interfaces account for most real product interactions. These guardrails prevent frustrating input resets, mobile zoom glitches, broken table scrolling, and dead keyboard navigation while keeping visual styling free to match the product brand.

## 1. Forms and Validation Craft

### Labels, Placeholders, and Field Semantics

- **Persistent visible labels:** Always render an explicit `<label>` bound to its control via `htmlFor`/`id`. Never use `placeholder` text as the only label, because it disappears the moment the user begins typing.
- **Honest helper and error binding:** Attach helper hints and validation messages directly beneath the field with `aria-describedby`, and toggle `aria-invalid="true"` when a field fails validation.
- **Mobile keyboard ergonomics:** Set semantic `type`, `inputMode`, and `autoComplete` attributes (`email`, `tel`, `numeric`, `decimal`, `url`, `one-time-code`) so touch keyboards match the input cleanly.
- **Prevent iOS auto-zoom:** Keep text input, textarea, and select font sizes at `>= 16px` on mobile/touch viewports so iOS Safari never hijacks the viewport with unexpected zoom on focus.
- **Never block paste:** Allow pasting into every field, including verification codes, URLs, passwords, and formatted IDs, normalizing harmless whitespace on submit rather than rejecting valid input.

### Focus and Joined Controls

- **Joined-control focus audit:** Exercise keyboard and pointer focus on both parts of an input joined with an attached control, such as a password field with a show/hide button. Each part must expose a visible indicator, and input focus must render one continuous rounded perimeter without a seam gap, stray stroke, doubled outline, or toggle collision. Cover public auth forms across every reachable state with synthetic input, including forced-colors rendering.

### Validation Timing and Recovery

- **Reward early, punish late:** Never flash red validation errors on the very first keystroke before the user finishes entering a field. Validate on `blur` or `submit`, then clear the error immediately on `input`/`change` as soon as the value becomes valid.
- **Direct error guidance:** Write specific, actionable error copy naming what to fix ("Enter a valid email address" or "API keys cannot be saved here") rather than generic codes (`Invalid input`, `500 error`).
- **Focus first invalid control:** On failed submit, move keyboard focus cleanly to the first invalid field (or top form summary alert linked to the invalid fields) and scroll it comfortably into view.

### Submission, Unsaved Changes, and Destructive Actions

- **Prevent duplicate submits:** Disable repeated submission while an irreversible mutation is in flight, preserve button width to avoid layout shift, and update the visible label or spinner (`Saving...`, `aria-busy="true"`).
- **Protect unsaved edits:** When a user has dirty edits inside a modal, drawer, or settings form, guard accidental backdrop clicks or navigation exits with a clear confirmation instead of silently dropping work.
- **Match friction to reversibility:** Prefer immediate action plus a **Toast notification** with `Undo` for reversible changes (archiving, dismissing, soft delete). Reserve a blocking **Modal dialog** confirmation for irreversible destructive actions, naming the exact target and consequence on the action button (`Delete playbook`, not `OK`).

## 2. Data Tables Craft

### Column Hierarchy and Scanning

- **Decision-driven columns:** Place the identifying column and the primary decision field early in the row. Avoid filler columns added merely because a starter table component included them.
- **Tabular alignment:** Apply `tabular-nums` and consistent right alignment on numeric/currency columns, left alignment on text, and fixed-width formats on timestamps so columns scan cleanly vertically.
- **Clear sorting semantics:** Render sortable column headers as native `<button>` elements inside `<th>` with `aria-sort="ascending"|"descending"|"none"` and a visible directional indicator (icon plus contrast, never color alone).

### Multi-Row Selection, Bulk Actions, and States

- **Non-obscuring bulk bar:** When one or more rows are selected, surface a clear selection count (`3 selected`), a one-click `Clear selection` control, and bulk actions in a stable toolbar or floating action bar that never covers table headers, pagination, or sticky footers.
- **Row actions with real reach:** Never hide essential row actions solely behind pointer hover. Keep frequent row actions visibly reachable or grouped inside a clean `...` **Popover** menu containing only working actions.
- **Distinct empty states:** Separate first-run emptiness ("No items yet" plus primary create action) from filtered emptiness ("No rows match your filters" plus one-click `Reset filters`).

### Responsive Table Strategy (390px and Narrow Viewports)

- **Deliberate mobile adaptation:** Choose one intentional strategy per table rather than letting columns crush into unreadable vertical letter stacks:
  - **Masked horizontal scroll:** Keep dense comparative tables scrollable inside a bounded wrapper (`min-width: 0`, `overflow-x: auto`, sticky opaque first column where helpful, directional edge fade masks) with zero document-level horizontal overflow.
  - **Responsive card rows:** Transform record lists into cleanly spaced vertical cards below mobile breakpoints, preserving the primary title, key metric/status, and accessible row action controls (`>= 48px` touch targets).

## 3. Search, Combobox, and Command Palette Craft

### Filtering Physics and Async Feedback

- **Debounced live queries:** Debounce remote search queries (`200ms–350ms`) and cancel or ignore stale out-of-order responses so older results never overwrite newer keystrokes.
- **Visible search states:** Distinguish typing/loading (subtle inline spinner or layout-locked skeleton rows), zero matches (honest message naming the active query plus `Clear search`), and fetch failure (`Retry` action) instead of showing a blank dropdown.
- **Easy reset:** Provide an explicit, keyboard-reachable `Clear` button whenever the search field has text, returning focus to the input on click.

### Combobox and Command Palette (`Cmd/Ctrl+K`) Ergonomics

- **Full keyboard loop:** Support `ArrowDown` and `ArrowUp` to move through options (wrapping or clamping predictably), `Enter` to select, `Escape` to clear or close the listbox, and proper `role="combobox"`, `aria-expanded`, `aria-controls`, and `aria-activedescendant` (or roving focus) semantics.
- **Localized human labels:** Ensure selected values and option rows render localized display labels rather than raw database keys or enum values.
- **Shortcut honesty:** Surface keyboard shortcut hints (`Cmd+K` / `Ctrl+K`) adapted to the user's platform, keep global shortcuts inactive while typing inside unrelated text inputs or textareas, and return focus cleanly to the originating trigger on close.
