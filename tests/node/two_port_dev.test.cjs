const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..", "..");
const nextConfig = fs.readFileSync(path.join(root, "apps/web/next.config.ts"), "utf8");

test("root is rewritten to the live dashboard", () => {
  assert.match(nextConfig, /async rewrites\(\)/, "next.config must declare rewrites");
  assert.match(
    nextConfig,
    /source:\s*"\/"\s*,\s*destination:\s*"\/live"/,
    "the root must rewrite internally to /live",
  );
});

const devScript = fs.readFileSync(path.join(root, "scripts/dev.mjs"), "utf8");

test("prod dev derives the site URL from the chosen port", () => {
  assert.ok(
    devScript.includes("env.NEXT_PUBLIC_SITE_URL = `http://localhost:${port}`"),
    "prod site URL must follow the dev port",
  );
});
