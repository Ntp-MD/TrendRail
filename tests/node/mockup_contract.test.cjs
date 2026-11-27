// Keep the mockup useful for UX/UI review without stale fixtures or unaudited pages.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.resolve(__dirname, "..", "..");
const web = path.join(root, "apps/web");

/** Transpile a local TS module with alias/mock hooks (no Supabase, no network). */
function loadTs(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) return loadTs(path.join(web, `${id.slice(2)}.ts`), mocks);
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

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
  assert.ok(smoke.includes('default="http://127.0.0.1:3000"'), "mockup smoke must target port 3000 at the root");
  assert.ok(smoke.includes('"/api/"'), "mockup smoke must assert no backend calls");
});

test("mockup picker uses a connection fixture and derives only ready sources", () => {
  const previews = fs.readFileSync(path.join(web, "lib/mock/previews.ts"), "utf8");
  assert.match(
    previews,
    /export const MOCK_SOURCE_CONNECTIONS\b/,
    "previews.ts must export MOCK_SOURCE_CONNECTIONS",
  );

  const overview = fs.readFileSync(path.join(web, "app/live/(shell)/page.tsx"), "utf8");
  const loader = fs.readFileSync(path.join(web, "lib/data/search-sources.ts"), "utf8");
  assert.match(overview, /getSearchSources\(workspaceId\)/);
  assert.match(loader, /\bgetSourceConnections\b/, "overview must read workspace connections");
  assert.match(
    loader,
    /\bMOCK_SOURCE_CONNECTIONS\b/,
    "mockup overview must use the connection fixture",
  );
  assert.match(loader, /\bpickerSources\s*\(/, "overview must derive the picker list");
  assert.match(
    overview,
    /<FetchStrip[^>]*sources=/s,
    "overview must pass the derived picker list to FetchStrip",
  );
  const strip = fs.readFileSync(path.join(web, "components/live/fetch-strip.tsx"), "utf8");
  assert.doesNotMatch(
    strip,
    /import\s*\{[^}]*\bFETCH_SOURCES\b[^}]*\}\s*from/,
    "FetchStrip must not import FETCH_SOURCES directly",
  );

  const fixture = loadTs(path.join(web, "lib/mock/previews.ts")).MOCK_SOURCE_CONNECTIONS;
  const { pickerSources } = loadTs(path.join(web, "lib/data/source-connections.ts"), {
    "@/lib/supabase/server": {
      supabaseAdmin: () => {
        throw new Error("mockup must not call Supabase");
      },
    },
    "@/lib/variant": { appVariant: () => "mockup" },
  });
  assert.deepEqual(
    pickerSources({}, {}).map((source) => source.key),
    [],
    "sources without a saved enable setting stay out",
  );
  assert.deepEqual(
    pickerSources(fixture, { youtube: true, tiktok: true }).map((source) => source.key),
    ["youtube", "tiktok"],
    "the connected fixture adds its session source to the picker",
  );
});

test("mockup AI regenerate controls stay disabled and showcase analysis includes a valid business action", () => {
  const overview = fs.readFileSync(path.join(web, "app/live/(shell)/page.tsx"), "utf8");
  const plan = fs.readFileSync(path.join(web, "app/live/(shell)/plan/page.tsx"), "utf8");
  const ideas = fs.readFileSync(path.join(web, "app/live/(shell)/ideas/page.tsx"), "utf8");

  assert.match(overview, /generateSwotAction[\s\S]*?<SubmitButton[\s\S]{0,80}?disabled=\{preview\}/);
  assert.equal((plan.match(/<SubmitButton[\s\S]{0,80}?disabled=\{preview\}/g) ?? []).length, 5);
  assert.equal((ideas.match(/<SubmitButton[\s\S]{0,80}?disabled=\{preview\}/g) ?? []).length, 2);

  const previews = loadTs(path.join(web, "lib/mock/previews.ts"));
  const { validateDocument } = loadTs(path.join(web, "lib/analysis/document.ts"));
  assert.ok(previews.MOCK_ANALYSIS_REVISION.document.actions.length >= 1);
  assert.deepEqual(validateDocument(previews.MOCK_ANALYSIS_REVISION.document), []);
});
