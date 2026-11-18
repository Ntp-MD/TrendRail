# Ruflo on home and office computers

Ruflo is a shared MCP tool provider for this project. Zed is the primary host;
Qoder CLI and OpenCode can also connect directly. Your existing ACP agents,
model providers, accounts, and cross-agent routing stay in their current host
configuration. Codex is optional.

Ruflo comes from the root development dependencies and lockfile, currently
pinned to `3.77.2`. Run commands from the repository root on `main`.

## Set up either computer

1. Install Node.js 22 and Git, then clone this repository or pull the latest
   changes into the existing checkout. The checkout path can differ by computer.
2. Run `node scripts/setup-ruflo.mjs`. This works before dependencies are installed:
   it restores missing or mismatched Ruflo/CLI/TypeScript dependencies with
   `npm ci --include=dev`, initializes missing local memory, checks existing
   memory, and generates this computer's MCP settings with absolute paths.
3. Open the TrendRail repository root in Zed, review and trust the project if
   prompted, and start a fresh agent thread.
4. Open Zed Settings > AI > MCP Servers and confirm that `ruflo` is active.
   For an external agent, check that its tool list includes Ruflo memory tools.

## Automatic check before work

[AGENTS.md](../AGENTS.md#before-starting-work) requires the agent to run
`node scripts/setup-ruflo.mjs` automatically before work in each new session,
after pulling, or after changing computers. You do not need to repeat the
individual installation and memory commands. `npm run ruflo:setup` runs the
same script when npm is available.

On a healthy checkout, setup skips dependency installation and memory creation,
reads the existing memory statistics, and leaves identical generated files
untouched. It never uses `--force` or resets memory. A compatibility-only
`.claude/memory.db` or an unreadable store stops setup for recovery rather than
overwriting data. Failed installation or validation must be reported instead
of claiming Ruflo is ready. Windows can block a needed reinstall while an MCP
or development process has dependencies open; close those processes and retry.

This startup step is an agent instruction, not an editor lifecycle hook. It
applies when the active agent loads and follows the project `AGENTS.md`.
Project trust, provider login, and a host-required MCP reload or new thread
remain host actions. The MCP launcher does not install dependencies or run
setup itself, so its stdout remains valid MCP traffic.

Use `npm.cmd run ruflo -- --version` in Windows PowerShell to confirm
`ruflo v3.77.2`; the npm PowerShell wrapper can consume `--version` itself.
For CLI help, use `npm run ruflo -- --help` or
`npm run ruflo -- memory --help`. Avoid `npx ruflo@latest`, which can put the
computers on different versions. Node must be on the editor's PATH; fully
restart the editor after installing Node.

## One launcher for the existing agents

[The shared launcher](../scripts/ruflo-mcp.mjs) uses the installed Ruflo CLI and
sets its working directory to this checkout. Each local client uses the same
memory location even when a desktop application starts from another directory.
It uses stdio, so there is no listening port or cloud service to configure.

The default tool catalog contains the memory, swarm, agent, and task groups
(60 tools in the pinned version), rather than all 393 Ruflo tools. Set
`CLAUDE_FLOW_MCP_TOOLS=all` in an individual host's MCP environment if the full
catalog is needed. This affects advertised tools; it is not a permission gate.
Direct model-provider calls or separate agents can still require their own
credentials and incur provider charges. Existing host authentication is not
copied into Ruflo configuration.

### Zed and DeepSeek Harness through ACP

[The setup command](../scripts/setup-ruflo.mjs) creates `.zed/settings.json`
locally. Its Ruflo command is the absolute path of the Node executable running
setup, and its argument is the absolute launcher path. This matters because
DeepSeek Harness and newer ACP paths require absolute executable paths.

Zed uses this MCP entry with its native agent and can forward it to external ACP
agents, including your DSH connection. It does not require a separate DSH profile
entry for the forwarded server. The receiving agent must support forwarded MCP
servers. Zed terminal threads use the CLI's native MCP configuration instead.
Check the active agent's actual tool list; avoid adding a second registration
when it already receives `ruflo` through ACP.

Setup merges only the Ruflo context-server entry into existing Zed project
settings, preserving other setting values. It normalizes JSONC to JSON and saves
an ignored `settings.pre-ruflo-*.json` backup before changing an existing file,
so original comments and formatting can be recovered. User-level Zed settings
and `agent_servers` are not edited. If Node or the checkout moves, rerun setup.

### Qoder CLI and Qoder IDE

Qoder CLI reads [the project MCP configuration](../.mcp.json). Start it from the
repository root. `qoder mcp get ruflo` checks the effective registration. Approve
the project server if the client asks; reload MCP or restart the client after
configuration changes.

Qoder IDE has its own MCP settings. If it does not already receive Ruflo from
Zed or load the project entry, open Settings > MCP > My Servers > Add and merge
only the entry generated in `.ruflo/qoder-mcp.json`. The snippet contains this
computer's absolute paths. Keep existing servers and cross-agent configuration.

### OpenCode

[The project OpenCode configuration](../opencode.json) targets the installed
OpenCode `1.19.3` (V1). Start OpenCode from this checkout; verify with
`opencode --pure mcp list`. The `--pure` option skips external plugins for this
connection check. It does not change normal OpenCode use.

Current OpenCode V2 documentation uses a different MCP configuration shape.
Check `opencode --version` on the other computer before using this V1 config;
do not upgrade or rewrite existing provider settings as part of Ruflo setup.

### Standalone DeepSeek Harness Desktop

If using DSH directly outside Zed, add one MCP server named `ruflo` through DSH
Settings using the fields in `.ruflo/dsh-mcp.json`. It contains `transport`, the
absolute Node command and launcher argument, this checkout's `cwd`, and startup
and tool-call timeouts. This registration is a separate manual host action;
generating the snippet alone does not activate a DSH Desktop server.

Keep the other servers intact. Do not replace the MCP manager's entire `servers`
map in `cordis.patch.yml`, because that can remove existing registrations. No
native Desktop registration is needed just to use Ruflo through Zed's ACP agent.

### Optional Codex

[The Codex project configuration](../.codex/config.toml) uses the same launcher.
If used, trust the project, restart the session, and inspect `/mcp`. Codex is
not required for Zed, Qoder, DSH, or OpenCode.

## Switch computers

Git shares code, configuration recipes, and reviewed notes. Ruflo databases,
running tasks, and chat sessions remain local and do not sync automatically.

Before leaving a computer:

1. Stop or finish any running task that edits the checkout.
2. Update [the handoff note](handoff.md) with completed work, checks, remaining
   work, and useful file paths. Keep it in English and exclude credentials,
   production records, and private session contents.
3. Review the diff, commit the intended changes on `main`, and push.
   Uncommitted files will not appear on the other computer.

On the next computer:

1. Check `git status` and commit local work before pulling. Do not discard it to
   force a sync.
2. Run `git pull --ff-only`. Resolve divergent histories explicitly; do not
   force push.
3. Let the agent run `node scripts/setup-ruflo.mjs` before work, or run it
   directly. It repairs Ruflo prerequisites and initializes memory when absent.
   If the lockfile changed other application dependencies, also run `npm ci`
   for the application as usual.
4. Read [AGENTS.md](../AGENTS.md) and [the handoff note](handoff.md), then open a
   fresh thread in the host you want to use.

Use one computer at a time for edits to `main`. Share required knowledge as
reviewed Markdown notes instead of synchronizing live SQLite files through Git,
OneDrive, or another folder sync service.

## Local state and project rules

[The ignore rules](../.gitignore) exclude Ruflo runtime directories, the
`.claude/memory.db` compatibility copy, generated Zed settings and backups, and
machine-specific snippets under `.ruflo/`. Secrets, `.env.local`, browser profiles,
collector sessions, and production data stay local. Provision application secrets
securely on each computer.

This setup adds no automatic hooks, daemons, federation, or permission bypasses.
Ruflo tools must follow [AGENTS.md](../AGENTS.md), including working on `main` in
this checkout and obtaining approval for protected changes. Do not run generic
Ruflo `init --codex`, `init --dual`, or `init --force` over this setup; their
generated instructions are not tailored to TrendRail.

## References

- [Ruflo upstream](https://github.com/ruvnet/ruflo)
- [Zed MCP and ACP forwarding](https://zed.dev/docs/ai/mcp)
- [Zed project instructions](https://zed.dev/docs/ai/instructions)
- [Qoder AGENTS.md compatibility](https://docs.qoder.com/user-guide/rules)
- [Qoder CLI MCP reference](https://docs.qoder.com/cli/mcp-reference)
- [Qoder IDE MCP setup](https://docs.qoder.com/user-guide/chat/model-context-protocol)
- [OpenCode V1 MCP implementation](https://github.com/anomalyco/opencode/blob/v1.19.3/packages/opencode/src/mcp/index.ts)
- [DeepSeek Harness ACP](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/acp/acp/README.md)
- [DeepSeek Harness MCP manager](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-manager/README.md)
- [Optional Codex MCP setup](https://developers.openai.com/codex/mcp/)
