# CSS architecture

Stylesheets load in cascade order `reset, components, layout, scoped`, declared once in `base.css`. Each stylesheet wraps its rules in the matching `@layer`.

- `variables.css` holds design tokens and font-face declarations only.
- `base.css` holds the document reset and base typography.
- `component.css` holds shared semantic classes and control primitives in `@layer components`.
- `layout.css` holds the application shell and structural layout classes in `@layer layout`.
- Any route- or feature-scoped stylesheet added later belongs inside `@layer scoped`.

Shared stylesheets (`variables.css`, `base.css`, `component.css`, `layout.css`) mount only in `apps/web/app/layout.tsx`.

Hard rules: no `!important`, no hardcoded numeric `z-index` (use `--z-layer-*` tokens), and no static layout or spacing inline styles. Parents own spacing with flex/grid and gap tokens (`--gap-*`, `--space-*`), padding stays symmetric, and `tests/node/html_css_architecture.test.cjs` enforces the `AGENTS.md` rules.
