const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "../..");
const SOURCE = fs.readFileSync(path.join(ROOT, "scripts/setup-ruflo.mjs"), "utf8");
const TYPESCRIPT = path.dirname(require.resolve("typescript/package.json"));
const VERSIONS = {
  ruflo: "3.77.2",
  "@claude-flow/cli": "3.77.2",
  typescript: require("typescript/package.json").version,
};
const PREFIX = "trendrail ruflo setup ";

function fixture(t, { installed = true, memory = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith(PREFIX));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const write = (name, content) => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  write("scripts/setup-ruflo.mjs", SOURCE);
  write("scripts/ruflo-mcp.mjs", "// Fixture launcher; never executed.\n");
  write("package.json", JSON.stringify({ private: true, engines: { node: "22.x" } }));
  write(
    "package-lock.json",
    JSON.stringify({
      lockfileVersion: 3,
      packages: Object.fromEntries(
        Object.entries(VERSIONS).map(([name, version]) => [`node_modules/${name}`, { version }]),
      ),
    }),
  );
  const cli = `
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
const root = process.env.RUFLO_TEST_ROOT;
fs.appendFileSync(path.join(root, "calls.jsonl"), JSON.stringify({ kind: "cli", args }) + "\\n");
const index = args.indexOf("--path");
const file = index >= 0 ? args[index + 1] : path.join(root, ".swarm/memory.db");
if (args[0] !== "memory" || args.includes("--force")) process.exit(10);
if (args[1] === "init") {
  if (index < 0 || fs.existsSync(file)) process.exit(11);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "fixture-memory");
} else if (args[1] === "stats") {
  if (!args.includes("--format") || args[args.indexOf("--format") + 1] !== "json") process.exit(12);
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== "fixture-memory") {
    console.error("Fixture memory is malformed; preserve it.");
    process.exit(13);
  }
  console.log(JSON.stringify({ success: true, totalEntries: 0 }));
} else process.exit(14);
`;
  write(
    "fake-npm.cjs",
    `
const fs = require("node:fs");
const path = require("node:path");
const root = __dirname;
const args = process.argv.slice(2);
fs.appendFileSync(path.join(root, "calls.jsonl"), JSON.stringify({ kind: "npm", args }) + "\\n");
if (JSON.stringify(args) !== JSON.stringify(["ci", "--include=dev"])) process.exit(20);
if (process.env.RUFLO_TEST_INSTALL === "fail") process.exit(21);
const versions = ${JSON.stringify(VERSIONS)};
for (const name of ["ruflo", "@claude-flow/cli"]) {
  const directory = path.join(root, "node_modules", name);
  fs.mkdirSync(path.join(directory, "bin"), { recursive: true });
  const version = process.env.RUFLO_TEST_INSTALL === "broken" && name === "ruflo" ? "0.0.0" : versions[name];
  fs.writeFileSync(path.join(directory, "package.json"), JSON.stringify({ version }));
  fs.writeFileSync(path.join(directory, "bin", name === "ruflo" ? "ruflo.js" : "cli.js"), ${JSON.stringify(cli)});
}
const typescript = path.join(root, "node_modules/typescript");
if (!fs.existsSync(typescript)) fs.symlinkSync(${JSON.stringify(TYPESCRIPT)}, typescript, process.platform === "win32" ? "junction" : "dir");
`,
  );
  const env = {
    ...process.env,
    npm_execpath: path.join(root, "fake-npm.cjs"),
    npm_config_offline: "true",
    RUFLO_TEST_ROOT: root,
    RUFLO_TEST_INSTALL: "install",
  };
  const run = (extra = {}) =>
    spawnSync(process.execPath, [path.join(root, "scripts/setup-ruflo.mjs")], {
      cwd: ROOT,
      env: { ...env, ...extra },
      encoding: "utf8",
      timeout: 20000,
    });
  if (installed) {
    const result = spawnSync(process.execPath, [env.npm_execpath, "ci", "--include=dev"], {
      cwd: ROOT,
      env,
      encoding: "utf8",
      timeout: 20000,
    });
    assert.equal(result.status, 0, result.stderr);
    fs.unlinkSync(path.join(root, "calls.jsonl"));
  }
  if (memory) write(".swarm/memory.db", "fixture-memory");
  return {
    root,
    write,
    run,
    read: (name) => fs.readFileSync(path.join(root, name), "utf8"),
    calls: () =>
      fs.existsSync(path.join(root, "calls.jsonl"))
        ? fs.readFileSync(path.join(root, "calls.jsonl"), "utf8").trim().split("\n").map(JSON.parse)
        : [],
  };
}

function succeeded(result) {
  assert.equal(result.status, 0, `${result.error || ""}\n${result.stdout}\n${result.stderr}`);
}

test("Ruflo startup preserves healthy memory and other agents without rewriting generated files", (t) => {
  const f = fixture(t);
  const previous = `{
    // Preserve this original source in the backup.
    "theme": "existing-theme",
    "agent_servers": {"existing-agent": {"command": "existing-agent"}},
    "context_servers": {"existing-mcp": {"command": "existing-mcp"}},
  }`;
  f.write(".zed/settings.json", previous);
  succeeded(f.run());
  const settings = JSON.parse(f.read(".zed/settings.json"));
  assert.equal(settings.theme, "existing-theme");
  assert.equal(settings.agent_servers["existing-agent"].command, "existing-agent");
  assert.equal(settings.context_servers["existing-mcp"].command, "existing-mcp");
  assert.equal(settings.context_servers.ruflo.command, process.execPath);
  assert.deepEqual(settings.context_servers.ruflo.args, [
    path.join(f.root, "scripts/ruflo-mcp.mjs"),
  ]);
  const backups = fs
    .readdirSync(path.join(f.root, ".zed"))
    .filter((name) => name.includes("pre-ruflo"));
  assert.equal(backups.length, 1);
  assert.equal(f.read(`.zed/${backups[0]}`), previous);
  const generated = [".zed/settings.json", ".ruflo/qoder-mcp.json", ".ruflo/dsh-mcp.json"];
  const timestamp = new Date("2001-01-01T00:00:00Z");
  for (const name of generated) fs.utimesSync(path.join(f.root, name), timestamp, timestamp);
  succeeded(f.run());
  for (const name of generated)
    assert.equal(fs.statSync(path.join(f.root, name)).mtimeMs, +timestamp);
  assert.equal(f.read(".swarm/memory.db"), "fixture-memory");
  assert.ok(f.calls().every((call) => call.kind === "cli" && call.args[1] === "stats"));
});

test("Ruflo startup bootstraps missing locked dependencies and initializes memory once", (t) => {
  const f = fixture(t, { installed: false, memory: false });
  succeeded(f.run());
  succeeded(f.run());
  const installs = f.calls().filter((call) => call.kind === "npm");
  assert.deepEqual(installs, [{ kind: "npm", args: ["ci", "--include=dev"] }]);
  const initializations = f
    .calls()
    .filter((call) => call.kind === "cli" && call.args[1] === "init");
  assert.equal(initializations.length, 1);
  assert.ok(initializations[0].args.includes("--path"));
  assert.ok(!initializations[0].args.includes("--force"));
  assert.equal(f.read(".swarm/memory.db"), "fixture-memory");
});

test("Ruflo startup repairs a mismatched CLI version from the lockfile", (t) => {
  const f = fixture(t);
  f.write("node_modules/@claude-flow/cli/package.json", JSON.stringify({ version: "0.0.0" }));
  succeeded(f.run());
  assert.equal(f.calls().filter((call) => call.kind === "npm").length, 1);
  assert.equal(
    JSON.parse(f.read("node_modules/@claude-flow/cli/package.json")).version,
    VERSIONS["@claude-flow/cli"],
  );
  assert.ok(!f.calls().some((call) => call.kind === "cli" && call.args[1] === "init"));
});

test("Ruflo startup stops when dependency installation fails", (t) => {
  const f = fixture(t, { installed: false, memory: false });
  assert.notEqual(f.run({ RUFLO_TEST_INSTALL: "fail" }).status, 0);
  assert.equal(f.calls().filter((call) => call.kind === "npm").length, 1);
  assert.ok(!f.calls().some((call) => call.kind === "cli"));
  assert.ok(!fs.existsSync(path.join(f.root, ".swarm/memory.db")));
});

test("Ruflo startup rechecks installed versions after npm reports success", (t) => {
  const f = fixture(t, { installed: false, memory: false });
  assert.notEqual(f.run({ RUFLO_TEST_INSTALL: "broken" }).status, 0);
  assert.equal(f.calls().filter((call) => call.kind === "npm").length, 1);
  assert.ok(!f.calls().some((call) => call.kind === "cli"));
  assert.ok(!fs.existsSync(path.join(f.root, ".swarm/memory.db")));
});

test("Ruflo startup preserves compatibility-only memory instead of initializing over it", (t) => {
  const f = fixture(t, { memory: false });
  f.write(".claude/memory.db", "compatibility-memory-to-preserve");
  assert.notEqual(f.run().status, 0);
  assert.equal(f.read(".claude/memory.db"), "compatibility-memory-to-preserve");
  assert.ok(!fs.existsSync(path.join(f.root, ".swarm/memory.db")));
  assert.ok(!f.calls().some((call) => call.kind === "cli" && call.args[1] === "init"));
});

test("Ruflo startup reports malformed existing memory without resetting it", (t) => {
  const f = fixture(t);
  f.write(".swarm/memory.db", "malformed-memory-to-preserve");
  assert.notEqual(f.run().status, 0);
  assert.equal(f.read(".swarm/memory.db"), "malformed-memory-to-preserve");
  assert.ok(f.calls().some((call) => call.kind === "cli" && call.args[1] === "stats"));
  assert.ok(!f.calls().some((call) => call.kind === "npm" || call.args[1] === "init"));
});
