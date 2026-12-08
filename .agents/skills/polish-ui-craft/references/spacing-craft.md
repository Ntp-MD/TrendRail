# UI Spacing Craft (5 Universal Rules)

Reference for [SKILL.md](../SKILL.md). Apply these five structural spacing rules whenever designing, building, or auditing cards, navigation, overlays, toolbars, forms, and content views across any UI framework or aesthetic direction.

## Architectural Adaptation

Integrate spacing cleanly with your project's own styling architecture and design tokens:

- Own separation from the parent container via flex or grid gap mapped to semantic spacing tokens rather than scattering ad-hoc outer margins between siblings.
- Prefer symmetric padding and modular token progressions so responsive pages adapt smoothly from ultra-wide desktop (`1440px`) and laptop (`1024px`) down to mobile (`390px` and `320px`) with zero unintentional horizontal overflow.
- Let density flex by product intent: ultra-compact power tools can tighten card insets to `16px`, while editorial and marketing canvases can expand section breathing room generously while staying grounded on the core progression.

## The 5 UI Spacing Rules

### 1. One scale: 8, 16, 24

Constrain layout spacing to an `8px` base rhythm (`8px`, `16px`, `24px`, scaling cleanly upward to `32px` / `48px` / `64px` hero section rhythms when editorial space warrants) instead of random intermediate numbers like `13px`, `19px`, or `22px`.

- Use `8px` for tight sibling controls, icon-to-label pairing, chip groups, and dense button clusters.
- Use `16px` for standard container padding, compact card interiors, and medium control separation.
- Use `24px` for distinct section separation, primary panel padding, and stacked module breaks.
- Reserve `4px` strictly for micro couplings (such as label-to-input or metric label-to-value pairings) where `8px` would visually detach the label from what it names.

### 2. Group by proximity: 8px inside a group, 24px between groups

Let spatial proximity communicate logical grouping so interfaces stay airy without relying on heavy border boxes or extra horizontal divider lines.

- Keep controls, links, or metadata items within the same functional cluster separated by `8px`.
- Separate distinct sections, unrelated controls, or stacked cards by `24px` (`16px` inside compact mobile layouts).
- Never pack adjacent interactive buttons, pagination controls, removable chips, or row actions tighter than `8px`.

### 3. One leading margin: aligned starting rails

Align headings, descriptions, metadata, form labels, and primary action bars along a shared leading edge (inline-start alignment) inside each container.

- Avoid mismatched horizontal offsets between card titles, body paragraphs, and button rows unless intentionally crafting a distinct split layout with clear vertical rails.
- Align list rows, **Accordion** items, **Mega menu** columns, and **Breadcrumbs** cleanly along consistent starting axes so the eye scans top-to-bottom without zigzag friction.

### 4. Equal 4-side padding on surfaces and overlays

Give cards, **Modal dialog** surfaces, **Drawer** headers/bodies, **Popover** panels, **Bottom sheet** frames, and alert banners symmetric four-side padding (`16px` on compact panels, `24px` on primary cards and dialogs; axis-paired inset on safe-area bottom sheets where needed) rather than awkward uneven vertical/horizontal card insets.

- Let internal vertical separation come from parent layout gap rather than overriding uneven top/bottom padding per child.
- Keep **Skeleton screen** and **Empty state** frames locked to identical card padding so states never jump on transition.

### 5. Room for thumbs: 48px touch targets with 8px+ separation

Give touch and narrow-screen interactive controls reliable vertical reach and generous spacing so fingers never accidentally trigger neighboring or destructive actions.

- Ensure touch/mobile (`< 1024px`) primary targets (**Hamburger menu**, **Drawer** rows, **Bottom sheet** actions, **Segmented control**, **Toggle switch**, **Range slider** thumb hit zones, **Stepper** counters, **Pagination**, disclosure headers, buttons, and inputs) reach `48px` interactive height (`44px x 44px` minimum where strictly constrained inline), while preserving crisp `36px–40px` desktop density when appropriate.
- Maintain at least `8px` gap between neighboring clickable elements (**Chips**, dialog footer buttons, toast actions, carousel controls, toolbar buttons) across all screen sizes.

## Audit Checklist

- Are internal control groups (`8px`), card interiors (`16px`), and section breaks (`24px+`) cleanly stratified without competing border clutter?
- Do headings, labels, body text, and actions align down crisp shared leading edges?
- Do cards, sheets, dialogs, and popovers use equal 4-side padding (adjusting cleanly for safe areas where required)?
- Are touch/mobile controls at least `48px` tall (`44px` floor) with `>= 8px` clear space between clickable neighbors?
- Does resizing from `1440px` down through `1024px`, `390px`, and `320px` preserve alignment with zero horizontal overflow?
