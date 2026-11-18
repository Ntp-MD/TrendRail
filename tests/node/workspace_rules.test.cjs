// Guard the shared workspace rules against the SQL that enforces them.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadTsModule } = require("./load-ts.cjs");

const root = path.resolve(__dirname, "..", "..");
const rules = loadTsModule(path.join(root, "apps/web/lib/workspaces/rules.ts"));
const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/20261115000000_workspaces.sql"),
  "utf8",
);

test("SQL workspace caps match the shared rules", () => {
  assert.match(
    migration,
    new RegExp(
      `if used >= ${rules.WORKSPACE_LIMITS.owned} then\\s+raise exception 'workspace_limit_owned'`,
    ),
  );
  assert.match(
    migration,
    new RegExp(
      `if used >= ${rules.WORKSPACE_LIMITS.shared} then\\s+raise exception 'workspace_limit_shared'`,
    ),
  );
});

test("SQL role permission check matches the shared catalog", () => {
  const match = migration.match(/constraint workspace_roles_permissions_check check \(([\s\S]*?)\)/);
  assert.ok(match, "permission check must exist in the migration");
  const block = match[1];
  const delegable = rules.WORKSPACE_PERMISSIONS.filter(
    (permission) => !rules.OWNER_ONLY_PERMISSIONS.includes(permission),
  );
  for (const permission of delegable) {
    assert.ok(block.includes(`'${permission}'`), `SQL must allow ${permission}`);
  }
  for (const permission of rules.OWNER_ONLY_PERMISSIONS) {
    assert.ok(!block.includes(`'${permission}'`), `SQL must not allow ${permission}`);
  }
});

test("expiry windows stay a single source", () => {
  const expiry = loadTsModule(path.join(root, "apps/web/lib/workspaces/expiry.ts"));
  assert.deepEqual(expiry.EXPIRY_DAYS, [...rules.EXPIRY_DAYS]);
});
