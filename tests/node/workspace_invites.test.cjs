// Invite state/email rules; pure module, fixtures only.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");

const { loadTsModule } = require("./load-ts.cjs");

function load(relativePath) {
  return loadTsModule(path.resolve(__dirname, "..", "..", relativePath));
}

const core = load("apps/web/lib/workspaces/invites-core.ts");

const NOW = Date.parse("2026-11-15T00:00:00Z");
function invite(over = {}) {
  return {
    email: null,
    expires_at: new Date(NOW + 7 * 86_400_000).toISOString(),
    used_at: null,
    revoked_at: null,
    ...over,
  };
}

test("invite state covers valid, expired, used and revoked", () => {
  assert.equal(core.inviteState(invite(), NOW), "valid");
  assert.equal(
    core.inviteState(invite({ expires_at: new Date(NOW - 1).toISOString() }), NOW),
    "expired",
  );
  assert.equal(core.inviteState(invite({ used_at: new Date(NOW).toISOString() }), NOW), "used");
  assert.equal(
    core.inviteState(invite({ revoked_at: new Date(NOW).toISOString() }), NOW),
    "revoked",
  );
});

test("email lock works for both open and locked invites", () => {
  assert.equal(core.inviteMatchesEmail(invite(), "member@example.test"), true);
  assert.equal(core.inviteMatchesEmail(invite({ email: "Member@Example.Test" }), "member@example.test"), true);
  assert.equal(core.inviteMatchesEmail(invite({ email: "other@example.test" }), "member@example.test"), false);
  assert.equal(
    core.inviteMatchesEmail(invite({ used_at: new Date(NOW).toISOString() }), "member@example.test"),
    false,
  );
});

test("open invites bind one email; bound invites accept only that email", () => {
  const open = invite();
  assert.equal(core.canBindInviteEmail(open, "member@example.test"), true);
  assert.equal(core.canBindInviteEmail(open, "not-email"), false);
  assert.equal(core.canClaimInvite(open, "member@example.test"), true);

  const bound = invite({ email: "Bound@Example.Test" });
  assert.equal(core.canBindInviteEmail(bound, "bound@example.test"), true);
  assert.equal(core.canBindInviteEmail(bound, "other@example.test"), false);
  assert.equal(core.canClaimInvite(bound, "BOUND@example.test"), true);
  assert.equal(core.canClaimInvite(bound, "other@example.test"), false);

  assert.equal(core.canClaimInvite(invite({ used_at: new Date(NOW).toISOString() }), "a@b.co"), false);
});

test("invite expiry accepts only the approved day windows", () => {
  assert.equal(core.inviteExpiryAt(7, NOW), "2026-11-22T00:00:00.000Z");
  assert.equal(core.inviteExpiryAt(14, NOW), null);
  assert.equal(core.isValidEmail("member@example.test"), true);
  assert.equal(core.isValidEmail("not-an-email"), false);
  assert.equal(core.normalizeEmail(" Member@Example.Test "), "member@example.test");
});
