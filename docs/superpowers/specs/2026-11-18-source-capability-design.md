# Source capability design

## Intent

The Search Now source picker currently shows five fixed options, including three that need a Playwright session on the owner's machine. The owner wants the picker to show only sources that need no setup, plus sources that have been connected from `/live/sources`. If a user wants more sources in the picker, they first install or provide BYOK for them on the Sources page.

## Goals

- One registry in `apps/web/lib/data/sources.ts` describes each source's run mode and setup requirement.
- Connection status lives in Supabase so every deployment reads the same state.
- The picker shows sources with `setup: "none"` and sources whose connection row is `connected`.
- The Sources page shows setup instructions and the current connection status for every source.
- Changing a source's capability in the registry updates both surfaces.

## Non-goals

- Do not add, remove, or rename sources, or enable new collectors.
- Do not store BYOK secret values, API keys, or session contents in the new table.
- Do not add a scheduler, new framework, dependency, or environment setting.
- Do not change authentication, the fetch action, or the job flow.

## Constraints

The owner approved this approach and the schema change. Migrations are append-only; never edit an applied one. RLS must scope rows to the workspace, and the service role stays server/worker-only. Collection stays manual-only. Prod is the only writable deployment; mockup stays Supabase-free. UI copy uses Thai source strings with English mappings. Markdown stays English with no tables.

## Approaches

- **One registry plus a connection table (chosen).** Registry fields describe intrinsic capability; the table records workspace-level connection status reported by the local worker. Both the picker and the Sources page read those two inputs. Cost: one append-only migration and a worker heartbeat change.
- **Derive connection from `worker_status` alone.** No schema change, but the note field is not a queryable contract and web sees status only after a worker heartbeat. Rejected.
- **Read local env or session files in the web app.** Works only in local dev and not on Vercel. Rejected.

## Design

- Extend the source model in `apps/web/lib/data/sources.ts` with `runMode: "inline" | "playwright" | "collector"` and `setup: "none" | "session" | "byok"`. Derive the existing `FETCH_SOURCES` export from these entries so callers keep the same shape.
- Mark YouTube and Google News `inline` / `none`. Mark TikTok, FB Ads, and TikTok Ads `playwright` / `session`. Mark GDELT `collector` / `none` but keep it out of the picker because it is not a Search Now fetch source. Keep planned and manual rows unchanged.
- Add an append-only migration creating `source_connections` with `id`, `workspace_id` (workspace FK), `source_id`, `status` (`connected`, `needs_setup`, `disconnected`), `setup_kind` (`none`, `session`, `byok`), `connected_at`, and `updated_at`, unique on `(workspace_id, source_id)`. Enable RLS with member read and service-role-only writes. No secrets in this table.
- The Python collector worker upserts `connected`/`needs_setup` rows at heartbeat time from the local session files it can see. The web app never writes connection state from an untrusted client.
- The Sources page reads connection rows and shows, per source, either live health (for wired sources) or the setup requirement and instructions (for `session`/`byok`). The picker reads the same rows and renders only `setup === "none"` sources plus rows with `status === "connected"`.
- Update `components/live/fetch-strip.tsx` to consume the derived list and its explanatory note. Keep `SOURCE_LABELS` and existing i18n keys; add English mappings for any new Thai strings.
- Mockup: provide fixed connection fixtures in `apps/web/lib/mock/previews.ts` so the picker shows the two no-setup sources plus one connected example, with no Supabase call.
- Tests: a focused source-registry test asserts picker membership, an append-migration/schema test is not required, and `tests/node/mockup_contract.test.cjs` covers the fixture. Verify both languages on `/mock/live`.

## Left to the builder

Implement the migration, registry fields, worker upsert, Sources page, picker, fixtures, and tests. Run `npx tsc --noEmit`, `node --test tests/node/*.test.cjs`, `python -m unittest discover -s tests/python`, and `npm run audit:mockup`.
