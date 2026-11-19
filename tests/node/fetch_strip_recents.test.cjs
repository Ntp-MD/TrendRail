// Source contract: the recents dropdown must sync state and localize its label.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const strip = fs.readFileSync(
  path.resolve(__dirname, "..", "..", "apps/web/components/live/fetch-strip.tsx"),
  "utf8",
);

test("fetch strip keeps recents state in sync", () => {
  assert.match(strip, /const \[recents, setRecents\] = useState/);
  assert.match(strip, /setRecents\(recordRecentSearch\(/);
});

test("fetch strip localizes the recents summary label", () => {
  assert.match(strip, /<T th="ค้นหาล่าสุด" \/>/);
});
