// Full Project Discovery library: every Markdown document, minus DB/deploy detail.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(filename) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`));
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const docs = loadTs(path.join(WEB, "app/project-discovery/docs.ts"));

function blockText(block) {
  if (block.type === "list") return block.items.join(" ");
  return block.text ?? "";
}

test("the library loads every marketing-intelligence Markdown document", () => {
  const files = fs.readdirSync(path.join(ROOT, "docs/marketing-intelligence"), {
    recursive: true,
    withFileTypes: true,
  });
  const markdownCount = files.filter((entry) => entry.isFile() && entry.name.endsWith(".md")).length;
  const loaded = docs.loadDiscoveryDocs();
  assert.equal(loaded.length, markdownCount);
  assert.ok(loaded.length >= 80);
  assert.ok(loaded.some((doc) => doc.path === "README.md"));
  assert.ok(loaded.some((doc) => doc.path === "00-executive-summary.md"));
  assert.ok(loaded.every((doc) => doc.blocks.length > 0));
});

test("database and deployment detail is omitted from every document", () => {
  const technical =
    /\b(database|supabase|postgres(?:ql)?|schema|migrations?|row level security|rls|deploy(?:ment|ed|s|ing)?|vercel|hosting|serverless|infrastructure|docker|render blueprint|ci(?:\/cd)?|github actions|environment variables?|api keys?|secrets?|dns)\b/i;
  const loaded = docs.loadDiscoveryDocs();
  assert.ok(loaded.some((doc) => doc.omittedBlocks > 0));
  for (const doc of loaded) {
    for (const block of doc.blocks) {
      assert.doesNotMatch(blockText(block), technical, `${doc.path} leaked technical detail`);
    }
  }
});

test("document links are safe and relative Markdown links open the matching document", () => {
  assert.equal(docs.safeDocHref("https://example.com"), "https://example.com");
  assert.equal(docs.safeDocHref("/live"), "/live");
  assert.equal(docs.safeDocHref("market/value-proposition.md"), "#doc-market-value-proposition");
  assert.equal(docs.safeDocHref("diagrams/system-context.mmd"), null);
  assert.equal(docs.safeDocHref("javascript:alert(1)"), null);
});

test("the page loads the full library on demand through a static JSON route", () => {
  const page = fs.readFileSync(path.join(WEB, "app/project-discovery/page.tsx"), "utf8");
  const route = fs.readFileSync(
    path.join(WEB, "app/api/project-discovery/docs/route.ts"),
    "utf8",
  );
  assert.match(page, /<DiscoveryDocsBrowser/);
  assert.match(page, /documentCount=\{docs\.length\}/);
  assert.doesNotMatch(page, /docs\s*\.filter\(\(doc\) => doc\.category === category\)/);
  assert.match(route, /export const dynamic = "force-static"/);
  assert.match(route, /loadDiscoveryDocs\(\)/);
});

test("the repository tree omits database and deployment nodes", () => {
  const filtered = docs.filterTechnicalTree({
    name: "root",
    type: "dir",
    children: [
      { name: "supabase", type: "dir", children: [] },
      { name: ".vercel", type: "dir", children: [] },
      { name: "Dockerfile", type: "file" },
      { name: "db.py", type: "file" },
      { name: "apps", type: "dir", children: [{ name: "web", type: "dir", children: [] }] },
    ],
  });
  assert.ok(filtered);
  assert.deepEqual(
    filtered.children.map((child) => child.name),
    ["apps"],
  );
});
