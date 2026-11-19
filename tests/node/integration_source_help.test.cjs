// Per-source setup descriptors: Thai help steps, https provider URLs, and mode routing.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { SOURCE_ROADMAP } = load("apps/web/lib/data/sources.ts");
const { SETUP_HELP, setupModeFor } = load("apps/web/lib/integrations/source-help.ts");
const { EN, tr } = load("apps/web/lib/i18n.ts");

const MODES = new Set(["browser", "api", "format", "none"]);

test("every setup-required source has a Thai-stepped https descriptor", () => {
  const required = SOURCE_ROADMAP.filter((entry) => entry.setup !== "none");
  assert.ok(required.length > 0, "the registry must contain setup-required sources");
  for (const entry of required) {
    const help = SETUP_HELP[entry.id];
    assert.ok(help, `SETUP_HELP must define ${entry.id}`);
    assert.ok(Array.isArray(help.steps) && help.steps.length >= 1, `${entry.id} needs steps`);
    assert.ok(
      help.steps.some((step) => /\p{Script=Thai}/u.test(step)),
      `${entry.id} needs at least one Thai step`,
    );
    assert.match(help.providerUrl, /^https:\/\//, `${entry.id} providerUrl must start with https://`);
    assert.ok(MODES.has(help.mode), `${entry.id} has invalid mode ${help.mode}`);
    assert.notEqual(help.mode, "none", `${entry.id} must have an actionable mode`);
  }
});

test("none and informational sources have no descriptor", () => {
  for (const entry of SOURCE_ROADMAP.filter((item) => item.setup === "none")) {
    assert.equal(
      Object.hasOwn(SETUP_HELP, entry.id),
      false,
      `${entry.id} must not have a descriptor`,
    );
  }
  assert.equal(Object.hasOwn(SETUP_HELP, "S04"), false, "S04 is informational only");
});

test("setupModeFor routes sessions, known APIs, format-only sources and informational rows", () => {
  assert.equal(setupModeFor("tiktok"), "browser");
  assert.equal(setupModeFor("fbads"), "browser");
  assert.equal(setupModeFor("S01"), "api");
  assert.equal(setupModeFor("S01b"), "format");
  // S05 needs a per-instance endpoint; S09/S10 are unauthenticated public APIs.
  assert.equal(setupModeFor("S05"), "format");
  assert.equal(setupModeFor("S09"), "format");
  assert.equal(setupModeFor("S10"), "format");
  assert.equal(setupModeFor("S04"), "none");
  assert.equal(setupModeFor("youtube"), "none");
  assert.equal(setupModeFor("unknown-source"), "none");
});

test("browser entries are session sources and BYOK entries use api or format", () => {
  for (const [id, help] of Object.entries(SETUP_HELP)) {
    if (help.mode === "browser") {
      assert.ok(["tiktok", "fbads"].includes(id), `${id} should not be a browser source`);
    } else {
      assert.ok(help.mode === "api" || help.mode === "format", `${id} should be api or format`);
    }
  }
  assert.equal(Object.keys(SETUP_HELP).length, 12, "12 setup-required sources are described");
});

test("only a source with a key-validating endpoint is classified api", () => {
  const apiSources = Object.entries(SETUP_HELP)
    .filter(([, help]) => help.mode === "api")
    .map(([id]) => id);
  assert.deepEqual(apiSources, ["S01"], "S05/S09/S10 must not report a real connection test");
});

test("every help step has an English mapping", () => {
  for (const [id, help] of Object.entries(SETUP_HELP)) {
    for (const step of help.steps) {
      assert.ok(Object.hasOwn(EN, step), `${id} step "${step}" needs an EN mapping`);
      assert.notEqual(tr("en", step), step, `${id} step "${step}" must translate in English mode`);
    }
  }
});
