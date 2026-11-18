import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
if (Number(process.versions.node.split(".")[0]) !== 22) {
  throw new Error("TrendRail requires Node.js 22. Install it before running Ruflo setup.");
}
const lock = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));
const dependencies = [
  ["ruflo", "bin/ruflo.js"],
  ["@claude-flow/cli", "bin/cli.js"],
  ["typescript", "lib/typescript.js"],
];

function dependenciesReady() {
  return dependencies.every(([name, entry]) => {
    const expected = lock.packages[`node_modules/${name}`]?.version;
    if (!expected) throw new Error(`The lockfile is missing ${name}; repair it before setup.`);
    const directory = join(root, "node_modules", name);
    if (!existsSync(join(directory, "package.json")) || !existsSync(join(directory, entry))) {
      return false;
    }
    try {
      return JSON.parse(readFileSync(join(directory, "package.json"), "utf8")).version === expected;
    } catch (error) {
      if (error instanceof SyntaxError) return false;
      throw error;
    }
  });
}

function run(command, args, stdio = "inherit") {
  const result = spawnSync(command, args, { cwd: root, stdio, encoding: "utf8", timeout: 600000 });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `Ruflo setup command failed (${result.status}): ${command} ${args.join(" ")}\n${result.stderr ?? ""}${result.stdout ?? ""}`,
    );
  }
  return result.stdout;
}

if (!dependenciesReady()) {
  console.log("Ruflo dependencies are missing or out of date; installing the committed lockfile.");
  if (process.env.npm_execpath) {
    run(process.execPath, [process.env.npm_execpath, "ci", "--include=dev"]);
  } else if (process.platform === "win32") {
    run(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npm ci --include=dev"]);
  } else {
    run("npm", ["ci", "--include=dev"]);
  }
  if (!dependenciesReady())
    throw new Error("Ruflo dependencies are still incomplete after npm ci.");
}

// Import only after bootstrap so a fresh clone can run this script directly.
const { default: ts } = await import("typescript");
const launcher = join(root, "scripts", "ruflo-mcp.mjs");
const settingsPath = join(root, ".zed", "settings.json");
const previous = existsSync(settingsPath) ? readFileSync(settingsPath, "utf8") : "{}";
const parsed = ts.parseConfigFileTextToJson(settingsPath, previous);
if (parsed.error)
  throw new Error("Fix the JSONC syntax in .zed/settings.json before running setup.");
const settings = parsed.config;
for (const value of [settings, settings?.context_servers ?? {}]) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Zed settings and context_servers must be JSON objects.");
  }
}

const cli = join(root, "node_modules", "ruflo", "bin", "ruflo.js");
const memory = join(root, ".swarm", "memory.db");
if (!existsSync(memory)) {
  if (existsSync(join(root, ".claude", "memory.db"))) {
    throw new Error("Compatibility memory exists in .claude/memory.db; recover it before setup.");
  }
  run(process.execPath, [cli, "memory", "init", "--path", memory]);
}
// An explicit stats read reports unusable memory without initializing or resetting it.
JSON.parse(
  run(process.execPath, [cli, "memory", "stats", "--path", memory, "--format", "json"], "pipe"),
);

const command = { command: process.execPath, args: [launcher] };
settings.context_servers = {
  ...settings.context_servers,
  ruflo: { ...settings.context_servers?.ruflo, ...command, timeout: 120 },
};
const output = `${JSON.stringify(settings, null, 2)}\n`;
mkdirSync(join(root, ".zed"), { recursive: true });
if (previous !== output) {
  if (existsSync(settingsPath)) {
    // Keep the original comments and formatting before normalizing project JSONC.
    const backup = join(root, ".zed", `settings.pre-ruflo-${Date.now()}.json`);
    copyFileSync(settingsPath, backup);
    console.log(`Previous Zed project settings saved to ${backup}`);
  }
  writeFileSync(settingsPath, output);
}

// These machine-local snippets are for standalone clients, outside Zed's ACP forwarding.
mkdirSync(join(root, ".ruflo"), { recursive: true });
function writeJsonIfChanged(path, value) {
  const content = `${JSON.stringify(value, null, 2)}\n`;
  if (!existsSync(path) || readFileSync(path, "utf8") !== content) writeFileSync(path, content);
}
writeJsonIfChanged(join(root, ".ruflo", "qoder-mcp.json"), {
  mcpServers: { ruflo: { ...command, cwd: root, timeout: 120000 } },
});
writeJsonIfChanged(join(root, ".ruflo", "dsh-mcp.json"), {
  ...command,
  transport: "stdio",
  cwd: root,
  startupTimeoutMs: 60000,
  toolCallTimeoutMs: 120000,
  enabled: true,
});
console.log(`Ruflo ready: v${lock.packages["node_modules/ruflo"].version}; local memory checked.`);
console.log("Zed project MCP configured for this machine. Open and trust the TrendRail root.");
console.log("Standalone Qoder IDE snippet: .ruflo/qoder-mcp.json");
console.log("Standalone DeepSeek Harness snippet: .ruflo/dsh-mcp.json (server name: ruflo)");
