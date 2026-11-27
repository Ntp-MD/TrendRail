# Event Taxonomy

**Status:** Proposed. No analytics SDK exists. Instrument only after consent and a privacy review.

## Naming

`object_action` in snake case: `landing_viewed`, `demo_clicked`, `access_requested`, `collection_started`. Use past tense for completed events. One event = one user intent.

## Acquisition events

- `landing_viewed` — `{page, referrer, utm_source, utm_medium, utm_campaign, lang}`
- `demo_clicked` — `{placement, utm_source}`
- `access_requested` — `{role, team_size, brands, current_tools, source}`
- `pricing_viewed` — `{tier_viewed}` (when a pricing page exists)

## Access events

- `invite_sent` — `{workspace_id, role, method}` (server-side)
- `invite_accepted` — `{workspace_id, role}`
- `login_succeeded` — `{method}` (no email/password)
- `workspace_selected` — `{workspace_id, count}`

## Activation events

- `collection_started` — `{sources, days, has_profile, keyword_length}`
- `collection_completed` — `{sources, item_count, error_count, duration_ms}`
- `collection_failed` — `{source, error_code}`
- `item_opened` — `{source, has_url}`
- `items_marked_read` — `{count}`
- `analysis_saved` — `{evidence_count, finding_count, revision}`
- `share_created` — `{expiry_days, allow_downloads, keyword_count}`
- `share_viewed` — `{is_first_view}` (server-side, no token)

## AI events

- `ai_call_succeeded` — `{kind, model, input_items, latency_ms, source}`
- `ai_call_failed` — `{kind, error_code, fallback_used}`
- `ai_quota_exhausted` — `{kind}`

## Retention events

- `collection_repeated` — `{days_since_last, profile_used}`
- `plan_updated` — `{step}`
- `export_created` — `{kind, row_count}`

## Revenue events (future)

- `pilot_started`, `pilot_converted`, `subscription_started`, `subscription_cancelled`.

## Properties rules

- No PII: no email, name, item title, URL query, or share token.
- Use stable IDs (user hash, workspace ID).
- Include `app_variant` (prod/mockup), `lang`, and `is_mockup`.
- Include `source` for server events.

## Instrumentation locations

- Landing: marketing page.
- Access form: server action + client event.
- Auth/invite: server-side (Supabase hooks or actions).
- Collection: `lib/collect/run-fetch.ts` and job actions.
- Analysis: `save_analysis_revision` caller.
- Share: create/share route.
- AI: `lib/ai/provider.ts` and quota.

## Quality checks

- Event names match the registry; no duplicates.
- Required properties present.
- No PII in payloads.
- Server events are idempotent for retries.
- Test events in the mockup never reach analytics.

## Governance

- One owner for the taxonomy.
- Version changes; keep old names working for 30 days.
- Review monthly for unused/ambiguous events.
