// Machine-enforced agent boundaries: branch, worktrees, and applied migrations.
const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..", "..");
const CHECKER = path.join(ROOT, "scripts/check-agent-boundaries.mjs");

async function loadChecker() {
  return import(pathToFileURL(CHECKER).href);
}

function tempRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trendrail-boundary-"));
  const git = (...args) =>
    execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: "pipe" });
  git("init", "-q");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "Test");
  git("checkout", "-qb", "main");
  return { dir, git };
}

test("agent boundary checker passes on this checkout", async () => {
  const { checkBoundaries } = await loadChecker();
  assert.deepEqual(checkBoundaries(ROOT), []);
});

test("checker rejects an edit to an already committed migration", async () => {
  const { checkBoundaries } = await loadChecker();
  const { dir, git } = tempRepo();
  try {
    const file = path.join(dir, "supabase/migrations/20260101000000_init.sql");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "select 1;\n");
    git("add", ".");
    git("commit", "-qm", "init");
    fs.writeFileSync(file, "select 2;\n");
    const errors = checkBoundaries(dir);
    assert.ok(errors.some((line) => /migration/i.test(line)), JSON.stringify(errors));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("checker rejects a non-main branch", async () => {
  const { checkBoundaries } = await loadChecker();
  const { dir, git } = tempRepo();
  try {
    git("checkout", "-qb", "feature/test");
    const errors = checkBoundaries(dir);
    assert.ok(errors.some((line) => /main/i.test(line)), JSON.stringify(errors));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("npm test runs the preflight checker", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  assert.ok(pkg.scripts.preflight, "preflight script must exist");
  assert.match(pkg.scripts.test, /preflight/);
});

function runChecker(dir, env = {}) {
  return spawnSync(process.execPath, [CHECKER], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

test("a boundary violation fails and tells the owner to type approve", async () => {
  const { dir, git } = tempRepo();
  try {
    git("checkout", "-qb", "feature/test");
    const result = runChecker(dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /type ['"]approve['"]/i);
    assert.match(result.stderr, /do not (argue|work around)/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("approval token plus a reason allows a violation with a loud warning", () => {
  const { dir, git } = tempRepo();
  try {
    git("checkout", "-qb", "feature/test");
    const result = runChecker(dir, {
      AGENT_BOUNDARY_APPROVE: "approve",
      AGENT_BOUNDARY_REASON: "maintenance window",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /OVERRIDE/i);
    assert.match(result.stdout, /maintenance window/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an approval token without a reason is rejected", () => {
  const { dir, git } = tempRepo();
  try {
    git("checkout", "-qb", "feature/test");
    const result = runChecker(dir, { AGENT_BOUNDARY_APPROVE: "approve" });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /reason/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a wrong approval word is rejected", () => {
  const { dir, git } = tempRepo();
  try {
    git("checkout", "-qb", "feature/test");
    const result = runChecker(dir, {
      AGENT_BOUNDARY_APPROVE: "yes",
      AGENT_BOUNDARY_REASON: "maintenance window",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /type ['"]approve['"]/i);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
