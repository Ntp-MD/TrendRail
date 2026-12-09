// Market Candidates: a localized saving message while the decision save is pending.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const FILE = path.join(WEB, "components/live/market-candidates.tsx");

// Synthetic useActionState: render() sets the state/pending the component sees,
// and stub.action captures the component's own dispatch callback.
const stub = { state: null, pending: false, action: null };
let decideCalls = [];
let decideImpl = async () => undefined;

function fakeUseActionState(action) {
  stub.action = action;
  return [stub.state, () => {}, stub.pending];
}

function loadTsx(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { MarketCandidates } = loadTsx(FILE, {
  react: { ...React, useActionState: fakeUseActionState },
  "@/lib/analysis/market-decision": {
    decideMarketCandidate: async (...args) => {
      decideCalls.push(args);
      return decideImpl(...args);
    },
  },
  "@/lib/format-date": { formatDate: () => "29 Nov 2026" },
});

const candidate = {
  key: "supplier-a.example",
  name: "Supplier A",
  url: "https://supplier-a.example/products",
  reason: "Refill packaging · hotels · Thailand",
  findingId: "f1",
  title: "Supplier page",
  excerpt: "",
  checkedAt: "",
  target: { offer: "Refill packaging", buyers: "hotels", market: "Thailand" },
};

function render({ th = false, state = null, pending = false } = {}) {
  stub.state = state;
  stub.pending = pending;
  stub.action = null;
  return renderToStaticMarkup(
    React.createElement(MarketCandidates, { workspace: "ws-1", candidates: [candidate], th }),
  );
}

function statuses(html) {
  return (html.match(/role="status"/g) ?? []).length;
}

const locales = [
  {
    name: "English",
    th: false,
    saving: "Saving decision…",
    saved: "Saved.",
    failed: "Could not save the decision.",
    confirm: "Confirm competitor",
    dismiss: "Not a match",
  },
  {
    name: "Thai",
    th: true,
    saving: "กำลังบันทึกคำตัดสิน…",
    saved: "บันทึกแล้ว",
    failed: "บันทึกคำตัดสินไม่ได้",
    confirm: "ยืนยันคู่แข่ง",
    dismiss: "ไม่ใช่",
  },
];

for (const locale of locales) {
  test(`${locale.name}: idle has no saving message and keeps both existing choices`, () => {
    const html = render({ th: locale.th });
    assert.equal(statuses(html), 0);
    assert.ok(!html.includes(locale.saving), "no saving message while idle");
    assert.ok(!html.includes(locale.saved));
    assert.ok(!html.includes(locale.failed));
    assert.ok(html.includes('name="finding_id"'));
    assert.ok(html.includes('value="f1"'));
    assert.ok(html.includes('name="decision"'));
    assert.ok(html.includes('value="confirmed"'));
    assert.ok(html.includes('value="dismissed"'));
    assert.ok(html.includes(locale.confirm));
    assert.ok(html.includes(locale.dismiss));
    assert.equal((html.match(/disabled/g) ?? []).length, 0);
  });

  test(`${locale.name}: pending shows only the saving message, ahead of a prior outcome`, () => {
    for (const prior of [null, "saved", "failed"]) {
      const html = render({ th: locale.th, state: prior, pending: true });
      assert.equal(statuses(html), 1, `one status while pending (prior: ${prior})`);
      assert.ok(html.includes(locale.saving), `saving message shown (prior: ${prior})`);
      assert.ok(!html.includes(locale.saved), `prior saved hidden (prior: ${prior})`);
      assert.ok(!html.includes(locale.failed), `prior failed hidden (prior: ${prior})`);
      assert.ok(html.includes(locale.confirm));
      assert.ok(html.includes(locale.dismiss));
      assert.equal((html.match(/disabled/g) ?? []).length, 2, "both buttons disabled while pending");
    }
  });

  test(`${locale.name}: clearing pending renders the existing saved or failed outcome`, () => {
    const saved = render({ th: locale.th, state: "saved", pending: false });
    assert.equal(statuses(saved), 1);
    assert.ok(saved.includes(locale.saved));
    assert.ok(!saved.includes(locale.saving));
    assert.ok(!saved.includes(locale.failed));
    assert.equal((saved.match(/disabled/g) ?? []).length, 0);

    const failed = render({ th: locale.th, state: "failed", pending: false });
    assert.equal(statuses(failed), 1);
    assert.ok(failed.includes(locale.failed));
    assert.ok(!failed.includes(locale.saving));
    assert.ok(!failed.includes(locale.saved));
    assert.equal((failed.match(/disabled/g) ?? []).length, 0);
  });
}

function formWith(decision) {
  const form = new FormData();
  form.set("finding_id", "f1");
  form.set("decision", decision);
  return form;
}

test("the captured action dispatches both existing choices to the stubbed decision", async () => {
  for (const decision of ["confirmed", "dismissed"]) {
    decideCalls = [];
    decideImpl = async () => undefined;
    render({});
    assert.equal(typeof stub.action, "function");
    assert.equal(await stub.action(null, formWith(decision)), "saved");
    assert.deepEqual(decideCalls, [["ws-1", "f1", decision]]);

    decideCalls = [];
    decideImpl = async () => {
      throw new Error("save unavailable");
    };
    render({});
    assert.equal(await stub.action(null, formWith(decision)), "failed");
    assert.deepEqual(decideCalls, [["ws-1", "f1", decision]]);
  }
});

test("the captured action stays unsettled while a deferred decision write is in flight", async () => {
  let release;
  decideImpl = () =>
    new Promise((resolve) => {
      release = resolve;
    });
  render({});
  let settled = false;
  const run = stub.action(null, formWith("confirmed")).then((value) => {
    settled = true;
    return value;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(settled, false);
  release();
  assert.equal(await run, "saved");
  assert.equal(settled, true);
});
