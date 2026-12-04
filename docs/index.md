# TrendRail Documentation

TrendRail is a Next.js 16 and Supabase market and competitor intelligence workspace deployed on Vercel. In its default Open Access operating model (`OPEN_ACCESS=1`), visitors land directly on the live dashboard with no sign-in or workspace switching, backed by the configured owner workspace scope.

## Documentation suite

- [Raily v1 product goal and release evidence](raily-v1.md) — the owner’s five references, daily-brief implementation, and outstanding ship gates.

- [Architecture](architecture.md) — web routes, request gate, Open Access model, hosted collectors, scheduled jobs, security boundaries, and dormant repository code.
- [Database](db.md) — Supabase Postgres schema across all 44 append-only migrations, shared-owner workspace scoping, and migration workflow.
- [Deploy and operations](deploy.md) — local development ports, environment variables, Vercel deployments, cron schedules, and verification checks.
- [Design system and mockup](design.md) — Chronicle Light/Dark tokens, CSS cascade layers, self-hosted typography, components, and offline mockup workflow.
- [Raily and Lead Studio](raily.md) - floating chat widget, open Jarvis conversation and platform tools, Lead Studio brief snapshots and todos, Global and Focus modes, search approval, quotas, and evaluation gates.
- [Brand assets](brand/) — source SVG logos and favicon rasters.

## Repository conventions

- [AGENTS.md](../AGENTS.md) — UI, HTML, CSS cascade, engineering, verification, and English-only table-free Markdown rules.
- [README.md](../README.md) — quick start, deployment links, project map, and command overview.
