# Principles Agent

## Product Workflows

- Keep every user workflow inside TrendRail, including brief delivery, evidence review, decisions, and task follow-up.

## UI, HTML & CSS Architecture

- **Primary UI skill:** Read [Polish UI Craft (PUC)](.agents/skills/polish-ui-craft/SKILL.md) first for UI design, implementation, polish, and audits. Include this path in every DSH spec for UI work. Use other UI skills only when the task specifically calls for their guidance.
- **Sign-in audit:** Click **Open access** (**เปิดให้ทุกคน**) to preview the sign-in layout. Use password-protected mode to check interactive states with test input and without submitting. Follow the guidance for focus and joined controls in [Polish UI Craft](.agents/skills/polish-ui-craft/SKILL.md).
- **Global stylesheets:** Mount shared stylesheets (tokens, base, components, layout) only in the root application layout. Never add them to individual pages or nested route layouts, as client-side navigation can unmount them and cause layout shifts.
- **Cascade layers:** Follow `@layer reset, components, layout, scoped;`:
  - Shared semantic classes belong in the `components` layer.
  - App shell and structural classes belong in the `layout` layer.
  - Subsystem-shared classes belong in their subsystem stylesheet.
  - Route- or single-component rules belong inside `@layer scoped` in a local stylesheet.
- **Forbidden CSS:** Never redefine a shared semantic class as a top-level selector inside a scoped stylesheet, use `!important`, hardcode numeric `z-index` values (use z-index tokens), or write static layout/spacing inline styles.
- **Parent-owned spacing:** Control child spacing from the parent via flex (`row` | `column`) or grid `gap` using spacing tokens. Never push siblings apart with outer child margins or rely on browser default margins. Reuse shared layout primitives before adding new ones.
- **Symmetric padding:** Apply uniform (`padding: <token>`) or axis-paired (`padding: <y> <x>`, `padding-block`, `padding-inline`) padding only. Never pad 1 or 3 sides (no single-side properties, 3-value shorthand, or asymmetric 4-value shorthand). Separate elements with parent `gap`.
- **Semantic HTML:** Preserve landmarks (`<header>`, `<main>`, `<nav>`, `<section>`, `<article>`, `<aside>`), an unbroken `h1` → `h2` → `h3` → `h4` heading hierarchy, and an explicit `type` attribute on every `<button>`.

## shadcn/ui

- New pages, features, and interactive UI use shadcn/ui primitives from `apps/web/components/ui`. Add a missing primitive with the shadcn CLI; do not hand-roll buttons, dialogs, menus, tabs, tables, inputs, badges, or toasts.
- Use the semantic tokens in `apps/web/app/globals.css`. Do not add one-off colors or new CSS control systems.
- Sidebar sub-navigation is a collapsible disclosure on desktop and a nested panel on mobile. Never use overflow scrolling to reach nested navigation or settings sections.

## Engineering & Documentation Standards

- **Efficiency:** Make the smallest correct change. Reuse existing modules, tokens, and data first.
- **Live metrics:** Use system records for user-facing numbers and statuses. Label estimates and sampled figures, keep demo data in explicitly marked previews, and distinguish unavailable values from confirmed zeroes.
- **Normalization:** Keep one source of truth per fact. Generate shared runtime/schema constants from a single spec; never hand-maintain parallel lists.
- **Performance:** Reserve layout and media boxes for stable first paint, prefer server rendering over client work, and run browser checks in an isolated headless session.
- **Clean code:** Name by purpose, keep one responsibility per function, remove dead paths, and avoid speculative abstraction.
- **Verification:** Follow ecosystem conventions and the design system; pass automated tests and architecture checks before reporting done.
- **Markdown:** Write all `.md` files in English only. Never use tables—use prose and lists.

## OpenBot coding delegation

- UX/UI work (layout, components, copy, CSS, motion/animation) is done directly without `dsh` once local Git hooks allow committing UI paths.
- Non-UI implementation code changes must come from the dsh worker: write a thin spec in `.dsh-worker/specs/`, call `dsh_start_task`, review the diff, then call `dsh_promote_task`, merge the promoted branch, and remove the job worktree.
- When Git hooks (`dsh-gate`) are enabled, a protected code commit needs a `Dsh-Job: <id>` trailer whose recorded content hash matches the staged diff, and a push needs commits created by `dsh_promote_task`. Never use `--no-verify` or fabricate a trailer.
- Setup and rules: [.dsh-worker/dsh-workflow.md](.dsh-worker/dsh-workflow.md); hook details: [docs/dsh-gate.md](docs/dsh-gate.md).
