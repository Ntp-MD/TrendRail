const test = require("node:test");
const assert = require("node:assert/strict");

test("local prod configuration overrides inherited values", async () => {
  const { makeDevEnv } = await import("../../scripts/dev-env.mjs");
  const initial = {
    SUPABASE_URL: "stale",
    SUPABASE_SERVICE_ROLE_KEY: "inherited secret",
    VERCEL_TOKEN: "inherited token",
    UNRELATED: "preserved",
    APP_VARIANT: "live",
  };
  const root = 'SUPABASE_URL="configured"\nSUPABASE_SERVICE_ROLE_KEY=root-secret\nAPP_VARIANT=live';

  const prod = makeDevEnv("prod", initial, [root]);
  assert.equal(prod.SUPABASE_URL, "configured");
  assert.equal(prod.SUPABASE_SERVICE_ROLE_KEY, "root-secret");
  assert.equal(prod.APP_VARIANT, "prod");
  assert.equal(prod.TRENDRAIL_DEV_MODE, "prod");
  assert.equal(initial.SUPABASE_URL, "stale");
});
