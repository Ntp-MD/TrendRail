// Hydration clock guards: viewer-timezone text must not be rendered during SSR.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const COMPONENTS = path.join(ROOT, "apps/web/components/live");

test("worker log formats its last-seen labels only after mount", () => {
  const src = fs.readFileSync(path.join(COMPONENTS, "worker-log-overlay.tsx"), "utf8");
  assert.match(src, /const \[mounted, setMounted\] = useState\(false\)/);
  const seenLabel = src.slice(src.indexOf("const seenLabel"));
  assert.match(seenLabel, /if \(!mounted \|\| !value\) return null;/);
  assert.match(seenLabel, /toLocaleString\("en-GB"/);
});

test("freshness chip defers its timezone title and stale flag until mount", () => {
  const src = fs.readFileSync(path.join(COMPONENTS, "freshness.tsx"), "utf8");
  assert.match(src, /const \[mounted, setMounted\] = useState\(false\)/);
  assert.match(src, /const stale = mounted &&/);
  assert.match(src, /title=\{mounted \? new Date\(at\)\.toLocaleString/, "title waits for the viewer timezone");
});
