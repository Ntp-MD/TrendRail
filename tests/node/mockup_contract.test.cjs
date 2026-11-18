// Keep the mockup useful for UX/UI review without stale fixtures or unaudited pages.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const web = path.join(root, "apps/web");

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : [];
  });
}

const sources = walk(web).map((file) => fs.readFileSync(file, "utf8")).join("\n");
const fixtures = [
  fs.readFileSync(path.join(web, "lib/mock/fixtures.ts"), "utf8"),
  fs.readFileSync(path.join(web, "lib/mock/previews.ts"), "utf8"),
].join("\n");
const generator = fs.readFileSync(path.join(root, "scripts/generate_fixtures.mjs"), "utf8");
const smoke = fs.readFileSync(path.join(root, "scripts/smoke_mockup.py"), "utf8");

test("every mock fixture is still referenced", () => {
  const names = [...fixtures.matchAll(/^export const (MOCK_[A-Z0-9_]+)/gm)].map((m) => m[1]);
  assert.ok(names.length > 0, "fixtures must export MOCK_* constants");
  const orphans = names.filter(
    (name) => sources.split(name).length - 1 < 2, // declaration plus at least one use
  );
  assert.deepEqual(orphans, [], `stale mock fixtures: ${orphans.join(", ")}`);
});

test("regeneration cannot overwrite hand-maintained previews", () => {
  assert.ok(generator.includes('export * from "./previews";'));
  assert.ok(fixtures.includes("Hand-maintained preview fixtures"));
});

test("stale-job fixture is exported and wired into the mockup queue", () => {
  const previews = fs.readFileSync(path.join(web, "lib/mock/previews.ts"), "utf8");
  assert.match(previews, /export const MOCK_STALE_JOB\b/, "previews.ts must export MOCK_STALE_JOB");
  const jobs = fs.readFileSync(path.join(web, "lib/data/jobs.ts"), "utf8");
  const listRecentJobs = jobs.slice(jobs.indexOf("export async function listRecentJobs"));
  assert.match(
    listRecentJobs,
    /\bMOCK_STALE_JOB\b/,
    "the mockup branch of listRecentJobs must reference MOCK_STALE_JOB",
  );
});

test("every mockup page is covered by the smoke audit", () => {
  const pages = [];
  for (const dir of walk(path.join(web, "app/live"))) {
    for (const match of fs.readFileSync(dir, "utf8").matchAll(/id="page-([a-z-]+)"/g)) {
      pages.push(match[1]);
    }
  }
  assert.ok(pages.length > 0, "mockup routes must expose #page-* sections");
  for (const page of pages) {
    const route = page === "overview" ? "/live" : `/live/${page}`;
    assert.ok(smoke.includes(`("${route}",`), `smoke audit missing route ${route}`);
    assert.ok(smoke.includes(`#page-${page}`), `smoke audit missing selector #page-${page}`);
  }
});

test("the mockup smoke runs headless against the fixture build", () => {
  assert.ok(smoke.includes("headless=True"), "mockup smoke must not open a visible browser");
  assert.ok(smoke.includes("http://127.0.0.1:3000/mock"), "mockup smoke must target /mock");
  assert.ok(smoke.includes('"/api/"'), "mockup smoke must assert no backend calls");
});
