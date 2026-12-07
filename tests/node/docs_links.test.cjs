// Documentation stays current: every relative Markdown link must resolve on disk,
// and target paths with parentheses must be percent-encoded or the parser truncates them.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".next-mockup", "packaging/dist", "packaging/.venv", "data", "sessions", "screenshots", ".agents", ".dsh-worker"]);

function markdownFiles(dir) {
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(ROOT, full).replaceAll("\\", "/");
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || SKIP_DIRS.has(rel)) continue;
      found.push(...markdownFiles(full));
    } else if (entry.name.endsWith(".md")) {
      found.push(full);
    }
  }
  return found;
}

test("every relative Markdown link resolves and parentheses are encoded", () => {
  const failures = [];
  for (const file of markdownFiles(ROOT)) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const raw = match[1];
      if (/^(https?:|mailto:|#)/.test(raw)) continue;
      const target = raw.split("#")[0];
      if (!target) continue;
      if (/\([^)%]*\)/.test(target)) {
        failures.push(`${path.relative(ROOT, file)}: link target contains raw parentheses: ${raw}`);
        continue;
      }
      let decoded = target;
      try {
        decoded = decodeURIComponent(target);
      } catch {
        // keep the raw value; the existence check below reports the real problem
      }
      const resolved = path.resolve(path.dirname(file), decoded);
      if (!fs.existsSync(resolved)) {
        failures.push(`${path.relative(ROOT, file)}: missing target ${raw}`);
      }
    }
  }
  assert.deepEqual(failures, [], failures.join("\n"));
});
