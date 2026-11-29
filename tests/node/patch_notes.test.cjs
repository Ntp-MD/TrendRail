// Patch notes stay complete, ordered newest first, and distributed across the timeline.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function expectedVersionsDescending(currentVersion) {
  const match = /^0\.(\d+)\.(\d+)$/.exec(currentVersion);
  assert.ok(match, `unexpected release version format: ${currentVersion}`);
  const maxStep = Number(match[1]) * 10 + Number(match[2]);
  const list = [];
  for (let step = maxStep; step >= 1; step -= 1) {
    list.push(`0.${Math.floor(step / 10)}.${step % 10}`);
  }
  return list;
}

test("patch notes cover 0.0.1 through the current release in +0.0.1 steps, newest first", () => {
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

  assert.deepEqual(versions, expectedVersionsDescending(current));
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
  const entries = notes.split(/\r?\n  \{\r?\n    version:/).slice(1);
  assert.equal(entries.length, 79, "expected 79 releases from 0.0.1 through 0.7.9");
  for (const entry of entries) {
    const version = /^\s*"([^"]+)"/.exec(entry)?.[1] ?? "current";
    assert.match(entry, /title: \{[\s\S]*?th: "[^"]+",[\s\S]*?en: "[^"]+"[\s\S]*?\}/, `${version} title`);
    assert.match(entry, /th: "[^"]+"/, `${version} Thai item`);
    assert.match(entry, /en: "[^"]+"/, `${version} English item`);
  }
});
