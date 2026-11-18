// Workspace selection helpers; pure module, fixtures only.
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

const { membershipLabel, selectMembership, sortMemberships } = load(
  "apps/web/lib/workspaces/selection.ts",
);

function membership(over = {}) {
  return {
    workspaceId: "ws-1",
    name: "ITOPPLUS",
    slug: "itop",
    ownerId: "owner-1",
    isOwner: true,
    roleName: null,
    permissions: ["items.view"],
    role: { permissions: ["items.view"] },
    ...over,
  };
}

test("owner workspaces sort before invited ones", () => {
  const sorted = sortMemberships([
    membership({ workspaceId: "b", name: "Client B", isOwner: false, roleName: "editor" }),
    membership({ workspaceId: "a", name: "Mine", isOwner: true }),
  ]);
  assert.deepEqual(
    sorted.map((entry) => entry.workspaceId),
    ["a", "b"],
  );
});

test("cookie wins only when it points at an active membership", () => {
  const memberships = [
    membership({ workspaceId: "a", name: "Mine", isOwner: true }),
    membership({ workspaceId: "b", name: "Client B", isOwner: false, roleName: "viewer" }),
  ];
  assert.equal(selectMembership(memberships, "b").workspaceId, "b");
  assert.equal(selectMembership(memberships, "missing").workspaceId, "a");
  assert.equal(selectMembership(memberships, null).workspaceId, "a");
  assert.equal(selectMembership([], "a"), null);
});

test("labels show owner or the custom role name", () => {
  assert.equal(membershipLabel(membership()), "ITOPPLUS · owner");
  assert.equal(
    membershipLabel(membership({ name: "Client A", isOwner: false, roleName: "analyst" })),
    "Client A · analyst",
  );
});
