# Cross-computer handoff

Use this note for the next home or office session. Keep it in English. Record
reviewed project facts only; never paste credentials, production data, or private
session transcripts. See [the switching workflow](ruflo.md#switch-computers).

## Current task

Set up Ruflo for Zed, the existing ACP agents, Qoder, and OpenCode across home
and office computers. Codex remains optional.

## Completed

- Ruflo is pinned to `3.77.2` in the root development dependencies.
- `npm run ruflo:setup` generates machine-local Zed MCP settings with absolute
  executable and launcher paths, plus standalone Qoder IDE and DSH snippets.
- `AGENTS.md` requires `node scripts/setup-ruflo.mjs` automatically before work
  in new sessions, after pulls, and when switching computers. Setup can bootstrap
  missing/mismatched lockfile dependencies before importing TypeScript, creates
  memory only when absent, and checks existing memory without resetting it.
- Zed's existing ACP agents can receive Ruflo through MCP forwarding; the
  existing user-level agent definitions and provider settings were not edited.
- Root `.mcp.json` serves Qoder CLI; `opencode.json` targets installed OpenCode
  V1 (`1.19.3`). Optional Codex config uses the same shared launcher.
- All clients use `scripts/ruflo-mcp.mjs`, which pins the working directory to
  this checkout and advertises 60 memory/swarm/agent/task tools by default.
- Ruflo runtime state is ignored; code and this note travel through Git.

## Verification

- `node --test tests/node/*.test.cjs`: 254/254 passed, including seven startup
  fixtures for healthy repeated runs, missing dependencies, a mismatched CLI,
  failed installation, invalid versions after installation, compatibility-only
  memory, and malformed memory preservation. Install cases use a fake npm CLI;
  no registry install or production service is used by the tests.
- `node scripts/setup-ruflo.mjs`: passed on this computer. Hash and timestamp
  checks confirmed healthy memory, generated MCP files, and the dependency lock
  cache were unchanged. A separate check against the real pinned Ruflo CLI
  rejected a corrupt disposable database without modifying its bytes.
- `npm.cmd run ruflo -- --version`: `ruflo v3.77.2`.
- `npm ls ruflo @claude-flow/cli --depth=1`: both packages resolve to `3.77.2`.
- `node node_modules/ruflo/bin/ruflo.js memory init`: initialized local memory;
  upstream verification passed 6/6 checks.
- `qoder.cmd mcp get ruflo`: connected from the shared project configuration.
- `opencode.cmd --pure mcp list`: `ruflo` connected.
- MCP smoke: initialize, list the default 60 tools, and write/read a disposable
  local memory database passed. Two MCP processes launched with the Zed and
  OpenCode configurations exchanged updates successfully. Setting
  `CLAUDE_FLOW_MCP_TOOLS=all` exposed 393 tools. Test databases were removed.
- Setup fixtures passed for preserving existing agent and MCP values, saving
  original JSONC in a backup, repeat runs without extra changes, absolute paths
  with spaces, and refusing malformed settings before writing.
- Generated Zed and DSH snippets have absolute executable and launcher paths,
  meeting the strict DSH/ACP stdio declaration requirement.
- Codex CLI loaded the project MCP configuration using a temporary trusted
  config. The user's global trust settings were not changed. Each computer
  needs the user to trust the project and restart the session if using Codex.
- Package and lockfile pins, TOML syntax, relative documentation links, and
  runtime ignore rules passed the setup self-check.
- Biome lint and formatting passed for `package.json`, `.mcp.json`,
  `opencode.json`, and both Ruflo scripts using the repository's rules with a
  temporary file scope (the committed scope only includes `apps/`).
- Scoped Biome check passed for the updated setup script and new
  `tests/node/ruflo_setup.test.cjs`.
- `node --check` passed for both Ruflo scripts.
- `git diff --check -- .gitignore AGENTS.md package.json` passed.
- Application build and UI/Python/worker tests were not run: the setup changes
  development tooling and documentation only.
- No live Zed/DSH GUI session or model inference was exercised; check the actual
  tool list in a fresh Zed agent thread. Standalone Qoder IDE and DSH Desktop
  registration remains a host Settings action if needed.

## Next session

- Commit and push the reviewed setup changes with any intended pending work.
- Pull on the other computer and follow [the setup steps](ruflo.md#set-up-either-computer).
- Let the agent run `node scripts/setup-ruflo.mjs` on the other computer (or run
  it directly), then open the repository root
  in Zed. Trust the project and confirm `ruflo` in the active agent's tool list.
- Use generated `.ruflo/` snippets only when registering standalone Qoder IDE
  or DSH Desktop outside Zed. Keep existing host registrations intact.

## Existing work

This checkout contained uncommitted application, migration, and audit changes
before Ruflo setup. Review them separately before committing or switching computers.
