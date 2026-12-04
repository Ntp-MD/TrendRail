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
    /beforeFiles:\s*\[\s*\{\s*source:\s*"\/"\s*,\s*destination:\s*"\/live"/,
    "the root rewrite must run before the filesystem so it overrides the / page",
  );
});

const devScript = fs.readFileSync(path.join(root, "scripts/dev.mjs"), "utf8");

test("prod dev derives the site URL from the chosen port", () => {
  assert.ok(
    devScript.includes("env.NEXT_PUBLIC_SITE_URL = `http://localhost:${port}`"),
    "prod site URL must follow the dev port",
  );
});

const packageJson = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

test("npm run dev starts prod and mockup on both ports", () => {
  assert.equal(packageJson.scripts.dev, "node scripts/dev.mjs both");
  assert.ok(
    devScript.includes('start(3000, loadMockupEnv())') && devScript.includes("startProd(3001)"),
    "both mode must start mockup on 3000 and prod on 3001",
  );
});

const proxySource = fs.readFileSync(path.join(root, "apps/web/proxy.ts"), "utf8");

test("root is gated by the proxy auth check", () => {
  assert.match(
    proxySource,
    /pathname === "\/"\s*\|\|\s*pathname === "\/live"/,
    "the rewritten root must pass through the same auth gate as /live",
  );
});

const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const architecture = fs.readFileSync(path.join(root, "docs/architecture.md"), "utf8");
const agents = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");

test("project docs document both dev ports", () => {
  for (const doc of [readme, architecture]) {
    assert.match(doc, /npm run dev:mockup/, "mockup command must be documented");
    assert.match(doc, /npm run dev:prod -- 3001/, "prod-on-3001 command must be documented");
    assert.doesNotMatch(doc, /There is no second port/, "old one-port rule must be removed");
  }
  assert.doesNotMatch(agents, /There is no second port/, "old one-port rule must be removed");
});
