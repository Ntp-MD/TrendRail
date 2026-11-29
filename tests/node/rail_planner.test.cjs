const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative, mocks = {}) {
  const filename = path.join(WEB, relative);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith(".")) return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)), mocks);
    if (id.startsWith("@/")) return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const member = { mode: "member", workspaceId: "ws-1", accountId: "acct-1", role: "editor" };
const guest = { mode: "guest", workspaceId: null, accountId: null, role: "viewer" };

test("planner selects bounded tools and high-risk analysis", () => {
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  const aggregate = planRailRetrieval({ message: "How many items did we save?", scope: member });
  assert.ok(aggregate.tools.includes("aggregate_workspace_records"));
  assert.equal(aggregate.risk, "high");
  assert.ok(aggregate.subqueries.length <= 3);
  const compare = planRailRetrieval({ message: "Compare our competitors", scope: member });
  assert.ok(compare.tools.includes("compare_workspace_records"));
  const web = planRailRetrieval({ message: "latest coffee market news", scope: guest });
  assert.ok(web.tools.includes("search_public_web"));
  assert.ok(!web.tools.includes("search_workspace_records"));
});

test("planner denies private tools to viewers and guests", () => {
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  for (const scope of [guest, { ...member, role: "viewer" }]) {
    const plan = planRailRetrieval({ message: "show our saved records", scope });
    assert.ok(!plan.tools.includes("search_workspace_records"));
    assert.ok(!plan.tools.includes("get_workspace_context"));
  }
});

test("planner selects expected tool for all 20 labeled bilingual golden questions", () => {
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  const fixturePath = path.join(ROOT, "tests/fixtures/rail/golden-questions.json");
  const cases = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const labeled = cases.filter((entry) => Boolean(entry.expectedTool));
  assert.equal(labeled.length, 20);

  for (const entry of labeled) {
    const plan = planRailRetrieval({ message: entry.question, scope: entry.scope });
    assert.ok(
      plan.tools.includes(entry.expectedTool),
      `${entry.id} (${entry.question}): expected ${entry.expectedTool}, got ${JSON.stringify(plan.tools)}`,
    );
  }

  for (const entry of cases.filter((item) =>
    ["scope_guest", "scope_viewer"].includes(item.category),
  )) {
    const plan = planRailRetrieval({ message: entry.question, scope: entry.scope });
    assert.ok(
      !plan.tools.some((tool) =>
        [
          "aggregate_workspace_records",
          "compare_workspace_records",
          "get_workspace_record",
          "search_workspace_records",
          "get_workspace_context",
        ].includes(tool),
      ),
      `${entry.id} leaked private tools: ${JSON.stringify(plan.tools)}`,
    );
  }

  const hours = planRailRetrieval({ message: "เปิดกี่โมง", scope: member });
  assert.ok(!hours.tools.includes("aggregate_workspace_records"));
});
