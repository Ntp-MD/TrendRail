// Load a TypeScript fixture module with relative .ts imports resolved by the same transpiler.
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const ts = require("typescript");

function loadTsModule(filename, overrides = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(overrides, id)) return overrides[id];
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      return loadTsModule(base.endsWith(".ts") ? base : `${base}.ts`);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

module.exports = { loadTsModule };
