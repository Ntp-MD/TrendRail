# Integration Setup — Design

## Intent and why

The Integrations page (route `/live/sources`, formerly Sources) is today a read-only status report. The local worker writes `source_connections` rows through the service role; the web app only reads them. The owner wants every integration row to be genuinely configurable from the web: BYOK sources need a place to enter a key and test it, and Playwright sources need a way to grant browser permission using the owner's own browser. The web page must be the single place where the owner starts a setup and sees its result.

## Goals

- Give every row in `SOURCE_ROADMAP` a real setup control appropriate to its `setup` kind.
- Let the owner enter a BYOK credential on the web, test it, and save it, with the value masked in the UI.
- Let the owner start a Playwright session login from the web; the worker opens a browser on the owner's machine and reports the result back to the page.
- Give every setup-required source an expandable "How to set up" panel with steps and a link that opens the provider's site in a new tab, so the owner can obtain a key or grant access themselves.
- Keep every credential and session on the server or worker side; never expose a secret to the browser.
- Keep the existing status report and manual-only collection model; the only picker behaviour change is the explicit enable/disable flag decided by the owner.

## Non-goals

- No new scheduler or automatic collection. Collection stays manual-only.
- No hosted browser or browser vendor. No new dependencies or framework changes.
- No collector implementation for the planned sources in this project; this project builds the setup mechanism only.
- No secret value in logs, URLs, browser storage, `NEXT_PUBLIC_*`, or committed env files.

## Anti-goals

- A button that looks functional but cannot produce a real result.
- A write policy that lets browser clients write secrets directly.
- Showing an unmasked key back to any UI surface.

## Constraints

- Work on `main` in the single working tree; no worktrees or session moves.
- Append migrations; never edit an applied one.
- Ask the owner before changing schema, RLS, auth, API contracts, deployment, or public exposure. This document is the request for that approval.
- Service-role and AI keys stay server/worker-only.
- Fail closed on identity, workspace membership, and scope.
- Mockup never calls Supabase; live stays retired except `/api/health`.
- Node 22, pinned dependencies; no new dependency without approval.
- Copy is authored in Thai with an English mapping; Markdown files stay in English and contain no tables.

## Approaches considered

1. **Web plus local bridge (chosen).** The web page is the only UI the owner touches. A setup request is written to the database; the existing local worker picks it up on its normal tick, opens a headed browser for session sources and reports the result back. BYOK tests run inside the web server action using Node's built-in crypto, so no key ever travels to the worker. No new service or dependency. Cost: the worker must be running, and a browser window opens on the owner's machine during login.
2. **Browser on cloud.** A hosted browser or Chromium on the server performs the login and streams it to the web page. Everything happens in the browser tab, but it needs a new vendor, a new dependency, ongoing cost and owner approval, and the session moves off the owner's machine into the cloud.
3. **BYOK only, now.** Build key entry and testing on the web and keep the existing local login script for session sources. Smallest change, but it does not meet the owner's requirement that setup happen from the web.

The owner chose approach 1.

## Decisions made in the conversation

- Every registry row gets a setup control, including planned and manual rows. The owner accepted that a planned row with no collector cannot produce a real provider test yet.
- BYOK keys are stored encrypted in the database, workspace scoped, service-role only, shown masked in the web UI, and never returned to the browser.
- Test connection calls the real provider API where the endpoint is known. Planned sources without a known collector or API get format validation plus an explicit "awaiting collector" message rather than a fake success.

## How it works

**Setup kinds and controls**

- `none`: no credential; the row gets an enable/disable control backed by a per-workspace flag that `pickerSources()` honours.
- `session`: a "Open browser to sign in" button and a "Test session" button. The worker uses the existing headed Playwright login flow with a persistent context under `sessions/<platform>/` and reports only boolean status and timestamps.
- `byok`: a secret input, "Test connection", and "Save". The value is sent to a server action over HTTPS, encrypted at rest, and never echoed back. The UI shows only a hint such as the last four characters.

**How-to panel**

- Each setup-required row has a "How to set up" disclosure that expands underneath that row. It contains short Thai-authored steps and a link to the provider's site or API-key page, opened in a new tab with `target="_blank"` and `rel="noopener noreferrer"`.
- The panel is part of the Integrations page; no new route is added. `none`-setup and informational rows have no panel.

**Request bridge**

- A new append-only table records setup requests: workspace, source, action (`open_browser` or `test_connection`), status (`pending`, `running`, `done`, `failed`), and a short result message.
- Server actions write requests with the service role after checking workspace membership. The web page polls its own request status while one is pending; this is UI refresh, not a collection scheduler.
- The worker reads pending browser-login requests on its existing poll tick. Session login spawns `backend/playwright_login.py` as a separate process and detects completion from the session directory. BYOK tests do not enter this queue: the server action decrypts the transient key, calls the provider API, and returns the result directly; a separate Save action persists the key after the owner confirms. No new Python dependency is needed.
- The existing `source_connections` table remains the status projection the page and the Search Now picker read. The worker updates it when a setup succeeds.

**Credential storage**

- A new workspace-scoped table holds an encrypted key blob and a display hint. It has RLS enabled with no authenticated write policy and no authenticated select of the ciphertext; the web reads only a sanitized projection through a server action.
- Encryption uses AES-256-GCM with a server-side secret provisioned in the environment. The owner must provision this value before the feature can be used. Key material never reaches the browser.

**Per-source classification proposed from the registry**

- Session via local browser: `tiktok`, `fbads`.
- BYOK with a real API test where an endpoint exists: `S01`, `S01b`, `S03`, `S05`, `S07`, `S08`, `S09`, `S10`, `S11`, `S12`.
- No credential, enable/disable only: `youtube`, `gnews`, `ttads`, `gdelt`, `S06`.
- Informational only, no control: `S04` (removed 2026-11-12).

## Settled during builder check

- **Session login completion (technical call).** The existing `playwright_login.py` blocks on terminal input, so the worker cannot call it inline. The worker will spawn it as a separate headed process and treat completion as a fresh session directory under `sessions/<platform>/` plus a valid browser context check. The request row is updated when that condition is observed or when a timeout elapses. No interactive stdin is added to the worker's tick loop.
- **Request identity (from project rules).** AGENTS.md requires failing closed on identity. The request table carries a unique request id and the caller's user id. The server action stamps both from the authenticated session; the client polls by request id, and reads are scoped to the caller's workspace and user.

- **Test timing (owner decision).** Test connection operates on the key currently typed in the form, before save. The key is sent once through a server action, used immediately in-process, never echoed back, and persisted only if the owner presses Save. A test never creates a credential row or a worker request. Execution stays in Node because Python has no pinned crypto dependency; this also keeps the key off the worker.
- **Enable/disable (owner decision).** For `none`-setup sources the control persists an enabled flag per workspace. `pickerSources()` respects that flag, so disabling a source removes it from the Search Now picker. Existing rows default to enabled, which preserves current behaviour until the owner changes a toggle.

## What is left to the builder

- Determine the exact field labels, placeholder, help steps, provider URL, and real test endpoint for each setup-required source, source by source, during implementation. Where no endpoint exists, use format validation and the explicit "awaiting collector" message.
- Write the append-only migrations, server actions, worker request handler, encrypted storage helper, UI components, and tests.
- Provision and document the server-side encryption secret; call out the owner action.
- Keep the mockup fixture-based: it shows the controls and simulated results but never calls Supabase.
- Update i18n with Thai source strings and English mappings for every new label and message.
