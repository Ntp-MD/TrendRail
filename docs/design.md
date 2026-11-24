# TrendRail design system

## Shared tokens

Use the [design tokens](../apps/web/public/assets/css/variables.css) for both the dashboard and the
legacy UI.

- Use `--brand` for the brand green and `--action` for primary button backgrounds.
- Use `--text`, `--panel`, and `--line` for text, surfaces, and borders. The active `data-theme`
  selects their light or dark values.
- Use `--font` for the shared font stack, which includes the self-hosted Inter and LINE Seed Sans TH.
- Use `--radius` for cards and `--radius-btn` for buttons.

## Stylesheet ownership

The [root layout](../apps/web/app/layout.tsx) loads the shared stylesheets once so they stay mounted
during client navigation. Put element defaults in `base.css`, reusable component styles in
`component.css`, layout rules in `layout.css`, and cookie notice styles in `cookie.css`.

The Python API serves the same files to the legacy UI at `/assets/css`. Keep legacy-specific
selectors in the [shared CSS directory](../apps/web/public/assets/css/).
