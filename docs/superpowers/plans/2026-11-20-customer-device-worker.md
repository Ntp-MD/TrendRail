# Customer Device Agent verification plan

Status: paused by the owner on 21 November 2026. The production feature flag is off; the Device Agent is not part of the active collection path. The local runtime, protocol, API path, and packaging artifacts remain implemented. Keep this unfinished plan as a record of the remaining verification; resume only after an explicit product decision. When completed, move any still-needed operating instructions into [architecture](../../architecture.md), [deployment](../../deploy.md), and [database](../../db.md), then delete this plan.

## Scope

If reactivated, the agent would run one explicitly assigned, manually requested browser-source job on the customer's computer. It supports TikTok, Facebook Ads, and TikTok Ads. The customer pairs the agent and connects any required source session. The agent does not connect to Supabase directly, accept arbitrary scripts, or fall back to another device or cloud worker.

## Verified so far

- Fixture and local-runtime tests cover pairing, credential handling, source readiness, claim and lease fencing, cancellation, completion receipts, replay, and collector input validation.
- Live integration checks covered pairing, heartbeat, source readiness, claim, completion, cancellation acknowledgement, crash recovery, and worker exclusion.
- A packaged TikTok Ads attempt completed and stored a receipt, but returned zero items. This verifies the control flow only, not provider usability.
- The installer was built but is unsigned and triggered Windows SmartScreen. The owner asked to exclude device installation checks from the current review; they are skipped, not passed.

## Remaining verification

1. **Real source results.** For TikTok, Facebook Ads, and TikTok Ads, demonstrate non-zero results and headed-to-headless session reuse with authorized accounts. Record login, challenge, empty-result, and failure outcomes without bypassing provider controls.
2. **SQL concurrency.** Execute the claim and completion race harness against disposable local PostgreSQL. Mocked calls or static inspection do not prove transaction behavior. The run requires `AGENT_TEST_DATABASE_URL`; never point it at production.
3. **Authorized pilot and rollback.** Use a disposable pilot workspace, confirm device and source readiness, submit a manual job, inspect its evidence and receipt, then rehearse disabling `DEVICE_AGENT_ENABLED` and handling queued or running jobs.

Device installation, upgrade, and uninstall were excluded from the current review at the owner's request. They remain unverified and are required before general Windows customer distribution; do not report them as passed.

## Relevant implementation

- [Versioned protocol](../../../backend/device_agent/protocol.json)
- [Local collectors](../../../backend/device_agent/collectors.py)
- [Machine API routes](../../../apps/web/app/api/agent/v1)
- [Device deployment instructions](../../deploy.md)
- [Database schema and privileges](../../db.md)
- [Concurrency harness](../../../tests/sql/agent_completion_concurrency.sql)
