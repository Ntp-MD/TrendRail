# Interaction Craft (9 Universal UI/UX Principles)

Reference for [SKILL.md](../SKILL.md). Apply these nine interaction and motion principles so every click, tap, swipe, and keystroke feels immediate, spatially continuous, physically grounded, and accessible—while allowing each product's motion personality (snappy utility, silky editorial, tactile consumer) to shine.

## Ergonomic Guardrails

- Map durations and easing curves to semantic tokens in the active codebase rather than scattering unrelated timing numbers.
- Respect reduced motion globally: gate non-essential blurs, springs, shimmers, and auto-advancing motion behind `@media (prefers-reduced-motion: no-preference)` so users who prefer stillness get crisp, instant clarity (`prefers-reduced-motion: reduce`).
- Maintain full keyboard and assistive access alongside every gesture or hover interaction (visible `:focus-visible`, proper semantic roles, `Escape` exit, screen-reader announcements).

## The 9 Interaction & Ergonomics Principles

### 1. Pulse to confirm

Give discrete state confirmations—flipping a **Toggle switch**, copying text, saving a setting, completing a task, or starring an item—one intentional confirmation pulse (`220ms–320ms`) paired with readable feedback.

- Fire once per action (no endless idle pulsing loops on static **Badges** or icons) via subtle scale settle (`1 -> 1.03 -> 1`) or brief highlight ring.
- Always pair motion with accessible text, icon swap, or `aria-live` state changes (`Copied`, `Saved`, `On`).

### 2. Expand the same element

Preserve spatial continuity by expanding overlays or controls cleanly from their originating anchor instead of teleporting focus to detached locations.

- Morph **Popover** panels, **Mega menu** panels, **Accordion** sections, and expandable search fields directionally from their trigger element.
- Never confine anchored overlays inside `overflow: hidden` ancestors that slice them off; elevate to fixed/root stacking layers with viewport collision flipping and return keyboard focus to the trigger upon collapse.

### 3. Crossfade icons with blur

Turn binary icon state transitions—opening a **Hamburger menu** (Menu <-> Close), collapsing a **Drawer**, toggling copy/check, switching theme or sound—into smooth optical swaps instead of single-frame flickers.

- Layer both glyphs in one fixed-size icon slot transitioning over `140ms–200ms` using `opacity`, subtle scale (`0.82 <-> 1`), and light optical blur (`blur(3px) <-> blur(0)`).
- Keep decorative SVGs `aria-hidden="true"` and update the parent button's accessible label immediately.

### 4. Rubber band past the edge

Give edge-anchored overlays and touch surfaces restrained spring settling rather than stiff linear stops—without ever overriding native scroll physics.

- Use subtle spring curves on micro-settles (**Popover** reveal, **Drawer**/**Bottom sheet** snap settle, **Toggle switch** thumb release, tactile **Chips** press) with tiny overshoot or scale feedback.
- Apply native CSS `overscroll-behavior: contain` on scrollable drawers, modal bodies, **Bottom sheet** containers, and horizontal **Carousel** tracks so scroll inertia stays self-contained rather than unexpectedly scrolling the backdrop page.

### 5. Reveal with masks

Signal hidden overflow naturally using edge fade masks rather than abrupt razor edges or permanent heavy scrollbars.

- Apply position-aware `mask-image` fades at active overflowing edges of **Carousel** strips, filter **Chips** rails, vertical scrollable **Modal dialog** bodies, and wide scrolling tables.
- Hide leading/trailing fades automatically when scrolled flush to that edge (and avoid mutating SSR-owned attributes before hydration finishes), plus ensure keyboard focus scrolls targets comfortably inside visible clear zones via `scroll-margin`.

### 6. Stage the focus

Choreograph blocking overlays and multi-region panels cleanly so attention locks immediately onto what opened.

- Complete entrance transitions within `120ms–220ms` (`< 250ms` total): dim backdrop ground, enter **Modal dialog**, **Drawer**, or **Bottom sheet** with subtle displacement/scale, and guide focus intentionally into the surface.
- Trap `Tab`/`Shift+Tab` inside blocking overlays, support `Escape` dismissal (respecting nested subviews cleanly), and restore focus reliably to the originating trigger element on close.

### 7. Fitts's law

Minimize pointer and thumb travel and prevent mis-taps by placing object actions near what they control with generous target bounds.

- Keep row and card controls beside headings/items, align desktop toolbar actions to uniform height, and size touch/mobile targets comfortably (`48px` primary / `44px` minimum floor) with `>= 8px` separation between clickable neighbors.
- On compact touch screens, move high-frequency controls into thumb reach (e.g., **Bottom sheet** instead of top-corner tiny menus).

### 8. Hick's law

Reduce decision paralysis so users act immediately instead of hesitating over cluttered choices.

- Highlight one clear primary action per region; tuck secondary options into **Popover** tools menus, collapsible **Accordion** panels, or **Mega menu** columns; keep bounded peer switches clean inside a **Segmented control** (2–5 options) or **Stepper**.
- Keep active state visible (active filter count **Badges**, selected filter **Chips**, active **Breadcrumbs** location) so users never hold collapsed choices in working memory.

### 9. Doherty threshold (< 400ms)

Keep every user action feeling instantaneous under `400ms` so the interface never feels frozen waiting on network round-trips.

- Use optimistic UI updates with automatic error rollback + clear **Toast notification** or inline recovery for safe, reversible actions (**Toggle switch**, archiving/saving, sorting, step progress).
- For irreversible or sensitive server mutations, show immediate width-preserving pending states (`aria-busy`, spinner inside preserved button footprint) so layout never jumps while blocking duplicate submissions.
- Render geometry-matched **Skeleton screen** placeholders for navigation or data fetches exceeding `~300ms` (with concise non-jarring thresholds below `~150ms`), and resolve gracefully into intentional **Empty state** or error views.

## Applying Across Workflows

1. Choose the matching component from [Component Craft](./component-craft.md) before inventing custom interaction mechanics.
2. Pair each motion or micro-feedback choice cleanly with `prefers-reduced-motion` fallbacks and semantic accessibility attributes.
3. Verify live responsiveness, collision geometry, focus restoration, and zero layout jitter across desktop and touch viewports.
