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

test("Rail prompts carry evidence IDs as data and require citations", () => {
  const { buildRailMessages } = loadTs("lib/rail/prompt.ts");
  const messages = buildRailMessages(
    {
      mode: "member",
      lang: "en",
      workspaceName: "Sakura House",
      evidence: [
        {
          id: "W:item-1",
          kind: "workspace",
          sourceId: "item-1",
          title: "Lunch promotion",
          content: "199 baht",
          checkedAt: "2026-11-29T00:00:00Z",
          workspaceId: "ws-1",
        },
      ],
    },
    [],
    "What is the lunch price?",
  );
  const system = messages[0].content;
  assert.match(system, /citation/i);
  assert.match(system, /evidence id/i);
  const evidenceMessage = messages.find((message) => message.content.includes("<<<EVIDENCE"));
  assert.ok(evidenceMessage);
  assert.match(evidenceMessage.content, /W:item-1/);
  assert.equal(messages.at(-1).role, "user");
  assert.equal(messages.at(-1).content, "What is the lunch price?");
});
