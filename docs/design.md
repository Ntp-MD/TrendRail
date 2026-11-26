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

## Card content rhythm

Cards use the shared 4px spacing scale. Desktop cards pad 16px and mobile cards pad 14px; the
header rule sits 12px above the first content block; content groups inside a card stay 12px
apart; a note attached to the block above it stays 8px away. Direct card children leave no
trailing bottom margin, so the panel's own padding controls the final edge. Tighten the header
only on a deliberately compact card and keep that exception local to its page.

## Action state and process feedback

User actions in `apps/web/` follow three feedback tiers based on reversibility and duration:

- **Tier 1 (fast or reversible actions):** Use [SubmitButton](../apps/web/components/submit-button.tsx)
  inside the form so the button disables with an inline spinner, paired with `ToastHost` or inline
  status copy. Client-side transitions and async actions without a form (such as
  [IntegrationSetup](../apps/web/components/live/integration-setup.tsx) toggle/test/save,
  [Workbench](../apps/web/components/live/workbench.tsx) save/CSV/handoff,
  [QueueRefresh](../apps/web/components/live/queue-refresh.tsx), and
  [ToastHost](../apps/web/components/live/toast-host.tsx) undo) use `Spinner` inline with the
  action control. Never block the screen with a modal dialog for fast reversible saves, filters,
  restores, or switches.
- **Tier 2 (destructive or high-impact actions):** Gate with
  [ConfirmForm](../apps/web/components/live/confirm-form.tsx) or
  [ConfirmButton](../apps/web/components/live/confirm-button.tsx) built on the shared native
  `<dialog>` primitive [ProcessDialog](../apps/web/components/live/process-dialog.tsx). The state
  machine runs `confirm -> working -> done | error`, checks real action outcomes via
  `executeProcessAction`, and never shows a completion card after a thrown error or redirect.
- **Tier 3 (slow, multi-step, or queued work):** Wrap multi-second blocking server actions
  (AI summary, SWOT, content drafts, content plan steps, item view-refresh queue, batch profile
  collect, item JSON import, device pairing, and account provisioning) in
  [ProcessForm](../apps/web/components/live/process-form.tsx) so `ProcessDialog` blocks duplicate
  submits and reports errors clearly. Client-driven multi-step flows use `ProcessDialog` directly
  (Analysis Workbench file import, and [IntegrationSetup](../apps/web/components/live/integration-setup.tsx)
  browser login with `allowHideWhileWorking` for long external waits). Manual searches continue using
  [SearchPendingOverlay](../apps/web/components/live/search-pending-overlay.tsx) into
  [JobIndicator](../apps/web/components/live/job-indicator.tsx).
- **Bottom-right stacking:** `.toast`, `.job-toast`, `.job-overlay`, and `.cookie-notice` reserve
  non-overlapping `bottom` offsets in [layout.css](../apps/web/public/assets/css/layout.css) on both
  desktop and mobile viewports.
