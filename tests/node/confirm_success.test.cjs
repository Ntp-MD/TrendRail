// Confirm dialogs show a completion card between the in-flight spinner and auto-close
// via the shared ProcessDialog primitive.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const CARD = path.resolve(WEB, "components/live/confirm-success.tsx");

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

test("ProcessDialog renders ConfirmSuccess in the done phase", () => {
  const dialog = read("process-dialog.tsx");
  assert.match(dialog, /from "\.\/confirm-success"/);
  assert.match(dialog, /<ConfirmSuccess/);
});

for (const [name, file] of [
  ["ConfirmForm", read("confirm-form.tsx")],
  ["ConfirmButton", read("confirm-button.tsx")],
]) {
  test(`${name} shares ProcessDialog and auto-closes only after done`, () => {
    assert.match(file, /from "\.\/process-dialog"/);
    assert.match(file, /<ProcessDialog\b/);
    assert.match(file, /executeProcessAction/);
    assert.match(file, /phase !== "done"/);
    assert.match(file, /setTimeout\(\(\) => \{[\s\S]*setOpen\(false\)/);
  });
}
