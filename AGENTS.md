# Principles Agent

## UI, HTML & CSS Architecture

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

## Engineering & Documentation Standards

- **Efficiency:** Make the smallest correct change. Reuse existing modules, tokens, and data first.
- **Normalization:** Keep one source of truth per fact. Generate shared runtime/schema constants from a single spec; never hand-maintain parallel lists.
- **Performance:** Reserve layout and media boxes for stable first paint, prefer server rendering over client work, and run browser checks in an isolated headless session.
- **Clean code:** Name by purpose, keep one responsibility per function, remove dead paths, and avoid speculative abstraction.
- **Verification:** Follow ecosystem conventions and the design system; pass automated tests and architecture checks before reporting done.
- **Markdown:** Write all `.md` files in English only. Never use tables—use prose and lists.
