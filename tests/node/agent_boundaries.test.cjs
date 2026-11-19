// Machine-enforced agent boundaries: branch, worktrees, and applied migrations.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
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
