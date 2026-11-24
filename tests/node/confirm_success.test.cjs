// Confirm dialogs show a completion card between the in-flight spinner and auto-close.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const CARD = path.resolve(WEB, "components/live/confirm-success.tsx");
const FORM = path.resolve(WEB, "components/live/confirm-form.tsx");
const BUTTON = path.resolve(WEB, "components/live/confirm-button.tsx");

function read(relative) {
  return fs.readFileSync(path.join(WEB, "components/live", relative), "utf8");
}

test("completion card has a check icon and the Done copy", () => {
  const source = fs.readFileSync(CARD, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const loaded = new Module(CARD, module);
  loaded.filename = CARD;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "@/components/i18n/language-provider") return { useT: () => (key) => key };
    return require(id);
  };
  loaded._compile(compiled, CARD);
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const html = renderToStaticMarkup(React.createElement(loaded.exports.ConfirmSuccess));
  assert.match(html, /notice-icon/);
  assert.match(html, /m5 12 4\.5 4\.5L19 7/);
  assert.match(html, /เสร็จแล้ว/);
});

for (const [name, file] of [
  ["ConfirmForm", read("confirm-form.tsx")],
  ["ConfirmButton", read("confirm-button.tsx")],
]) {
  test(`${name} shows the completion card before auto-close`, () => {
    assert.match(file, /from "\.\/confirm-success"/);
    assert.match(file, /<ConfirmSuccess\s*\/>/);
    assert.match(file, /setSucceeded\(true\)/);
    assert.match(file, /setTimeout\(\(\) => \{[\s\S]*setOpen\(false\)/);
  });
}
