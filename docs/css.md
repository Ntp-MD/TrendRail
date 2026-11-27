# CSS architecture

Stylesheets load in cascade order `reset, components, layout, scoped`, declared once in `base.css`. Each stylesheet wraps its rules in the matching `@layer`.

- `variables.css` holds design tokens only.
- `base.css` holds the document reset and base typography.
- `component.css` holds shared semantic classes and control primitives (`.card`, `.btn`, `.pill`, `.stack`, `.cluster`, `.field-stack`).
- `layout.css` holds the application shell: sidebar, topbar, shared tables, queues, toasts, and onboarding.
- Scoped stylesheets hold route-specific rules and never redefine a shared class at top level.

Scoped files and the routes that own them:

- `layout-items.css`: item list, archive, ads, and trash tables.
- `layout-analysis.css`: Analysis workbench.
- `layout-overview.css`: overview brief, charts, KPIs, and Search Now.
- `layout-workspace.css`: Sources, Plan, Ideas, Terms, Ads, and Settings panels.
- `login.css`: login, device pairing, and invite sign-up.
- `legal.css`, `demo.css`, `summary.css`, `user-menu.css`: single-surface styles.

Shared stylesheets (`variables`, `base`, `component`, `layout`, `cookie`) mount only in `apps/web/app/layout.tsx`. The live shell mounts its route-group stylesheets in `app/live/(shell)/layout.tsx` so they parse before page content; standalone routes mount their own scoped stylesheet. `tests/node/css_loading.test.cjs` enforces both rules.

Hard rules: no `!important`, no numeric `z-index` (use `--z-layer-*`), no static layout or spacing inline styles. Parents own spacing with flex/grid and gap tokens (`--gap-*`, `--space-*`); children do not carry outer margins. `tests/node/html_css_architecture.test.cjs` enforces the cascade, class ownership, and line budget.
