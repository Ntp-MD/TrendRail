const test = require("node:test");
const assert = require("node:assert/strict");

test("UX/UI paths are exempt from the dsh gate", async () => {
  const { isProtectedPath } = await import("../../tools/dsh-gate/lib.mjs");

  const exempt = [
    "apps/web/app/globals.css",
    "apps/web/app/live/page.tsx",
    "apps/web/app/live/live.css",
    "apps/web/components/live/morning-brief.tsx",
    "apps/web/public/logo.svg",
    "apps\\web\\components\\live\\card.tsx",
  ];

  for (const file of exempt) {
    assert.equal(isProtectedPath(file), false, `${file} should be exempt`);
  }
});

test("backend, API, lib, worker, tools, hooks, tests, and config paths remain gated", async () => {
  const { isProtectedPath } = await import("../../tools/dsh-gate/lib.mjs");

  const protectedPaths = [
    "apps/web/app/api/central/chat/route.ts",
    "apps/web/lib/ai/adapters/server.ts",
    "apps/worker/src/index.ts",
    "tools/dsh-gate/lib.mjs",
    ".githooks/commit-msg",
    "tests/node/dsh_gate.test.cjs",
    "package.json",
  ];

  for (const file of protectedPaths) {
    assert.equal(isProtectedPath(file), true, `${file} should be protected`);
  }
});
