const test = require("node:test");
const assert = require("node:assert/strict");

test("local modes isolate mockup and let root prod configuration override inherited values", async () => {
  const { makeDevEnv } = await import("../../scripts/dev-env.mjs");
  const initial = {
    SUPABASE_URL: "stale",
    SUPABASE_SERVICE_ROLE_KEY: "inherited secret",
    VERCEL_TOKEN: "inherited token",
    UNRELATED: "preserved",
    APP_VARIANT: "live",
  };
  const root = 'SUPABASE_URL="configured"\nSUPABASE_SERVICE_ROLE_KEY=root-secret\nAPP_VARIANT=live';
  const web = "export NEXT_PUBLIC_SUPABASE_ANON_KEY=web-key\nOTHER_LOCAL_SECRET=web-secret";
  const mockup = makeDevEnv("mockup", initial, [root, web]);
  for (const key of [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "VERCEL_TOKEN",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "OTHER_LOCAL_SECRET",
  ])
    assert.equal(mockup[key], "");
  assert.equal(mockup.APP_VARIANT, "mockup");
  assert.equal(mockup.TRENDRAIL_DEV_MODE, "mockup");
  assert.equal(mockup.UNRELATED, "preserved");

  const prod = makeDevEnv("prod", initial, [root]);
  assert.equal(prod.SUPABASE_URL, "configured");
  assert.equal(prod.SUPABASE_SERVICE_ROLE_KEY, "root-secret");
  assert.equal(prod.APP_VARIANT, "prod");
  assert.equal(prod.TRENDRAIL_DEV_MODE, "prod");
  assert.equal(initial.SUPABASE_URL, "stale");
});
