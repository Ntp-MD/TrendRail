# Anti-Slop Guardrails (Visual, Layout, and Data Honesty)

Pair these guardrails with the 6-stage craft pipeline whenever designing, building, or reviewing an interface. They prevent recognizable AI-generated defaults without forcing a sterile or cookie-cutter look. Every rule serves clarity, brand authenticity, and honest product behavior.

## 1. Visual Restraint and Dose Caps

- **No default AI palettes or ambient glows:** Never reach for generic blue-to-purple gradients, neon dark-mode schemes, blurred hero orbs, or stock dot/blueprint background grids as defaults. Derive every surface, border, and accent from the active product's semantic tokens and design direction.
- **Keep glass and glow at strict dose caps:** Limit `backdrop-filter` glassmorphism and glow accents to at most 1 or 2 focal elements per view. Leave surrounding chrome, cards, and navigation solid and matte so foreground hierarchy stays legible.
- **Earn every shadow and radius:** Keep most elements flat or subtly bordered and reserve noticeable shadows for genuine elevation layers (floating popovers, modals, sticky bars). Use the design system's deliberate radius scale instead of making every card, input, button, and badge a pill, keep nested corners concentric, and progressively enhance prominent rounded surfaces (`>= 12px` radius) with `corner-shape: squircle` where smooth G² corner continuity fits the brand.
- **One deliberate accent:** Anchor the page in neutral surfaces plus the brand's core palette, and spend the primary accent only on key actions, active states, and focal indicators. Spreading accent color across every icon, border, and badge erases hierarchy.
- **Avoid the sterile void:** Restraint is not permission to ship flat grey wireframes with no character. Express product personality through clear typographic scale, thoughtful density, purposeful imagery, and crisp interactive states rather than decorative effects.

## 2. Honest App and Dashboard Composition

- **Design around the user's decision, not a starter shell:** Never default to a generic sidebar plus four equal KPI cards plus a filler chart plus a generic table. Identify the primary job of the screen first and size every region to match its real importance.
- **Vary structure by content weight:** Do not flatten unequal items into identical icon-plus-paragraph cards or force a bento-grid mosaic when a clean list, split workspace, or single primary surface communicates faster.
- **Craft the navigation shell as first-class UI:** Group navigation destinations logically, signal the active route using shape or weight alongside color so it survives collapsed icon rails and mobile drawers, provide a real collapse control with `aria-expanded`, and ensure every navigation item and action button has real behavior (or is omitted until built).
- **Every chart answers a named question:** Put the question or insight the chart answers directly in its title. If one sentence or a single real figure communicates the answer better than a chart, skip the chart.
- **Decision-driven tables:** Pick table columns around the exact field the user scans to decide their next action, placed early in the row. Remove overflow menus that hold no working actions.

## 3. Ornament, Badges, and Motion Discipline

- **No decorative emoji in UI chrome:** Keep literal emoji out of headings, buttons, navigation items, and section bullets unless they are part of user-authored data. Use purposeful icons with consistent stroke weight or let crisp copy carry the meaning alone.
- **Cut redundant ornament:** Do not stack a pill eyebrow badge directly above an H1 that repeats what the headline already says. Avoid decorative "AI Powered" capsule pills, meaningless left-edge colored card stripes (use an edge marker only for real state such as active, warning, or error), and `->` arrows pasted onto every button.
- **Honest status indicators only:** A colored dot marks a live or real system state (live feed, recording, active sync, warning). Drop decorative glowing or pulsing dots next to static titles or labels.
- **No endless idle motion:** Never loop floating, bouncing, or pulsing animations with no user trigger. Motion guides transitions, confirms actions, and stages focus cleanly, then settles to rest.

## 4. Data, Copy, and First-Paint Honesty

- **Zero fabricated metrics or filler feeds:** Never invent stat card totals, fake percentage deltas (such as "+12% this week" with no backing time series), or rotating fake activity feeds ("Sarah Chen updated..."). Display live data, an honest empty state that names the cause and the next action, or explicitly labeled placeholder values during early prototyping.
- **Honest form and table placeholders:** Leave empty table cells empty or use clean structural dashes, and write instructional input placeholders (`Your name`, `email@example.com`) rather than fake personal records (`John Doe`, `johndoe@example.com`).
- **Plain, grounded UI copy:** Write labels, headings, and helper text in clear human language tied to real product behavior. Strip hype adjectives, generic marketing slogans, and unverified claims.
- **Stable first paint:** Give every image, video, and embed explicit dimensions or `aspect-ratio` to prevent layout shift, load the primary above-the-fold hero image directly in HTML with `fetchpriority="high"` (never lazy), and defer non-critical third-party scripts.

## 5. Anti-Slop Pre-Ship Self-Check

- Are surfaces, colors, shadows, and radii driven by the product's semantic tokens rather than default gradients, heavy glassmorphism, or blanket glow?
- Is the primary accent reserved for focal actions and active states instead of repeated on every icon, border, and badge?
- Does the screen layout reflect the user's real workflow and decision hierarchy rather than a generic 4-KPI-card template or filler bento grid?
- Are navigation links, row menus, and interactive buttons 100% functional with no dead controls or placeholder routes?
- Are headings, buttons, and labels free of decorative emoji, redundant eyebrow pills above H1, meaningless colored stripes, and fake pulsing status dots?
- Is every displayed metric, trend delta, chart, and feed item backed by real data or an honest empty/loading/error state?
- Is all motion purposeful and finite (zero endless decorative loops), and are all media containers sized to prevent layout shifts?
