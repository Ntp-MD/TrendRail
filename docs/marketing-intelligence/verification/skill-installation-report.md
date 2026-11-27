# Skill Installation Report

**Date:** 2026-11-27
**Installer:** `npx skills` (skills CLI)
**Scope:** Global (`-g`), all detected agents where global installation is supported.

## Repositories

### coreyhaines31/marketingskills
- **URL:** https://github.com/coreyhaines31/marketingskills
- **Commit:** `2bf95edb4ebd37198ab7fd18b99ba95c2145ec64`
- **Commit date:** 2026-11-26 09:50:38 -0800
- **Commit subject:** Merge pull request #1065 from lhymmEU/docs/aisa-mcp-quoting
- **Discovered skills:** 53
- **Installed:** all 53, globally, to `~/.agents/skills` and the other detected global agent directories where supported.
- **Verification:** sampled SHA-256 comparison of `pricing`, `product-marketing`, `marketing-plan`, `seo-audit` against the cloned upstream; all matched. `npx skills list -g` shows each skill at `~/.agents/skills/<name>`.

### DiUS/agent-toolkit
- **URL:** https://github.com/DiUS/agent-toolkit
- **Commit:** `ce859b342b9451a42d3a25e4628d0be039441d24`
- **Commit date:** 2026-10-09 11:57:16 +1100
- **Commit subject:** Merge pull request #1 from DiUS/feat/prd-to-steel-thread
- **Discovered skills:** 3 (`codebase-discovery`, `knowledge-curation`, `prd-to-steel-thread`)
- **Installed:** `codebase-discovery` was already present and matches upstream (SHA-256 verified). The other two were not installed because the audit requested codebase-discovery only; they are available from the same repository if needed.
- **Installer notes:** `codebase-discovery` is listed with Agents: Antigravity CLI, Codex, Gemini CLI, GitHub Copilot, Kimi Code CLI +2 more (not all agents).

## Installation results

- `~/.agents/skills` now contains 61 directories: 53 marketing skills + codebase-discovery + 6 unrelated custom/design skills (design-taste-frontend, frontend-design, impeccable, ui-ux-pro-max, vercel-react-best-practices, web-design-guidelines) + the custom product-marketing-intelligence skill. Unrelated skills were not modified.
- `~/.claude/skills` contains the 53 marketing skills.
- `~/.qoder/skills` contains 53 marketing skills after the global install (the CLI targets this agent directory as well). The legacy `ab-testing` copy was updated from the same upstream, not duplicated as a conflicting name.
- `~/.codex/skills` contains `.system` only; global installation for Codex is not exposed by this CLI path.
- `~/.cursor/skills` is empty/absent.
- The installer reported non-blocking failures for **Eve** and **PromptScript**: "does not support global skill installation". These are agent capabilities, not repository errors.

## Duplicate and conflict handling

- An earlier partial marketing install existed in `~/.agents/skills` (about 19 skills). The full install updated them from the same upstream; no unrelated skill was overwritten.
- The legacy `~/.qoder/skills/ab-testing` copy and `~/.claude/skills` copies are the same upstream skill from different installs. They are duplicated by agent directory design, not by conflicting names.
- No custom skill named `product-marketing-intelligence` existed before; the new skill is unique.

## Script review

- The installer was the only executable invoked. The skill repositories contain `scripts/`, `tests/`, `tools/`, `hooks/`, and validation shell scripts; none were executed. The skills are instruction files, and the installer copies/symlinks them.
- No skill was allowed to run arbitrary code during this audit.
- The custom skill contains instructions only; no scripts.

## Verification checklist

- Repository URLs and commit hashes recorded.
- Skill count matches the upstream inventory (53).
- Global discoverability confirmed via `npx skills list -g`.
- Sampled content hashes match upstream.
- Unrelated skills preserved.
- Non-supporting agents documented.
- No secrets or credentials were written.

## Blockers

- Eve and PromptScript cannot install skills globally; the installer reported this explicitly. The audit continued with the global `.agents` installation.
- If a future runtime requires a project-local copy, run the installer without `-g` in that project; no such need exists today.

## Custom skill

- **Name:** `product-marketing-intelligence`
- **Path:** `~/.agents/skills/product-marketing-intelligence/SKILL.md`
- **Version:** 1.0.0
- **Purpose:** provider-agnostic orchestration of product reverse engineering, evidence registry, diagrams, marketing workstreams, verification, and incremental updates.
- **Discoverability:** it is a standard Agent Skills directory with YAML frontmatter; it can be loaded directly if a runtime does not index it automatically.
