// Machine-enforced agent boundaries for this repository.
// Run via `npm run preflight`; `npm test` runs it too so it cannot be skipped.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

function git(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" }).trim();
}

function existsInHead(root, file) {
  try {
    git(root, ["cat-file", "-e", `HEAD:${file}`]);
    return true;
  } catch {
    return false;
  }
}

/** Returns a list of violated boundaries; empty means clean. */
export function checkBoundaries(root) {
  const errors = [];

  const branch = git(root, ["branch", "--show-current"]);
  if (branch !== "main") {
    errors.push(`work on main only (current branch: ${branch || "detached HEAD"})`);
  }

  const worktrees = git(root, ["worktree", "list", "--porcelain"])
    .split("\n")
    .filter((line) => line.startsWith("worktree "));
  if (worktrees.length > 1) {
    errors.push(`only one working tree is allowed (found ${worktrees.length} worktrees)`);
  }

  const gitDir = git(root, ["rev-parse", "--git-dir"]);
  const commonDir = git(root, ["rev-parse", "--git-common-dir"]);
  if (gitDir !== commonDir) {
    errors.push("this is a linked worktree, not the main checkout");
  }

  let hasHead = true;
  try {
    git(root, ["rev-parse", "--verify", "HEAD"]);
  } catch {
    hasHead = false;
  }
  if (hasHead) {
    const changed = new Set();
    for (const args of [
      ["diff", "--name-only", "HEAD"],
      ["diff", "--cached", "--name-only", "HEAD"],
    ]) {
      for (const file of git(root, args).split("\n").filter(Boolean)) changed.add(file);
    }
    for (const file of changed) {
      if (!file.startsWith("supabase/migrations/")) continue;
      if (existsInHead(root, file)) {
        errors.push(`never edit an applied migration: ${file}`);
      }
    }
  }

  return errors;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const errors = checkBoundaries(process.cwd());
  if (errors.length) {
    for (const error of errors) console.error(`boundary violation: ${error}`);
    process.exit(1);
  }
  console.log("agent boundaries OK");
}
