const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("queue summaries show the daily ordinal while controls address the database job", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../../apps/web/components/live/queue-jobs.tsx"), "utf8");
  assert.match(source, /import \{[^}]*dailyJobNumbers[^}]*\} from "@\/lib\/job-feedback"/);
  assert.match(source, /dailyJobNumbers\(jobs\)/);
  assert.equal(source.match(/#\{dailyNumbers\.get\(job\.id\) \?\? job\.id\}/g)?.length, 2);
  assert.match(source, /<Fragment key=\{job\.id\}>/);
  assert.match(source, /const detailId = `\$\{idPrefix\}-\$\{job\.id\}`/);
  assert.match(source, /aria-controls=\{detailId\}/);
});
