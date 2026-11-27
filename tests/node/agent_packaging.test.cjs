// Packaging contract for the customer Windows agent.
// The artifact may contain only the agent, the shared protocol, and the pinned Chromium
// build: no .env files, server credentials, owner sessions/data, tests, or docs. The
// installer stays per-user, and the clean-machine checks that this repository cannot
// exercise must stay documented as outstanding.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

const ENTRY = read("packaging/agent_entry.py");
const RUNTIME_HOOK = read("packaging/runtime_hook.py");
const SPEC = read("packaging/TrendRailAgent.spec");
const BUILD_SCRIPT = read("scripts/package_agent.ps1");
const INSTALLER = read("packaging/agent.iss");
const README = read("packaging/README.md");
const BUILD_REQUIREMENTS = read("requirements-agent-build.txt");
const GITIGNORE = read(".gitignore");
const RUNTIME_REQUIREMENTS = read("requirements.txt");

// Value-shaped secrets, not environment variable names. A name may appear in prose and in
// the runtime refusal list; an actual JWT, key block, or assigned credential may not.
const SECRET_PATTERNS = [
  /eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{8,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(SUPABASE_SERVICE_ROLE_KEY|BROWSERLESS_TOKEN|GEMINI_API_KEY|SENSENOVA_API_KEY|INTEGRATION_KEY_SECRET)\s*[=:]\s*["']?[A-Za-z0-9_./+-]{12,}/i,
  /\bsb_secret_[A-Za-z0-9_-]{8,}/,
  /\bsbp_[A-Za-z0-9]{12,}/,
];

const PACKAGING_INPUTS = [
  "packaging/agent_entry.py",
  "packaging/runtime_hook.py",
  "packaging/TrendRailAgent.spec",
  "packaging/agent.iss",
  "packaging/README.md",
  "requirements-agent-build.txt",
  "scripts/package_agent.ps1",
];

function pinnedVersion(requirements, name) {
  const match = requirements.match(new RegExp(`^${name}==([0-9][^\\s#]*)`, "m"));
  return match ? match[1] : null;
}

test("agent_entry is a tiny launcher around the real agent module", () => {
  assert.match(ENTRY, /^from backend\.device_agent\.app import main$/m);
  assert.match(ENTRY, /^raise SystemExit\(main\(\)\)$/m);
  assert.ok(ENTRY.trim().split(/\r?\n/).length <= 15, "the launcher must stay a thin entry script");
  assert.doesNotMatch(
    ENTRY,
    /^\s*(?:import|from)\s+(?:backend\.db|backend\.services|backend\.runtime)/m,
  );
  assert.doesNotMatch(ENTRY, /^(?:import|from)\s+.*(?:supabase|browserless)/im);
});

test("runtime hook points Playwright at the bundled Chromium only", () => {
  assert.match(RUNTIME_HOOK, /PLAYWRIGHT_BROWSERS_PATH/);
  assert.match(RUNTIME_HOOK, /ms-playwright/);
  assert.match(RUNTIME_HOOK, /os\.path\.dirname\(os\.path\.abspath\(sys\.executable\)\)/);
  assert.match(RUNTIME_HOOK, /os\.environ\.get\("PLAYWRIGHT_BROWSERS_PATH", ""\)/);
  assert.match(RUNTIME_HOOK, /getattr\(sys, "frozen", False\)/);
  assert.doesNotMatch(RUNTIME_HOOK, /^\s*(?:import|from)\s+playwright/m);
  assert.doesNotMatch(RUNTIME_HOOK, /sessions[\\/]/);
  assert.doesNotMatch(RUNTIME_HOOK, /SUPABASE|BROWSERLESS|GEMINI/i);
});

test("PyInstaller spec bundles the protocol and excludes owner/server material", () => {
  assert.match(SPEC, /agent_entry\.py/);
  assert.match(SPEC, /console=False/);
  assert.match(SPEC, /protocol\.json/);
  assert.match(SPEC, /backend\/device_agent/);
  assert.match(SPEC, /runtime_hooks=\[str\(SPEC_DIR \/ "runtime_hook\.py"\)\]/);
  for (const name of ["tests", "docs", "legacy", "supabase", "e2e", "data", "sessions"]) {
    assert.ok(SPEC.includes(`"${name}"`), `spec must exclude ${name}`);
  }
  assert.match(SPEC, /collect_all\("playwright"\)/);
  assert.match(SPEC, /hiddenimports/);
  assert.match(SPEC, /PROTOCOL_VERSION/);
  assert.match(SPEC, /VSVersionInfo/);
  assert.match(SPEC, /ms-playwright/);
  assert.match(SPEC, /git-ignored|ignored by git/i);
  assert.match(SPEC, /secret/i);
});

test("build script isolates tools and fails closed on forbidden artifact content", () => {
  assert.match(BUILD_SCRIPT, /Set-StrictMode -Version Latest/);
  assert.match(BUILD_SCRIPT, /\$ErrorActionPreference = "Stop"/);
  assert.match(BUILD_SCRIPT, /Win32NT/);
  assert.match(BUILD_SCRIPT, /Split-Path -Parent \$MyInvocation\.MyCommand\.Path/);
  assert.match(BUILD_SCRIPT, /Split-Path -Parent \$ScriptDir/);
  assert.match(BUILD_SCRIPT, /packaging/);
  assert.match(BUILD_SCRIPT, /\.venv/);
  assert.match(BUILD_SCRIPT, /"-m", "venv"/);
  assert.match(BUILD_SCRIPT, /requirements-agent-build\.txt/);
  assert.match(BUILD_SCRIPT, /"-m", "playwright", "install", "chromium"/);
  assert.match(BUILD_SCRIPT, /"-m", "PyInstaller"/);
  assert.match(BUILD_SCRIPT, /ms-playwright/);
  assert.match(BUILD_SCRIPT, /checksums\.txt/);
  assert.match(BUILD_SCRIPT, /Get-FileHash/);
  assert.match(BUILD_SCRIPT, /SHA256/);
  assert.match(BUILD_SCRIPT, /\[switch\]\$Installer/);
  assert.match(BUILD_SCRIPT, /ISCC/);
  assert.match(BUILD_SCRIPT, /Refusing to modify a path outside packaging/);
  assert.match(BUILD_SCRIPT, /TrendRail Agent build complete/);

  // Forbidden artifact names and secret-shaped values are part of the post-build scan.
  for (const name of [
    ".env*",
    ".git",
    "node_modules",
    "sessions",
    "data",
    "tests",
    "docs",
    "legacy",
    "e2e",
    "supabase",
  ]) {
    assert.ok(BUILD_SCRIPT.includes(`"${name}"`), `build scan must cover ${name}`);
  }
  for (const secret of ["SUPABASE_SERVICE_ROLE_KEY", "BROWSERLESS_TOKEN", "eyJ", "PRIVATE KEY"]) {
    assert.ok(BUILD_SCRIPT.includes(secret), `build scan must cover ${secret}`);
  }

  // The build copies only generated output. It must never copy a repository .env file.
  assert.doesNotMatch(BUILD_SCRIPT, /Copy-Item[^\r\n]*\.env/);
  assert.doesNotMatch(BUILD_SCRIPT, /robocopy[^\r\n]*\.env/i);
});

test("installer is per-user with optional startup and profile retention", () => {
  assert.match(INSTALLER, /PrivilegesRequired=lowest/);
  assert.doesNotMatch(INSTALLER, /PrivilegesRequired=admin/);
  assert.match(INSTALLER, /DefaultDirName=\{localappdata\}\\Programs\\TrendRailAgent/);
  assert.match(INSTALLER, /AppId=\{\{/);
  assert.match(INSTALLER, /OutputBaseFilename=TrendRailAgent-Setup-/);
  assert.match(INSTALLER, /Name: "startup";/);
  assert.match(INSTALLER, /"Start TrendRail Agent at Windows sign-in/);
  assert.match(INSTALLER, /\{userstartup\}\\TrendRail Agent/);
  assert.match(INSTALLER, /Tasks: startup/);
  assert.match(INSTALLER, /Name: "desktopicon";/);
  assert.match(INSTALLER, /Tasks: desktopicon/);
  assert.match(INSTALLER, /\[Run\]/);
  assert.match(INSTALLER, /postinstall/);
  assert.match(INSTALLER, /CurUninstallStepChanged/);
  assert.match(INSTALLER, /usPostUninstall/);
  assert.match(INSTALLER, /UninstallSilent/);
  assert.match(INSTALLER, /ExpandConstant\('\{localappdata\}\\TrendRailAgent'\)/);
  // Keeping pairing state and private profiles is the default uninstall choice.
  assert.match(INSTALLER, /MB_DEFBUTTON2/);
  assert.match(INSTALLER, /DelTree\(DataDir, True, True, True\)/);
  assert.match(INSTALLER, /\[Code\]/);
  assert.doesNotMatch(INSTALLER, /sessions[\\/]/);
});

test("README states the clean-machine verification is outstanding", () => {
  assert.match(README, /clean Windows user profile/i);
  assert.match(README, /outstanding/i);
  for (const word of [
    "install",
    "pair",
    "headless",
    "pause",
    "restart",
    "stop",
    "revok",
    "uninstall",
  ]) {
    assert.match(README, new RegExp(word, "i"), `README must name ${word} verification`);
  }
  assert.match(README, /checksum/i);
  assert.match(README, /sign/i);
  assert.match(README, /%LOCALAPPDATA%\\TrendRailAgent/);
  assert.match(README, /rollback/i);
  assert.match(README, /update/i);
  assert.doesNotMatch(README, /^\s*\|/m, "documentation must use prose, not tables");
});

test("build requirements pin the same Playwright as the runtime", () => {
  const runtimePlaywright = pinnedVersion(RUNTIME_REQUIREMENTS, "playwright");
  const buildPlaywright = pinnedVersion(BUILD_REQUIREMENTS, "playwright");
  const buildPyInstaller = pinnedVersion(BUILD_REQUIREMENTS, "pyinstaller");
  assert.ok(runtimePlaywright, "requirements.txt must pin playwright");
  assert.equal(buildPlaywright, runtimePlaywright, "bundled Chromium must match the runtime pin");
  assert.ok(buildPyInstaller, "requirements-agent-build.txt must pin pyinstaller");
  assert.match(BUILD_REQUIREMENTS, /pypi\.org\/pypi\/pyinstaller|pyinstaller/i);
  assert.match(BUILD_REQUIREMENTS, /playwright\.dev/);
});

test("generated packaging directories are git-ignored", () => {
  const ignored = GITIGNORE.split(/\r?\n/);
  for (const entry of [
    "packaging/.venv/",
    "packaging/build/",
    "packaging/dist/",
    "packaging/output/",
  ]) {
    assert.ok(ignored.includes(entry), `${entry} must be git-ignored`);
  }
});

test("no packaging input contains value-shaped credentials", () => {
  for (const file of PACKAGING_INPUTS) {
    const source = read(file);
    for (const pattern of SECRET_PATTERNS) {
      assert.doesNotMatch(source, pattern, `${file} must not contain ${pattern}`);
    }
  }
});
