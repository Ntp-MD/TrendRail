# Customer device headless worker implementation plan

Status: Implemented through the fixture, local-runtime, and packaging-artifact level on
2026-11-20. External verification (real-provider sessions, a clean Windows install from the
generated installer, SQL execution on disposable PostgreSQL, and the authorized production
pilot) is still open, so this file stays until those items close. Durable operating
instructions now live in [architecture](../../architecture.md), [deployment](../../deploy.md)
and [database](../../db.md).

Build a Windows application, TrendRail Agent, that receives an authorized search job and runs a separate headless browser on the customer's computer. The application returns collected records through the TrendRail API. Customers install and pair it once; ordinary searches run without a visible browser window. The customer's computer supplies the processing power and network connection.

This is an implementation handoff. Complete the phases below in order when assigned to implement it. Keep this unfinished plan until implementation and verification are complete, then move durable operating instructions into the existing documentation and delete this plan as required by [AGENTS.md](../../../AGENTS.md).

## First release decisions

- Target Windows desktop first. Use Python and Playwright to reuse the existing collectors. Package the application and a matching Chromium build so customers do not need Python, Node, a terminal, or a browser extension.
- Run under the signed-in Windows user. Provide local controls for pairing, connecting a source, pause, resume, stopping the current job, and exit. Starting at Windows sign-in is an explicit installation preference. Do not run interactive login from a Windows system service.
- Use a dedicated browser profile for each pairing and source account. Never attach to, copy, or change the customer's normal Chrome or Edge profile. A bundled browser is the default; installed-browser support is a later optimization.
- Pair one installation with one user and one workspace at a time. A user may have several registered devices, but each search selects one device explicitly. Other workspace members cannot use that person's device in this release.
- Support keyword searches through the existing browser collectors: `tiktok`, `fbads`, and `ttads`, subject to their existing enabled-source settings and demonstrated capabilities. Build the first complete slice with TikTok; finish the other two before advertising them as supported.
- For the first release, device mode accepts one keyword and one browser source per job. Keep profile searches, mixed server/device searches, `collect`, and `refresh_views` on their existing paths. The picker must explain this limitation and the server must enforce it. Do not silently omit selected sources or change execution location.
- Keep YouTube and GNews on their existing server execution path. The customer chooses between the existing server mode and a named paired device for browser searches.
- Poll for manually requested jobs. Do not add scheduled searches, a Redis service, an extension, or an inbound HTTP/CDP listener on the customer's machine.
- Automatic fallback to the owner's computer or cloud is outside this release. A device job remains assigned to that device until cancelled or explicitly replaced. An unavailable device must never cause another account's browser session to be used.
- Ship behind a server feature flag, proposed name `DEVICE_AGENT_ENABLED`, initially disabled. Require workspace support; do not add device execution to legacy owner-only mode.

These are bounded implementation defaults, not claims that the application already exists. Mobile platforms, macOS, automatic updates, multiple source accounts per pairing, and unattended CAPTCHA handling are separate work.

## Verified starting points

- [Search action](../../../apps/web/app/live/actions.ts): `enqueueFetch` validates `collect.run`, creates a job, and starts eligible keyword searches through Next `after()`.
- [Inline runner](../../../apps/web/lib/collect/run-fetch.ts): YouTube and GNews run on the server; browser sources return to the queue. The new device path must branch before this existing dispatch logic.
- [Jobs data](../../../apps/web/lib/data/jobs.ts): job creation uses the configured `SUPABASE_USER_ID` plus the active `workspace_id`. The legacy user column is not evidence of who requested a job. Device jobs need a verified requesting-user field.
- [Node worker](../../../apps/worker/src/index.ts): directly uses the service-role key, claims non-`collect` jobs, and performs an expired-lease sweep. Both claim and recovery queries need an explicit execution-target filter before device jobs can be enabled.
- [Python worker](../../../backend/collectors/worker.py): directly accesses storage for `collect` jobs, heartbeats, and source setup. Its job patches currently do not have the Node worker's lease-owner predicate. Do not reuse this worker as a customer agent.
- [Browser collectors](../../../backend/services/sources.py): scraping code uses `runtime`, imports `db`, and can select a remote Browserless path from environment variables. Extract reusable collection logic instead of shipping these server dependencies unchanged.
- [Database adapter](../../../backend/db.py): loads repository `.env.local` files at import time. The new customer runtime must not import this module, directly or indirectly.
- [Login helper](../../../backend/playwright_login.py): implements headed login and both local and remote session handling. Reuse relevant behavior through a clean local browser interface; its completion sentinel alone does not prove an authenticated session remains valid.
- [Source registry](../../../apps/web/lib/data/sources.ts), [source connection reads](../../../apps/web/lib/data/source-connections.ts), and [integration settings](../../../apps/web/lib/integrations/settings.ts): distinguish source types and settings. Existing connection state is workspace-wide, not device-specific.
- [Proxy](../../../apps/web/proxy.ts): protects API paths through browser-cookie authentication. Machine authentication requires a deliberately scoped integration; a device token cannot simply reuse these cookie-dependent helpers.
- [Workspace scope](../../../apps/web/lib/workspaces/scoped.ts) and [opaque tokens](../../../apps/web/lib/workspaces/tokens.ts): reuse permission and token primitives without making machine requests depend on browser cookies.
- [Item merge](../../../apps/web/lib/collect/merge.ts) and [deduplication](../../../apps/web/lib/collect/dedup.ts): preserve item mapping, canonical URLs, and archive/trash behavior. Their current sequence of separate storage calls is not an atomic device completion transaction.
- [Job feedback](../../../apps/web/lib/job-feedback.ts), [queue UI](../../../apps/web/components/live/queue-jobs.tsx), and [settings actions](../../../apps/web/app/live/%28shell%29/settings/actions.ts): inspect the actual cancellation and discard paths. Some architecture prose predates current cancellation behavior.

Code remains authoritative. Re-read changed areas before editing and preserve unrelated working-tree changes. Work in the repository root on `main` only, without branches or worktrees.

## Architecture and ownership

The web application authenticates the customer and creates a scoped job. The agent makes outbound HTTPS requests to a versioned API, claims only its assigned work, launches an isolated local browser, and submits a bounded result. The server validates that result and persists it under the job's workspace.

The agent never connects to Supabase directly. Service-role keys, integration secrets, and Browserless credentials remain on trusted servers. Login cookies remain in the local profile. The API sends typed collection instructions, not scripts, shell commands, arbitrary URLs, or browser debugging endpoints.

Use the existing `jobs` table as the queue. Introduce an explicit execution target with `server` as the backward-compatible default and `device` for customer work. Existing owner workers must exclude device jobs from claims, lease recovery, status changes, and setup handling. Device jobs must also be excluded from `runInlineFetch`.

Authentication proves which registered device submitted a result; it does not prove that records from a customer-controlled computer are truthful. Treat all submitted fields as untrusted, constrain their scope, and retain job/device provenance for support.

## Pairing and authorization contract

Use a device-code-style exchange through the existing signed-in website. Do not ask customers to paste their Supabase credentials into the application.

1. The agent requests a pairing session from the configured TrendRail origin. The response contains a short human code, a separate high-entropy polling secret, an expiry, and the fixed verification page URL.
2. The customer opens that page, signs in normally, enters the code, and sees the device label, workspace, and permissions before confirming. The server derives the user and workspace from the verified session and requires active membership plus `collect.run`.
3. The agent polls with its secret in a request body. Approval atomically binds the session to that user/workspace/device. Pairing expires after ten minutes and can be consumed only once.
4. On exchange, issue an opaque device credential valid for up to thirty days. Store its hash on the server and protect the plaintext locally with Windows DPAPI for the current OS user. Use it only to obtain an opaque access token valid for ten minutes. Reuse the existing opaque-token primitives.
5. Store only access-token hashes and expiry records. Bound the number of live tokens per device and support an overlapping exchange so a lost response does not invalidate a still-valid token. Re-pair when the long-lived credential expires or is revoked.
6. Re-check device revocation, credential/session expiry, active membership, workspace existence, `collect.run`, and enabled-source settings on claim, renewal, and completion. Source connection management additionally respects `sources.manage`.

The browser approval endpoint uses the normal session and CSRF protections. The small set of machine endpoints uses its own verifier. Pairing initiation and token exchange are narrowly defined unauthenticated entry points with persistent rate limits; do not implement rate limits only in serverless process memory. Codes, polling secrets, bearer tokens, and cookies must not appear in URLs, logs, analytics, or API error bodies. Token-bearing responses use `Cache-Control: no-store`.

Revoking a device invalidates all its credentials and tokens. Removing membership or the required permission denies the next operation, including result submission. The account holder can revoke their own device; workspace owners can revoke devices bound to their workspace. Neither action grants access to the local profile or remote control of the PC.

Require the same verified user to own the device and request its jobs. The server determines `requested_by`, workspace ownership, and write scope; body fields cannot override them. Keep legacy `jobs.user_id` semantics compatible and add `requested_by` rather than overloading that column.

## Persistence changes

Use new append-only migrations. Proposed names below may follow repository naming conventions, but preserve the contracts.

- `agent_pairings`: human-code hash, polling-secret hash, device label, created/expiry/approval/consumption timestamps, and approved user/workspace/device identifiers. Approval and consumption are conditional transactions.
- `agent_devices`: UUID, registered user, workspace, label, protocol/app version, credential hash and expiry, creation/revocation/last-seen timestamps, pause state, and validated capability metadata. One installation has one active pairing. Device availability is separate from job status.
- `agent_access_tokens`: device reference, token hash, creation and expiry. Revocation checks the parent device as well as the token. Remove expired pairing/token records in bounded housekeeping during API activity; a search scheduler is unnecessary.
- `agent_source_connections`: device reference and source identifier, readiness state, verified timestamp, and sanitized reason code. Do not overwrite existing workspace-wide `source_connections` with a customer's private session status. Device scope resolves through the device row.
- `jobs`: add `execution_target`, nullable device reference, `requested_by`, a fresh `attempt_id` for each claim, a machine-readable error/wait reason, and completion receipt fields for the accepted attempt, request digest, and result counts.
- Enforce that device jobs have a workspace, requester, assigned device, supported kind, and consistent user/workspace/device relationships. Add an index for queued device jobs and a partial unique index preventing more than one running job per device. Recovery must account for expired running rows before claiming another job.
- Preserve the existing `queued`, `running`, `done`, `error`, and `cancelled` job statuses. Represent waiting for an offline device or login with a reason field, not an unimplemented new status enum.
- Keep these tables inaccessible to direct anon/authenticated writes. Access goes through verified server endpoints. Restrict any privileged SQL functions to server use, revoke default public execution, and fix their search path.

Keep shared protocol enums and numeric limits in one versioned specification with generated TypeScript/Python bindings and SQL values when necessary. Reuse the existing source registry; do not create a second full source catalogue. A device's reported capabilities can narrow the server allowlist, never expand it.

## Machine API and job execution contract

Use a proposed namespace of `/api/agent/v1`. Keep user-facing pairing approval, device management, and job creation on session-authenticated paths. The machine API needs operations for pairing start/exchange, access-token exchange, heartbeat, source readiness, claim, renewal/progress, and completion.

Every machine route returns bounded JSON and explicit errors instead of an HTML login redirect. Put its authentication handling after variant checks. In mockup and retired live, reject machine operations before creating a Supabase client. Require the feature flag in prod. Exempt only the exact machine routes from cookie auth, not all `/api` paths or future routes under an unchecked prefix.

Define these response behaviors and cover them with fixtures:

- `204`: no eligible work on claim.
- `401`: invalid or expired credential/token; the agent may perform one valid token exchange, otherwise stop claiming and request re-pairing.
- `403`: revoked device or lost authorization; stop active collection and deny upload.
- `409`: attempt/lease conflict or a reused completion identifier with different content; discard that stale attempt and do not retry its write.
- `413`: oversized request; fail the attempt with a local diagnostic rather than submitting fragments indefinitely.
- `422`: invalid protocol, source, or item shape; do not execute or persist it.
- `429`: back off according to `Retry-After` and keep the bounded lease behavior.
- Temporary network/server failures: exponential backoff with jitter, without running beyond the last confirmed lease.

The initial claim envelope contains only `protocol_version`, job/attempt identifiers, lease timing, a supported source identifier, keyword, public/session mode, freshness window, maximum records, and runtime limit. The agent already knows its approved user/workspace; verify any echoed scope. Source destinations are built from installed collector code. Reject unknown job kinds and version mismatches. Respect existing source enablement and customer permissions again at claim time.

Initial configurable limits are one browser job per device, 100 records, a 1 MiB completion body, a five-minute collection deadline, a 120-second lease, renewal every 15 seconds, and offline display after 60 seconds without a heartbeat. Start idle polling at five seconds, back off toward thirty seconds, and back off failures toward sixty seconds with jitter. Keep these values in the shared specification, not duplicated literals.

Claim and expired-lease recovery run atomically in the database, scoped to this device and its authorized requester. Increment attempts only when work is claimed. Generate a new `attempt_id` each time, even when the same physical device reclaims the job. Use the existing maximum of three automatic attempts for transient failures. An expired third attempt becomes a terminal error instead of cycling forever.

Renewals, progress, cancellation acknowledgement, and completion must match device, job, current attempt, running status, and an unexpired lease. Never authorize by job ID alone. The agent uses monotonic elapsed time and the server-provided lease lifetime, with a safety margin, so local clock skew cannot extend its permission to work.

Heartbeats and renewal run independently of blocking browser work. A supervised collection subprocess owns the browser. If it crashes, exceeds its deadline, loses its lease, or is stopped, terminate only that attempt's process tree and release its profile lock. On Windows, use process ownership controls that also clean up browser children when the supervisor exits unexpectedly.

## Result validation and atomic completion

Keep the first release to one bounded result submission per attempt. The agent retains the identical completion identifier and payload until the server acknowledges it. A network timeout after commit must not force a new scrape or duplicate writes.

Reuse the existing collected-item shape and pure normalization helpers. Validate source-specific HTTPS URLs, string lengths, numeric bounds, dates, record count, and total body size before persistence. Reject tenant/owner overrides and executable markup; render collected text through existing escaped text paths. Do not accept cookies, browser state, filesystem paths, screenshots, raw HTML, or credentials as result fields. Set local assets to null in this release; server-side fetching of arbitrary submitted asset URLs is out of scope.

Derive workspace, owner, keyword, source, and job provenance from the stored job, not the submitted records. The server computes a digest of the normalized completion payload. Device-declared counts are informational; persisted counts come from the actual inserts.

Implement one completion transaction that locks and revalidates the device/job/attempt, checks cancellation and authorization, inserts accepted items with the existing workspace conflict key and conflict-ignore behavior, records the completion receipt, and marks the job terminal. Reuse canonicalization and deduplication behavior without routing the commit through several unfenced PostgREST calls. Any precomputed candidates must still pass the final transactional constraints. Never resurrect archived/trashed items or overwrite user edits.

A retry with the same authorized device, accepted attempt, and digest returns the stored receipt without writing again. Changed content for the same receipt is a conflict. A superseded or revoked attempt cannot write items, source status, progress, or completion even if it started before revocation. If cancellation wins the transaction race, the result is not committed. If completion wins first, later cancellation reports the existing terminal outcome.

Zero results without an error is a valid completed search. A provider error with zero usable records must not appear successful. Partial results follow the existing warning behavior and report server-derived counts. Update required source health and dashboard data for this workspace; invalidate relevant views without attributing the run to the owner machine.

## Browser and local application behavior

Extract a collection-only Python interface from the existing browser collectors. It accepts browser/profile configuration, a cancellation signal, progress callbacks, and bounded search input, and returns records plus structured outcomes. It must have no storage writes or imports of `db`, `runtime`, the legacy API, or environment-loading modules. Keep legacy wrappers around the shared extraction code so the owner worker continues to function.

The customer browser factory is always local. Do not inherit `BROWSERLESS_TOKEN`, remote CDP configuration, server API keys, or the owner's `sessions/` directory. Retain sandboxing and normal browser defaults unless a documented, necessary compatibility issue requires otherwise; do not blindly carry legacy launch flags into the customer build.

Store application data beneath `%LOCALAPPDATA%/TrendRailAgent/`. Scope profiles by pairing identity and source so changing workspace/account cannot reuse an old login accidentally. Protect the credential with DPAPI and restrict local data access to the OS user. Profile directories and local logs are private runtime data, never repository assets or build inputs.

Use persistent contexts only for sources/modes that need a session. Public mode may use an ephemeral context. Hold an exclusive lock for each persistent profile; login and scraping cannot open it simultaneously. A normal scrape never opens a visible window. The customer explicitly chooses Connect or Reconnect in the local controls to open a headed browser in that dedicated profile.

Validate login using source-specific observable state before reporting readiness. A directory or sentinel file merely existing is not sufficient. Detect expired sessions, login walls, provider challenges, and unsupported page changes as structured outcomes. Mark the source as needing attention and pause the queued job until an explicit customer resume after reconnection. Do not auto-launch a visible login window from a remote queue request or keep retrying a challenge.

Pause stops new claims while allowing the current job to finish; Stop current job cancels that attempt; Exit stops the active process tree and leaves recoverable queue state. Closing the dashboard tab does not stop an independently running agent. Sleep, shutdown, and network loss prevent further work and trigger the lease rules. The application does not change Windows power settings automatically.

Keep logs bounded and local by default, redacting secrets and source responses. Report protocol/app version, device availability, current job ID, normalized stage, and reason codes for diagnosis. Do not upload profile contents as diagnostics.

## Web experience

Add device management to the existing settings surface: pairing verification, device label, current workspace, last seen, pause/online/revoked state, supported sources, source readiness, and revoke action. The regular search form gains an execution choice and a named-device selector. In device mode, expose only the supported single-source keyword flow.

Do not infer which PC the user is sitting at from their browser session. Show the registered device name and explain that the selected computer must stay awake. Allow an explicitly selected offline device to receive a queued job with a clear waiting state; never report it as running or switch it silently to server mode.

Queue health and progress must use the assigned device's heartbeat. A fresh Node or Python owner heartbeat cannot make a customer device appear online. Use device-specific source readiness in this mode; preserve existing server-mode connection semantics.

Extend existing cancel/discard handling only as required to preserve scope and invalidate the active device attempt. Show a useful next action for offline, paused, login required, incompatible agent version, interrupted, cancelled, failed, and completed states. Reuse the existing design system, job overlay, and Thai/English language switch. Keep shared stylesheet links solely in the root layout.

Update mockup previews through the existing fixture workflow without fetching or copying production data. Include online, offline, unpaired, needs-login, and expired-attempt examples. Mockup actions remain local previews and never pair a real device or create a real job.

## Ordered implementation phases

1. **Establish the contract and offline harness.** Re-read the linked code and tests, confirm the first-release defaults, and define protocol fixtures and the shared limits. Add a fake machine API/storage adapter and local HTML/JSON provider fixtures. Make startup reject server credential inheritance. Exit criterion: fixtures express valid pairing, one browser search, completion, and authorization failures without network/database access.

2. **Add device identity and route authentication.** Implement append-only migrations, pairing, hashed credentials, token exchange, revocation, and narrowly scoped proxy handling. Use explicit machine principals instead of cookie-based workspace helpers. Add fixtures for replayed/expired pairings, guessed codes and rate limits, foreign workspaces, permission removal, revoked tokens, and mockup/live denial. Exit criterion: only an active paired device can authenticate for its workspace, and browser auth remains unchanged.

3. **Add queue targeting and fenced operations.** Extend job creation with verified requester/device fields; update every existing runner's claim/recovery paths; implement atomic claim, renewal, cancellation, retry, and completion. Extract reusable item normalization as needed. Exit criterion: competing claims have one winner, owner workers cannot touch device jobs, and expired/revoked attempts cannot persist results. Finish these protections before enabling any device UI.

4. **Extract collectors and build the local runner.** Introduce a proposed `backend/device_agent/` package and a storage-free shared browser collection module. Preserve legacy wrappers. Implement the outbound client, supervisor, isolated profiles, login checks, resource limits, and shutdown cleanup. Run TikTok against local fixtures first, then FB Ads and TikTok Ads. Exit criterion: local headless jobs complete and cancellation/crash/session-expiry tests pass without importing server configuration or launching a visible browser.

5. **Connect the product flow.** Add pairing/settings, device selection, readiness, queue feedback, and cancellation to the existing UI. Enforce the one-source keyword scope server-side. Wire bilingual copy and mockup previews. Exit criterion: an offline fixture demonstration covers install/pair guidance through completion, including offline and login-required states, with no cross-workspace visibility.

6. **Package the Windows application.** Add a minimal local control window and a reproducible packaged build using PyInstaller and the pinned Playwright browser. Use an explicit packaging dependency file and verify current packaging guidance before selecting versions. Produce a per-user installer with shortcuts, optional sign-in startup, uninstall, and clear local-profile retention/removal choices. Keep build output ignored. Exit criterion: a clean Windows user environment without Python/Node can install, pair against the fake API, run hidden collection, pause/stop, restart, and uninstall. No `.env`, production tokens, owner sessions, or unrelated repository files appear in the artifact.

7. **Verify integration and prepare rollout.** Run the applicable checks below, inspect migrations and authorization independently, and document setup/recovery in existing architecture/deploy/database docs. Keep the flag disabled until server migrations, worker filters, and compatible application versions are ready. Real-provider sessions and production writes require the appropriate customer/owner authorization. Exit criterion: deliver test evidence, a local installer, migration and rollout instructions, known provider limitations, and a rollback procedure. Do not treat packaging or a fixture pass as a successful real-provider pilot.

Phases are dependency ordered. A TikTok-only prototype is an intermediate milestone, not completion of the advertised three-source release. If a provider cannot be supported reliably, report that specific limitation and explicitly narrow the release rather than presenting an empty result as success.

## Verification and acceptance

Keep automated tests on fixtures and local adapters, never Supabase. Preserve the forced local adapter in [test_core.py](../../../tests/python/test_core.py). Use injected clocks for expiry/race tests instead of real sleeps. SQL fixtures should exercise transaction semantics on disposable local PostgreSQL where available; mocked calls alone do not establish atomicity. Document any environment limitation and keep concurrency validation outstanding until exercised.

Add meaningful tests for these behaviors:

- Two users, two workspaces, and two devices cannot claim, inspect, cancel, renew, or complete one another's jobs. Losing membership or a permission between enqueue, claim, and completion fails closed.
- Pairing codes expire, approvals cannot cross scope, polling secrets are required, consumption is single-use, tokens expire, and revocation invalidates all token sessions. No secret appears in logs or projections.
- Owner Node/Python and inline runners never claim, recover, or overwrite device jobs. A fresh owner heartbeat does not hide an offline customer device.
- Concurrent claims produce one running attempt per device. Expiry and reclaim reject the old attempt, including a late item submission. A crash on the third attempt reaches a terminal failure.
- Duplicate completion after a lost HTTP response returns the same receipt and inserts records once. A changed digest is rejected. Cancellation racing completion has one consistent outcome, including item writes.
- Payload and response limits are enforced. Wrong-source URLs, oversized strings, invalid numbers, unknown versions, tenant overrides, and forbidden sensitive fields are rejected. Archive/trash state and user edits survive repeated collection.
- Agent imports do not load `.env.local` or server storage modules. Tests with dummy `SUPABASE_SERVICE_ROLE_KEY` and `BROWSERLESS_TOKEN` demonstrate no database or remote-browser use. Block unexpected outbound network access in the harness.
- Headless fixtures launch no visible windows; login profiles are isolated and locked; session expiry becomes an actionable state; cancellation, lease loss, exit, and parent crash leave no owned browser processes running.
- Closing the dashboard does not stop the agent. Offline, sleep/restart, pause/resume, uninstall, and re-pair behavior match the documented queue semantics.
- TH/EN switching works throughout the added web and local control copy. Mockup stays entirely offline; retired live exposes no agent functionality; prod routes require the intended authentication.

Run checks according to the files changed and report the exact command and outcome:

- `npm run preflight`
- `python -m unittest discover -s tests/python`
- `python -m py_compile backend/server.py backend/db.py backend/playwright_login.py`, plus the new Python modules
- `npx tsc --noEmit -p apps/web/tsconfig.json`
- `npm run typecheck`
- `node --test tests/node/*.test.cjs`
- `npm run build` when shared types or build configuration change
- `npm run audit:mockup` for the new preview feature
- `python -m unittest discover -s e2e -v` for affected end-to-end behavior; retain its bundled Chromium and fresh contexts
- `npx @biomejs/biome check <touched-web-or-worker-files>` and `npx @biomejs/biome format <touched-web-or-worker-files>`
- `python -m ruff check <touched-python-files>` and `python -m ruff format --check <touched-python-files>`
- Resolve every changed relative documentation link and inspect installer contents for accidental credentials/runtime data.

Use fresh headless Obscura processes for web screenshots and DOM checks, as required by AGENTS.md. Its project-local skill and executable were not resolved in the planning session; locate the installation and load the skill before those checks. This is a browser-validation prerequisite, not a reason to stop fixture-first implementation. Never attach to the owner's browser or silently substitute their profile. Test interactive login/install behavior only in an isolated test environment or through an explicitly arranged customer pilot.

Do not run `dev:prod` as a disposable test backend: it reads the configured production database. Use a fake API and fixture-backed integration harness for device tests. Keep the established mockup/prod two-process development arrangement intact.

## Rollout and recovery

Apply migrations and deploy compatible server and owner-worker code before enabling customer job creation. Old worker binaries with broad recovery queries must be stopped or updated first. Record the minimum agent protocol/app version and reject incompatible claims with an upgrade instruction.

Enable a small authorized pilot after fixture and Windows packaging checks. Verify source behavior with the customer's dedicated profile and confirm which existing sources work in public/session modes. Headless support does not guarantee that a provider will permit or return a usable search. Record actual outcomes rather than bypassing challenges or transferring another person's cookies.

Rollback disables new pairings and device jobs, denies new claims/renewals, invalidates running device attempts, and marks remaining device work with an explicit cancellation/reason through a scoped server operation. Preserve completed items and receipts. Keep read-only status and device revocation available. Leave additive migrations in place; never edit applied history or reassign customer work automatically to the owner queue.

For a public installer, report signing/distribution requirements and obtain the owner's actual signing materials through the established release process. Do not claim an unsigned test artifact is a signed customer release. Automatic download/update infrastructure is not needed for the first local pilot.

## Completion handoff

Report changed files, exact verification commands and results, installer location and checksum, migration order, feature flags, minimum compatible versions, and remaining provider/platform limitations. Include customer install/pair/connect instructions and recovery instructions for offline devices, revoked access, expired sessions, interrupted jobs, and uninstall.

Unverified until exercised: real-provider collection success, headed-to-headless session reuse for each source, SQL concurrency behavior, clean-machine Windows packaging, and a production pilot. A planning document or fixture-only demonstration does not close these acceptance items. Document any incomplete item rather than claiming completion.

The owner supplies a disposable provider account or arranges an authorized customer pilot when live login verification is needed, and controls production rollout and public distribution. Complete all fixture, local build, and review work that does not depend on those inputs first.

After the implementation is complete and verified, preserve durable instructions in [architecture](../../architecture.md), [deployment](../../deploy.md), [database](../../db.md), and relevant user documentation, then delete this finished plan.

## Implementation status on 2026-11-20

Phases 1 to 6 are implemented and covered by fixture, local-runtime, and packaging tests. Phase 7 is partially complete.

Verified locally:

- Shared versioned protocol (`backend/device_agent/protocol.json`) with TypeScript and Python bindings, limits, endpoints, source URL rules, and error vocabulary.
- Device identity: append-only migrations, conditional pairing approval/consumption, DPAPI-protected durable credential, hashed short-lived access tokens with a per-device cap, revocation, durable rate limiting, and a machine API boundary exempted only on the exact routes in prod with the flag enabled.
- Job targeting and fencing: `execution_target`, requester, device, per-claim attempt id, targeted atomic claim, renewal with cancellation acknowledgement, owner-worker and inline-runner exclusions, and one source-generalized completion transaction with digest receipts and replay.
- Local runtime: pairing, credential storage, outbound client, supervised collection subprocess with process-tree cleanup and deadline, profile lock, heartbeat, claim/renew/complete loop, pending-receipt replay, local controls and CLI, logging redaction, and storage-free TikTok, Facebook Ads, and TikTok Ads collectors.
- Product flow: device management (last seen, pause/resume, revoke, per-source readiness), server-or-device search choice, waiting/offline queue states, bilingual copy, and offline mockup previews.
- Packaging artifacts: PyInstaller spec, runtime hook, isolated build script with artifact secret scanning and checksums, per-user Inno Setup installer with sign-in startup and profile-retention choice, and packaging tests. No build artifact is committed.

Still outstanding, requiring environments this session did not have:

- Real-provider collection and headed-to-headless session reuse for TikTok, Facebook Ads, and TikTok Ads.
- Clean Windows user-profile install, pair, hidden collection, pause/restart/stop/revoke, upgrade, and uninstall from the generated installer; signing/distribution details.
- Authorized production pilot with a real customer and a rollout/rollback rehearsal.

## Live verification on 2026-11-21

A supervised live pass against the configured Supabase project and a local production-backed app found and fixed issues that the fixture suites could not see:

- The seven pending migrations (workspace authz and the six device migrations) were applied through the Supabase CLI and recorded in migration history.
- Supabase default privileges grant new public functions and tables to `anon`/`authenticated`; `20261120000006_agent_privileges.sql` revokes them so only the service role reaches agent objects.
- The durable rate-limit RPC used wrong argument names and epoch milliseconds, and read a one-row array as an object; the completion RPC had the same array assumption. Both now match PostgREST and the SQL signatures.
- A 204 response was constructed with a JSON body, which throws in the Fetch `Response` constructor; `machineJson` now returns a body-less response for 204/205/304.
- Browser pairing approval denied workspace owners, whose membership carries no role permissions; approval now uses the owner-bypass permission helper. The approval action also moved to module scope so Next does not try to serialize the Supabase store.
- Cancellation and crash recovery were missing: a cancelled or lost attempt stayed `running`. `20261120000007_agent_recovery.sql` adds `agent_recover_expired` and `agent_cancel_ack`; the agent now recovers its own expired attempts on claim and acknowledges cancellation, and a transient token-refresh failure no longer marks the device as needing re-pairing.
- Applying migrations to production and browsing the device flow used test data that was removed afterwards (device, pairings, jobs, tokens, readiness rows, rate limits); the database was backed up before the schema change.
- The packaged windowed build could not run its collection worker with `python -m` and had no usable stdio, so every installed attempt crashed. The supervisor now re-executes the same executable with `--collect-worker` and exchanges the job envelope and result through files in a short-lived directory; a rebuilt package completed a real TikTok Ads attempt with one attempt and a stored receipt.

Verified live: pairing start/approval/credential/token, heartbeat, source-ready, claim with one-attempt fencing, a completed TikTok Ads attempt (zero items, terminal `done`), cancellation acknowledgement to `cancelled`, expired-attempt recovery after an agent crash, owner and Python workers ignoring a queued device job, and a packaged `TrendRailAgent.exe` reporting status and refusing inherited server credentials. The generated installer was built and checksummed, but installing it hit Windows SmartScreen because the artifact is unsigned; signing remains an owner release step.

A zero-cost live Google News discovery probe with trial (not owner-confirmed) inputs returned four successful queries and fourteen results, but the results were mostly older listicles and Google News redirect URLs. That confirms discovery works and that publisher-URL resolution, extraction, and recency filtering are the next steps of the coverage experiment; it does not pass the coverage gate.

## Technical references

- [Chrome Headless mode](https://developer.chrome.com/docs/automation-and-testing/headless) describes running Chrome without visible windows.
- [Playwright persistent contexts](https://playwright.dev/python/docs/api/class-browsertype#browser-type-launch-persistent-context) documents profile directories and the restrictions around automating a normal Chrome profile.
- [Playwright Python library and packaging](https://playwright.dev/python/docs/library) documents local browser installation and PyInstaller distribution. Verify the packaging section against the pinned version during implementation.
- [Chrome remote debugging changes](https://developer.chrome.com/blog/remote-debugging-port) explains why normal browser profile directories must not be reused for remote debugging.
