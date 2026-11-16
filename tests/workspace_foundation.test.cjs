// Workspace permissions, limits and share expiry; pure modules, fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath) {
  const filename = path.resolve(__dirname, "..", relativePath);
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

const permissions = load("apps/web/lib/workspaces/permissions.ts");
const limits = load("apps/web/lib/workspaces/limits.ts");
const share = load("apps/web/lib/workspaces/share.ts");
const sharesCore = load("apps/web/lib/workspaces/shares-core.ts");

test("custom roles can never receive owner-only permissions", () => {
  const sanitized = permissions.sanitizePermissions([
    "items.view",
    "roles.manage",
    "workspace.delete",
    "bogus.permission",
    "items.view",
    "sharing.manage",
  ]);
  assert.deepEqual(sanitized, ["items.view", "sharing.manage"]);
  assert.equal(permissions.isOwnerOnly("workspace.transfer"), true);
  assert.equal(permissions.isOwnerOnly("items.manage"), false);
});

test("owner bypasses the role catalog; members need the exact permission", () => {
  const editor = permissions.DEFAULT_ROLES.find((role) => role.name === "editor");
  const viewer = permissions.DEFAULT_ROLES.find((role) => role.name === "viewer");
  assert.equal(permissions.can(editor, "items.manage"), true);
  assert.equal(permissions.can(editor, "members.manage"), false);
  assert.equal(permissions.can(viewer, "items.manage"), false);
  assert.equal(permissions.can(null, "items.view"), false);
  assert.equal(permissions.can(viewer, "workspace.delete", true), true);
});

test("default roles keep owner-only actions out of admin", () => {
  const admin = permissions.DEFAULT_ROLES.find((role) => role.name === "admin");
  assert.equal(admin.permissions.includes("members.manage"), true);
  assert.equal(admin.permissions.includes("sharing.manage"), true);
  assert.equal(admin.permissions.includes("roles.manage"), false);
  assert.equal(admin.permissions.includes("workspace.delete"), false);
});

test("role names are trimmed, bounded and cannot reuse system names", () => {
  assert.equal(permissions.normalizeRoleName("  Content   Ops "), "Content Ops");
  assert.equal(permissions.normalizeRoleName(""), null);
  assert.equal(permissions.normalizeRoleName("owner"), null);
  assert.equal(permissions.normalizeRoleName("x".repeat(33)), null);
});

test("account limits: 3 owned and 2 shared, with owner workspaces excluded from shared", () => {
  const fresh = limits.workspaceSlotState({ owned: 0, shared: 0 });
  assert.equal(fresh.canCreateOwned, true);
  assert.equal(fresh.canAcceptShared, true);
  assert.equal(fresh.summary, "0/3 owned · 0/2 shared");

  const full = limits.workspaceSlotState({ owned: 3, shared: 2 });
  assert.equal(full.canCreateOwned, false);
  assert.equal(full.canAcceptShared, false);

  const oneLeft = limits.workspaceSlotState({ owned: 3, shared: 1 });
  assert.equal(oneLeft.ownedRemaining, 0);
  assert.equal(oneLeft.sharedRemaining, 1);
  assert.equal(oneLeft.canAcceptShared, true);

  const clamped = limits.workspaceSlotState({ owned: -2, shared: 9 });
  assert.equal(clamped.owned, 0);
  assert.equal(clamped.sharedRemaining, 0);
});

test("share links allow only 3/7/15/30-day expiry and download is opt-in", () => {
  assert.deepEqual(share.SHARE_EXPIRY_DAYS, [3, 7, 15, 30]);
  assert.equal(share.isShareExpiryDays(7), true);
  assert.equal(share.isShareExpiryDays(14), false);
  assert.equal(share.shareExpiresAt(14), null);

  const now = Date.parse("2026-11-15T00:00:00Z");
  assert.equal(share.shareExpiresAt(7, now), "2026-11-22T00:00:00.000Z");
  assert.equal(share.canDownload(false), false);
  assert.equal(share.canDownload(true), true);
});

test("client and server share-expiry rules stay in parity", () => {
  const now = Date.parse("2026-11-15T00:00:00Z");
  for (let days = 0; days <= 31; days += 1) {
    assert.equal(sharesCore.shareExpiryMs(days, now), share.shareExpiresAt(days, now));
  }
  assert.equal(sharesCore.canDownloadShare(false), share.canDownload(false));
  assert.equal(sharesCore.canDownloadShare(true), share.canDownload(true));
});
