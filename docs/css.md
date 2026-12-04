# CSS architecture

Stylesheets load in cascade order `reset, components, layout, scoped`, declared once across `variables.css` and `base.css`. Each stylesheet wraps its rules in the matching `@layer`.

- `variables.css` holds `@font-face` declarations for self-hosted Hanken Grotesk, JetBrains Mono, and Kanit plus `@layer reset` design tokens (`:root` Chronicle Light defaults and `:root[data-theme="dark"]` overrides).
- `base.css` holds the document reset, margin normalization, and base Chronicle typography inside `@layer reset`.
- `component.css` holds shared semantic classes and control primitives in `@layer components`.
- `layout.css` holds the application shell (`240px` flush sidebar, `56px` sticky frosted topbar, responsive `< 1024px` drawer) and structural layout classes in `@layer layout`.
- `scoped.css` holds route- and feature-scoped rules inside `@layer scoped` and never redefines a shared semantic class at top level.

All shared stylesheets (`variables.css`, `base.css`, `component.css`, `layout.css`, `scoped.css`) mount only in `apps/web/app/layout.tsx` alongside the server-rendered theme attribute so client-side navigation never unmounts styles or triggers layout or theme shifts.

Hard rules: no `!important`, no hardcoded numeric `z-index` (use `--z-layer-*` tokens), and no static layout or spacing inline styles. Parents own spacing with flex/grid and gap tokens (`--gap-*`, `--space-*`), padding stays symmetric, and `tests/node/html_css_architecture.test.cjs` enforces the `AGENTS.md` rules.
