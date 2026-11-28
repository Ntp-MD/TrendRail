// Patch notes stay complete, ordered newest first, and distributed across the timeline.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

test("patch notes cover 0.01 through the current release, newest first", () => {
  const src = fs.readFileSync(path.join(WEB, "components/live/patch-notes.tsx"), "utf8");
  const release = fs.readFileSync(path.join(WEB, "lib/release.ts"), "utf8");
  const current = /RELEASE_VERSION = "([^"]+)"/.exec(release)?.[1];
  const currentDate = /RELEASE_DATE = "([^"]+)"/.exec(release)?.[1];
  assert.ok(current && currentDate, "release version and date must resolve");

  const notes = src.slice(src.indexOf("const NOTES"), src.indexOf("function copy"));
  const versions = [...notes.matchAll(/version: (?:"([^"]+)"|RELEASE_VERSION)/g)].map(
    (match) => match[1] ?? current,
  );
  const dates = [...notes.matchAll(/date: (?:"([^"]+)"|RELEASE_DATE)/g)].map(
    (match) => match[1] ?? currentDate,
  );

  assert.deepEqual(versions, [
    current,
    "0.8.0",
    "0.7.0",
    "0.6.0",
    "0.5.0",
    "0.4.0",
    "0.3.2",
    "0.3.1",
    "0.3.0",
    "0.2.2",
    "0.2.1",
    "0.2.0",
    "0.1.3",
    "0.1.2",
    "0.1.1",
    "0.1.0",
  ]);
  assert.equal(dates.length, versions.length);
  for (let index = 0; index < dates.length; index += 1) {
    assert.match(dates[index], /^\d{4}-\d{2}-\d{2}$/);
    if (index > 0) {
      assert.ok(dates[index] <= dates[index - 1], `${versions[index]} date moved forward`);
    }
  }
});

test("every patch note entry carries Thai and English copy", () => {
  const src = fs.readFileSync(path.join(WEB, "components/live/patch-notes.tsx"), "utf8");
  const notes = src.slice(src.indexOf("const NOTES"), src.indexOf("function copy"));
  const entries = notes.split(/\n  \{\n    version:/).slice(1);
  assert.ok(entries.length >= 12, "expected at least twelve releases");
  for (const entry of entries) {
    const version = /^\s*"([^"]+)"/.exec(entry)?.[1] ?? "current";
    assert.match(entry, /title: \{ th: "[^"]+", en: "[^"]+" \}/, `${version} title`);
    assert.match(entry, /th: "[^"]+"/, `${version} Thai item`);
    assert.match(entry, /en: "[^"]+"/, `${version} English item`);
  }
});
