const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const web = path.resolve(__dirname, "../../apps/web");
const read = (relative) => fs.readFileSync(path.join(web, relative), "utf8");

test("retired pages resolve to Raily and are absent from both menus", async () => {
  const { outputText } = ts.transpileModule(read("next.config.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function("exports", outputText)(exports);
  const redirects = await exports.default.redirects();
  for (const route of ["analysis", "ideas", "plan"]) {
    const source = `/live/${route}`;
    assert.deepEqual(redirects.find((rule) => rule.source === source), {
      source,
      destination: "/live#raily",
      permanent: false,
    });
    assert.equal(fs.existsSync(path.join(web, "app/live/(shell)", route, "page.tsx")), false);
    for (const menu of ["sidebar", "mobile-nav"]) {
      assert.ok(!read(`components/live/${menu}.tsx`).includes(source));
    }
  }
  assert.match(read("components/live/lead-studio.tsx"), /id="raily"/);
});
