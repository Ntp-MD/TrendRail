# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Busy SMB owners and small teams with little time to gather business information. They use TrendRail to answer specific market, competitor, and social-channel questions and to inspect the evidence behind an answer.

## Product Purpose

TrendRail collects and analyzes workspace data on demand. It brings social and market records into one workspace, supports manual competitor checks and analysis, and helps teams turn cited findings into briefs, ideas, keywords, and plans. Success means an owner can start from a business question, understand the supported answer, and check its source without repeated entry or coaching.

## Positioning

TrendRail combines workspace-scoped collection, evidence snapshots, manual analysis, and source-linked outputs. It preserves quoted passages, observation dates, native metrics, and known gaps so teams can distinguish evidence from interpretation.

## Operating Context

The customer-facing product is a Next.js web dashboard shared by production and a fixture-only mockup. Production authentication and workspace data use Supabase. Local production runs on port 3001 and the mockup on port 3000. The interface supports Thai and English and persists a light or dark theme preference.

## Capabilities and Constraints

- Overview, item and ad libraries, archive, sources, terms, settings, trash, and monitoring are dashboard workflows. Raily chat handles business analysis, content ideas, and weekly content plans.
- Public landing, privacy, login, invitations, device pairing, read-only shares, and retired-variant notices are existing adjacent surfaces.
- Collection starts from user actions; scheduled checks apply only to opted-in competitor prices.
- Production alone is writable. The mockup uses fixed fixtures and never calls Supabase or application APIs. The legacy live variant remains retired except for its health endpoint.
- Production compute and persistent state must remain on Vercel and Supabase.
- Identity, workspace membership, and scope fail closed.
- The dashboard uses a primary work area and a contextual evidence column. Each route arranges its controls, records and actions around the owner’s task. Preserve product content, access controls and source attribution when layouts change.

## Brand Commitments

The product name is TrendRail. The interface retains its existing Thai source copy with English localization, and self-hosted Kanit (Latin + Thai) as the single product voice. The brand palette is signal purple (`#AE85EE`) with orange (`#FE754C`) as the evidence/accent hue, teal (`#83BBBB`) for information, and deep indigo (`#261E4C`) as the dark base; brand green is retired. The owner explicitly requested a cohesive glassmorphism visual treatment across the dashboard and theme.

## Evidence on Hand

Repository documentation, current product copy, generated read-only fixtures in `lib/mock/fixtures.ts`, and hand-maintained demonstration states in `lib/mock/previews.ts`. Fixtures are demonstration data, not market evidence. Do not invent customer claims, benchmarks, or commercial proof.

## Product Principles

- Start with the owner's business question and use plain business terms.
- Minimize input by reusing confirmed workspace details and selected records.
- Lead with the supported answer; keep source, date, and limitations easy to find.
- State what remains unknown when evidence is missing.
- Save the owner work on a specific question rather than adding interface complexity.

## Accessibility & Inclusion

Preserve semantic HTML, heading hierarchy, keyboard access, explicit button types, readable contrast, responsive layouts, and both Thai and English language switching. Visual effects must not obscure tasks, state, evidence, or familiar controls.
