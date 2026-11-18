import { fileURLToPath } from "node:url";

// Keep every editor on this checkout's memory store and lockfile-pinned CLI.
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
process.env.CLAUDE_FLOW_MCP_TOOLS ??= "memory,swarm,agent,task";
const cli = new URL("../node_modules/ruflo/bin/ruflo.js", import.meta.url);
process.argv = [process.execPath, fileURLToPath(cli), "mcp", "start"];
await import(cli.href);
