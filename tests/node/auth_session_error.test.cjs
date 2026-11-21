// Stale session cookies must go back to login; only real provider failures are 503.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { loadTsModule } = require("./load-ts.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const { isStaleSessionError } = loadTsModule(
  path.join(ROOT, "apps/web/lib/auth/session-error.ts"),
);

test("a missing or unusable browser session is stale", () => {
  assert.equal(isStaleSessionError({ name: "AuthSessionMissingError" }), true);
  assert.equal(
    isStaleSessionError({ message: "Invalid Refresh Token: Refresh Token Not Found" }),
    true,
  );
  assert.equal(isStaleSessionError({ message: "JWT expired" }), true);
  assert.equal(isStaleSessionError({ message: "invalid_grant" }), true);
  assert.equal(isStaleSessionError({ code: "refresh_token_not_found" }), true);
  assert.equal(isStaleSessionError({ status: 400 }), true);
  assert.equal(isStaleSessionError({ status: 401 }), true);
});

test("provider outages and bad server keys stay unavailable, not stale", () => {
  assert.equal(isStaleSessionError(null), false);
  assert.equal(isStaleSessionError({ message: "fetch failed" }), false);
  assert.equal(isStaleSessionError({ status: 500 }), false);
  assert.equal(isStaleSessionError({ status: 503 }), false);
  assert.equal(isStaleSessionError({ message: "Invalid API key" }), false);
  assert.equal(isStaleSessionError({ message: "Invalid authentication credentials" }), false);
});

test("the proxy redirects a stale session to login and clears its cookie", () => {
  const source = fs.readFileSync(path.join(ROOT, "apps/web/proxy.ts"), "utf8");
  assert.match(source, /isStaleSessionError/);
  assert.match(source, /clearAuthCookies/);
  assert.match(source, /name\.includes\("-auth-token"\)/);
  assert.match(source, /maxAge: 0/);
  // The 503 message is still reserved for genuine auth-check failures.
  assert.match(source, /Authentication is unavailable/);
});
