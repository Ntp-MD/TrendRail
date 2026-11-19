# Integration Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every Integrations row configurable from the web — BYOK key entry with transient testing, per-source enable/disable, Playwright login started from the page, and an expandable how-to panel with provider links.

**Architecture:** Append two service-role-only tables (settings and setup requests). Web server actions validate workspace membership, encrypt transient keys, and write requests; the existing local worker consumes requests on its poll tick, spawning the headed browser login as a separate process or calling a provider API, then writes results back. The page polls its own request by id. Credentials are AES-256-GCM encrypted and never returned to the browser.

**Tech Stack:** Next.js App Router server actions, TypeScript, Supabase service role, append-only SQL, Node `crypto` AES-256-GCM, Python collector worker, existing Playwright login script, Node/Python fixture tests.

**Spec:** `docs/superpowers/specs/2026-11-19-integration-setup-design.md`

## Global Constraints

- Work on `main` in the single working tree; no worktrees or session moves.
- Append migrations; never edit an applied one. Schema/RLS changes require owner approval — the approved design doc covers the tables in Task 1.
- Service-role and AI keys stay server/worker-only; no `NEXT_PUBLIC_*`, browser storage, logs, URLs, or committed env files.
- Fail closed on identity, workspace membership, and scope; every read and write is scoped to the caller's workspace and user.
- Collection stays manual-only; no scheduler. The worker consumes setup requests on its existing tick.
- Mockup never calls Supabase; fixture-only UI with simulated results.
- No new dependencies. Node 22 and pinned versions only.
- Copy authored in Thai with English mappings; no tables in Markdown files.

## Review Focus

- Ciphertext must never reach the browser: the settings read returns only `{ sourceId, enabled, keyHint }`, with a test asserting no ciphertext field.
- Cross-user request bleed: a request must be readable only by its creator; a test must assert a different user id cannot read it.
- Worker hang on browser login: the worker must spawn the login script and keep polling without blocking the tick; a test must assert a second request is processed while the first is still running.
- Disabled source must leave the Search Now picker; a test must assert `pickerSources(statuses, enabled)` drops it while the one-argument call keeps current behaviour.
- Planned BYOK rows must show "awaiting collector" instead of a fake success; a test must assert the descriptor test mode and the i18n message exist.

---

### Task 1: Append setup tables

**Files:**
- Create: `supabase/migrations/20261119010000_integration_setup.sql`
- Create: `tests/node/integration_setup_migration.test.cjs`

**Interfaces:**
- Produces: `integration_settings (workspace_id uuid, source_id text, enabled boolean default true, key_ciphertext text, key_hint text, updated_at timestamptz, unique(workspace_id, source_id))` and `integration_setup_requests (id uuid primary key default gen_random_uuid(), workspace_id uuid, source_id text, user_id uuid, action text, status text default 'pending', result_message text, worker_pid int, created_at timestamptz default now(), updated_at timestamptz default now())`, both with RLS enabled and no anon/authenticated policies.

- [ ] **Step 1: Write the failing static SQL test**

In `tests/node/integration_setup_migration.test.cjs`, read the migration file and assert: it contains `create table public.integration_settings` and `create table public.integration_setup_requests`, contains `alter table public.integration_settings enable row level security` and the same for requests, contains `unique (workspace_id, source_id)` for settings, contains `key_ciphertext`, and does not match `/drop\s+table|delete\s+from|truncate/i`.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/node/integration_setup_migration.test.cjs`
Expected: FAIL because the migration file does not exist.

- [ ] **Step 3: Write the migration**

Create both tables with the exact columns in Interfaces, RLS enabled, and no policies granted to anon or authenticated. Do not create indexes beyond the unique constraint and the request workspace index.

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test tests/node/integration_setup_migration.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261119010000_integration_setup.sql tests/node/integration_setup_migration.test.cjs
git commit -m "feat: add integration setup tables"
```

### Task 2: Transient key encryption

**Files:**
- Create: `apps/web/lib/integrations/crypto.ts`
- Create: `tests/node/integration_crypto.test.cjs`

**Interfaces:**
- Produces: `encryptSecret(plaintext: string, secret: string): string`, `decryptSecret(ciphertext: string, secret: string): string`, `keyHint(plaintext: string): string`. Ciphertext format `v1:<iv base64>:<tag base64>:<data base64>`; key is `createHash("sha256").update(secret).digest()`; algorithm `aes-256-gcm`; `keyHint` returns the last four characters.

- [ ] **Step 1: Write the failing tests**

In `tests/node/integration_crypto.test.cjs`, transpile `crypto.ts` using the `loadTs` pattern from `tests/node/queue_data.test.cjs` and assert: `decryptSecret(encryptSecret("sk-abcdef123456", "unit-secret"), "unit-secret") === "sk-abcdef123456"`; ciphertext starts with `v1:` and does not contain the plaintext; tampering with the last base64 character makes `decryptSecret` throw; `keyHint("sk-abcdef123456") === "3456"`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/node/integration_crypto.test.cjs`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the three functions**

Use Node `crypto` only. No new dependency. Throw on malformed ciphertext or authentication failure.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/integration_crypto.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/integrations/crypto.ts tests/node/integration_crypto.test.cjs
git commit -m "feat: add integration secret encryption"
```

### Task 3: Sanitized settings data layer

**Files:**
- Create: `apps/web/lib/integrations/settings.ts`
- Create: `tests/node/integration_settings.test.cjs`

**Interfaces:**
- Consumes: `encryptSecret`, `keyHint` from Task 2.
- Produces: types `IntegrationSettingView { sourceId: string; enabled: boolean; keyHint: string | null }` and `SetupRequestView { id: string; status: string; resultMessage: string | null }`; functions `getIntegrationSettings(workspaceId: string): Promise<IntegrationSettingView[]>`, `getSetupRequest(workspaceId: string, userId: string, requestId: string): Promise<SetupRequestView | null>`, `createSetupRequest(input: { workspaceId; userId; sourceId }): Promise<string>` (browser login only), `saveCredential(input: { workspaceId; sourceId; key: string }): Promise<void>`, `setSourceEnabled(input: { workspaceId; sourceId; enabled: boolean }): Promise<void>`. All reads and writes use the service role and filter by every supplied scope value. `payload` is encrypted with `process.env.INTEGRATION_KEY_SECRET!` before storage.

- [ ] **Step 1: Write the failing tests**

In `tests/node/integration_settings.test.cjs`, build a scripted PostgREST harness like `queue_data.test.cjs` and assert: `getIntegrationSettings` returns objects with exactly `sourceId`, `enabled`, `keyHint` and never a ciphertext field; `getSetupRequest` filters by workspace, user, and id simultaneously and returns `null` when any does not match; `createSetupRequest` writes an `open_browser` request scoped to workspace, user, and source; `saveCredential` stores a hint and ciphertext; `setSourceEnabled` upserts by `(workspace_id, source_id)`.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/node/integration_settings.test.cjs`
Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the module**

Use `supabaseAdmin()` from `@/lib/supabase/server`, `import "server-only"`, and the crypto helpers. Every query includes all scope filters; do not add a fallback that broadens scope.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/integration_settings.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/integrations/settings.ts tests/node/integration_settings.test.cjs
git commit -m "feat: add sanitized integration settings reads"
```

### Task 4: Per-source setup descriptors and copy

**Files:**
- Create: `apps/web/lib/integrations/source-help.ts`
- Modify: `apps/web/lib/i18n.ts`
- Modify: `tests/node/i18n.test.cjs`
- Create: `tests/node/integration_source_help.test.cjs`

**Interfaces:**
- Produces: `SetupMode = "browser" | "api" | "format" | "none"`; `SetupHelp { steps: string[]; providerUrl: string; mode: SetupMode }`; `SETUP_HELP: Record<string, SetupHelp>` covering every setup-required source in `SOURCE_ROADMAP`; `setupModeFor(sourceId: string): SetupMode`.

- [ ] **Step 1: Write the failing tests**

In `tests/node/integration_source_help.test.cjs`, assert: every source with `setup !== "none"` has a `SETUP_HELP` entry with at least one Thai step and a URL starting with `https://`; every `none` or informational source has no entry; `setupModeFor("tiktok") === "browser"`, `setupModeFor("S01") === "api"`, `setupModeFor("S01b") === "format"`, `setupModeFor("S04") === "none"`. In `tests/node/i18n.test.cjs`, add assertions that `"วิธีตั้งค่า"`, `"เปิดเว็บ provider"`, `"รอ collector"`, `"กำลังรอ worker"` each have an English mapping.

- [ ] **Step 2: Run them to verify they fail**

Run: `node --test tests/node/integration_source_help.test.cjs tests/node/i18n.test.cjs`
Expected: FAIL on the missing module and mappings.

- [ ] **Step 3: Implement descriptors and mappings**

Add i18n mappings first. Then write `source-help.ts` with help entries for `tiktok`, `fbads` (mode `browser`), the BYOK sources (`S01`, `S01b`, `S03`, `S05`, `S07`, `S08`, `S09`, `S10`, `S11`, `S12`) using `api` where an endpoint is known and `format` otherwise, and no entries for `none`/`S04`. Use Thai source strings for steps.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test tests/node/integration_source_help.test.cjs tests/node/i18n.test.cjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/lib/integrations/source-help.ts apps/web/lib/i18n.ts tests/node/i18n.test.cjs tests/node/integration_source_help.test.cjs
git commit -m "feat: add per-source setup help descriptors"
```

### Task 5: Server actions and picker scoping

**Files:**
- Create: `apps/web/app/live/(shell)/sources/actions.ts`
- Create: `apps/web/lib/integrations/test-connection.ts`
- Modify: `apps/web/lib/data/source-connections.ts`
- Modify: `tests/node/source_capability.test.cjs`
- Create: `tests/node/integration_actions.test.cjs`

**Interfaces:**
- Consumes: `createSetupRequest`, `saveCredential`, `setSourceEnabled` from Task 3.
- Produces: `testProviderConnection(sourceId: string, key: string, mode: SetupMode): Promise<{ ok: boolean; message: string }>` in `test-connection.ts`; server actions `requestOpenBrowser(sourceId: string): Promise<string>`, `requestTestConnection(sourceId: string, key: string): Promise<{ ok: boolean; message: string }>`, `saveIntegrationKey(sourceId: string, key: string): Promise<void>`, `toggleSource(sourceId: string, enabled: boolean): Promise<void>`. Also `pickerSources(statuses: SourceConnections, enabled?: Record<string, boolean>): FetchSource[]` — the optional map defaults to all enabled.

- [ ] **Step 1: Write the failing picker test**

Add to `tests/node/source_capability.test.cjs`: with `enabled = { youtube: false }`, `pickerSources({}, enabled)` excludes `youtube`; calling `pickerSources({})` still includes youtube. Run it and confirm FAIL.

- [ ] **Step 2: Implement picker scoping**

Add the optional argument and filter. Keep the one-argument behaviour byte-for-byte unchanged.

- [ ] **Step 3: Write the failing action tests**

In `tests/node/integration_actions.test.cjs`, assert each action resolves workspace and user from the authenticated context (verified user plus active workspace), passes them into the Task 3 functions, and rejects when the user has no workspace membership. Also assert `testProviderConnection` with mode `format` accepts a key of at least 16 characters and rejects a short one without any network call, and with mode `api` calls the source endpoint with the key and returns `{ ok: true, message }` on a 200. Use the project's existing mocked-module loader pattern.

- [ ] **Step 4: Implement `test-connection.ts` and the actions**

In `test-connection.ts`, implement format validation for mode `format` and a `fetch` call with the key as a header for mode `api`; return only a short status message, never the key. Mark the actions file `"use server"`. Use `getVerifiedUser` and `activeWorkspaceId`; throw when identity or workspace is missing. Never accept a workspace id from the client. `requestTestConnection` calls `testProviderConnection` in-process and returns its result without writing a request row.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `node --test tests/node/source_capability.test.cjs tests/node/integration_actions.test.cjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add "apps/web/app/live/(shell)/sources/actions.ts" apps/web/lib/integrations/test-connection.ts apps/web/lib/data/source-connections.ts tests/node/source_capability.test.cjs tests/node/integration_actions.test.cjs
git commit -m "feat: add integration server actions and picker scoping"
```

### Task 6: Worker consumes setup requests

**Files:**
- Modify: `backend/collectors/worker.py`
- Create: `tests/python/test_integration_setup.py`

**Interfaces:**
- Consumes: `integration_setup_requests` and `integration_settings` tables from Task 1.
- Produces: `process_setup_requests(active: dict[str, subprocess.Popen]) -> None` in `worker.py`, called once per `tick()` before collecting jobs. `active` maps request id to its spawned login process and is owned by the worker process.

- [ ] **Step 1: Write the failing Python tests**

In `tests/python/test_integration_setup.py`, stub the DB request/response and subprocess spawn. Assert: an `open_browser` request spawns the login script with `tiktok` for `tiktok` and `facebook` for `fbads`, stores the Popen in `active`, and leaves the request `running`; a second call processes another request while the first is still running; when the spawned process exits and a session directory exists, the request becomes `done`. No test key or credential is passed to the worker.

- [ ] **Step 2: Run them to verify they fail**

Run: `python -m unittest discover -s tests/python -p 'test_integration_setup.py' -v`
Expected: FAIL because `process_setup_requests` is missing.

- [ ] **Step 3: Implement the worker handler**

Add the function and call it from `tick()`. Read pending `open_browser` requests through the service-role DB helper. Use `subprocess.Popen` with the existing `playwright_login.py` and the mapped platform; keep the process in `active`; on later ticks check `poll()` and the session directory under `SESSIONS_ROOT`, then write a short result message. Do not add any credential handling or crypto dependency to the worker.

- [ ] **Step 4: Run the tests and the compile check**

Run: `python -m unittest discover -s tests/python -p 'test_integration_setup.py' -v && python -m py_compile backend/collectors/worker.py`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/collectors/worker.py tests/python/test_integration_setup.py
git commit -m "feat: worker processes integration setup requests"
```

### Task 7: Integrations page controls

**Files:**
- Create: `apps/web/components/live/integration-setup.tsx`
- Modify: `apps/web/app/live/(shell)/sources/page.tsx`
- Create: `tests/node/integration_ui.test.cjs`

**Interfaces:**
- Consumes: server actions from Task 5, `SETUP_HELP` from Task 4, `IntegrationSettingView` from Task 3.
- Produces: `IntegrationSetup` client component receiving `{ sourceId, setting, help }`, rendering a "How to set up" disclosure with `providerUrl` in a new tab, a key input plus Test/Save for `api`/`format`, browser login and session test buttons for `browser`, and an enable toggle for `none`. It polls `getSetupRequest` by request id while pending.

- [ ] **Step 1: Write the failing static UI test**

In `tests/node/integration_ui.test.cjs`, read `integration-setup.tsx` and assert it contains `target="_blank"`, `rel="noopener noreferrer"`, a call to `requestTestConnection`, a call to `requestOpenBrowser`, and `aria-expanded` for the disclosure. Read `sources/page.tsx` and assert it renders `<IntegrationSetup` and passes `setting` and `help`.

- [ ] **Step 2: Run it to verify it fails**

Run: `node --test tests/node/integration_ui.test.cjs`
Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the component and wire the page**

Fetch settings with `getIntegrationSettings` in the page, pass each row its descriptor from `SETUP_HELP`, and render the component in a new table column. The mockup branch renders the same controls with fixture settings and never calls Supabase.

- [ ] **Step 4: Run the checks**

Run: `node --test tests/node/*.test.cjs && npx tsc --noEmit -p apps/web/tsconfig.json && npx biome check apps/web/components/live/integration-setup.tsx "apps/web/app/live/(shell)/sources/page.tsx"`
Expected: PASS.

- [ ] **Step 5: Browser check in both languages**

Start a fixture server on a free port, open `/live/sources` headless with `headless=True` and a fresh profile, switch the `trendrail-lang` cookie between `th` and `en`, and assert a how-to disclosure opens, the provider link has `target="_blank"`, and the BYOK/session controls render. Stop the server and restore `apps/web/next-env.d.ts` if rewritten.

- [ ] **Step 6: Commit**

```bash
git add apps/web/components/live/integration-setup.tsx "apps/web/app/live/(shell)/sources/page.tsx" tests/node/integration_ui.test.cjs
git commit -m "feat: add integration setup controls to the page"
```

## Final verification

Run `npm run build`, `npm run typecheck`, `python -m unittest discover -s tests/python`, `node --test tests/node/*.test.cjs`, and the fixture mockup smoke on the correct base URL. Confirm `git status` contains only intended changes. Report the owner action to provision `INTEGRATION_KEY_SECRET` and to apply the new migration; neither is done by this plan.
