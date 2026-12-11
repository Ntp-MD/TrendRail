// Settings focused-section resolver: allowlist, legacy flags, Account default, explicit all.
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

const {
  LEGACY_SETTINGS_HREF,
  SETTINGS_SECTIONS,
  isSettingsSection,
  resolveSettingsSection,
  settingsSectionHref,
  workspaceSwitchNext,
} = load("apps/web/lib/settings-section.ts");

test("allowlist accepts only the ten focused sections", () => {
  assert.deepEqual([...SETTINGS_SECTIONS], [
    "account",
    "workspace",
    "share",
    "data",
    "profiles",
    "jobs",
    "business",
    "brain",
    "brief",
    "devices",
  ]);
  for (const section of SETTINGS_SECTIONS) assert.equal(isSettingsSection(section), true);
  for (const bad of ["", "Account", "admin", "items", null, undefined, 3, {}]) {
    assert.equal(isSettingsSection(bad), false);
  }
});

test("valid explicit section wins over legacy flags", () => {
  assert.equal(resolveSettingsSection("share", { passwordSet: "1" }), "share");
  assert.equal(resolveSettingsSection("jobs", { shareLink: "token" }), "jobs");
});

test("unknown section values fall through to flags, then default to Account", () => {
  assert.equal(resolveSettingsSection("admin", { passwordError: "confirm" }), "account");
  assert.equal(resolveSettingsSection("", {}), "account");
  assert.equal(resolveSettingsSection("ACCOUNT", {}), "account");
  assert.equal(resolveSettingsSection("all"), null);
  assert.equal(resolveSettingsSection("all", { passwordSet: "1" }), null);
});

test("legacy flags infer their focused consumer in plan order", () => {
  assert.equal(resolveSettingsSection(null, { passwordSet: "1" }), "account");
  assert.equal(resolveSettingsSection(null, { passwordError: "length" }), "account");
  assert.equal(resolveSettingsSection(null, { workspaceInvite: "tok" }), "workspace");
  assert.equal(resolveSettingsSection(null, { accountInvite: "tok" }), "workspace");
  assert.equal(resolveSettingsSection(null, { workspaceError: "limit" }), "workspace");
  assert.equal(resolveSettingsSection(null, { workspaceArchived: true }), "workspace");
  assert.equal(resolveSettingsSection(null, { workspaceRestored: true }), "workspace");
  assert.equal(resolveSettingsSection(null, { workspaceRenamed: true }), "workspace");
  assert.equal(resolveSettingsSection(null, { shareLink: "tok" }), "share");
  assert.equal(resolveSettingsSection(null, { collect: "1" }), "jobs");
  assert.equal(resolveSettingsSection(null, { cancel: "1" }), "jobs");
  assert.equal(resolveSettingsSection(null, { error: "job" }), "jobs");
});

test("flags keep plan order when several are present", () => {
  assert.equal(
    resolveSettingsSection(null, { shareLink: "tok", passwordSet: "1" }),
    "account",
  );
  assert.equal(resolveSettingsSection(null, { collect: "1", shareLink: "tok" }), "share");
  assert.equal(resolveSettingsSection(null, { collect: "1", workspaceError: "x" }), "workspace");
});

test("unrelated errors, empty flags and missing sections default to Account", () => {
  assert.equal(resolveSettingsSection(null, { error: "profile" }), "account");
  assert.equal(resolveSettingsSection(null, { error: "workspace" }), "account");
  assert.equal(resolveSettingsSection(null, { passwordSet: false, shareLink: "" }), "account");
  assert.equal(resolveSettingsSection(null, {}), "account");
  assert.equal(resolveSettingsSection(undefined, {}), "account");
});

test("clean section links never carry generated tokens or flags", () => {
  assert.equal(settingsSectionHref("account"), "/live/settings?section=account");
  assert.equal(
    settingsSectionHref("workspace", "#workspace-manager"),
    "/live/settings?section=workspace#workspace-manager",
  );
  const href = settingsSectionHref("share");
  assert.equal(href.includes("token"), false);
  assert.equal(href.includes("?"), true);
  assert.equal(LEGACY_SETTINGS_HREF, "/live/settings");
});
test("workspace switch keeps only the pathname and a valid Settings section", () => {
  assert.equal(workspaceSwitchNext("/live/settings?section=account&passwordSet=1"), "/live/settings?section=account");
  assert.equal(workspaceSwitchNext("/live/settings?section=admin&shareLink=tok"), "/live/settings");
  assert.equal(workspaceSwitchNext("/live/settings#account"), "/live/settings");
  assert.equal(workspaceSwitchNext("/live/items?q=seo&section=jobs"), "/live/items");
  assert.equal(workspaceSwitchNext("/live/settings?section=jobs#workspace-manager"), "/live/settings?section=jobs");
  assert.equal(workspaceSwitchNext("/evil"), "/live");
  assert.equal(workspaceSwitchNext(""), "/live");
  assert.equal(workspaceSwitchNext(null), "/live");
});