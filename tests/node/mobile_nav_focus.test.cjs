// Mobile drawer Tab trap: execute the shipped nav onKeyDown handler and
// focusableElementsIn from mobile-nav.tsx against synthetic focus targets.
// Offline only: no DOM, layout, network, or new dependencies.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const SOURCE = fs.readFileSync(
  path.join(ROOT, "apps", "web", "components", "live", "mobile-nav.tsx"),
  "utf8",
).replace(/\r\n/g, "\n");

/** Slice from `start` through the brace that balances its first `{`. */
function balancedSlice(source, start, label) {
  let depth = 0;
  let quote = null;
  for (let index = source.indexOf("{", start); index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote && source[index - 1] !== "\\") quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) return source.slice(start, index + 1);
  }
  assert.fail(`${label} must close`);
}

/** The shipped focusableElementsIn helper, minus its two type annotations. */
function shippedFocusableElementsIn() {
  const selector = /const FOCUSABLE_SELECTOR\s*=\s*('[^']*')/.exec(SOURCE);
  assert.ok(selector, "mobile-nav must define FOCUSABLE_SELECTOR");
  const start = SOURCE.indexOf("function focusableElementsIn(");
  assert.notEqual(start, -1, "mobile-nav must define focusableElementsIn");
  const text = balancedSlice(SOURCE, start, "focusableElementsIn")
    .replace("(container: HTMLElement | null): HTMLElement[]", "(container)")
    .replace("querySelectorAll<HTMLElement>(", "querySelectorAll(");
  return new Function(
    "FOCUSABLE_SELECTOR",
    `${text}\nreturn focusableElementsIn;`,
  )(new Function(`return (${selector[1]});`)());
}

/** The shipped nav-level (event) => { ... } handler, verbatim. */
function shippedHandlerText() {
  const marker = "onKeyDown={(event) => {";
  const start = SOURCE.indexOf(marker);
  assert.notEqual(start, -1, "mobile-nav nav must keep its onKeyDown handler");
  const arrowStart = start + "onKeyDown={".length;
  return balancedSlice(SOURCE, arrowStart, "nav onKeyDown handler");
}

const focusableElementsIn = shippedFocusableElementsIn();
const handlerText = shippedHandlerText();

function makeTarget(doc, id) {
  const target = {
    id,
    focus() {
      doc.activeElement = target;
    },
    hasAttribute: () => false,
    closest: () => null,
    getClientRects: () => [{}],
  };
  return target;
}

function fixture({ open = true, ids = ["first", "middle", "last"] } = {}) {
  const doc = { activeElement: null };
  const trigger = makeTarget(doc, "trigger");
  const targets = ids.map((id) => makeTarget(doc, id));
  const drawer = makeTarget(doc, "drawer");
  drawer.querySelectorAll = () => targets;
  drawer.querySelector = () => null;
  const handler = new Function(
    "open",
    "settingsOpen",
    "writable",
    "drawerRef",
    "triggerRef",
    "focusableElementsIn",
    "document",
    "close",
    "closeSettings",
    `return (${handlerText});`,
  )(
    open,
    false,
    true,
    { current: drawer },
    { current: trigger },
    focusableElementsIn,
    doc,
    () => {},
    () => {},
  );
  const press = (active, shiftKey = false) => {
    doc.activeElement = active;
    const event = {
      key: "Tab",
      shiftKey,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {},
    };
    handler(event);
    return event;
  };
  return { doc, trigger, targets, drawer, press };
}

test("opener leaves the Tab loop while open but stays tabbable when closed", () => {
  assert.match(SOURCE, /tabIndex=\{open \? -1 : undefined\}/, "trigger must drop out of Tab order only while open");
  assert.match(SOURCE, /ref=\{triggerRef\}/, "trigger ref must stay wired for restore-to-opener");
  assert.match(handlerText, /const focusables = focusableElementsIn\(drawerRef\.current\);/, "Tab loop must list drawer controls only");
  assert.doesNotMatch(handlerText, /triggerRef/, "Tab handler must not cycle through the external opener");
  assert.match(handlerText, /if \(focusables\.length === 0\) \{[\s\S]*drawerRef\.current\?\.focus\(/, "empty drawer must fall back to the dialog container");
});

test("Tab wraps from the final drawer control to the first", () => {
  const { doc, targets, press } = fixture();
  const event = press(targets[2]);
  assert.equal(event.defaultPrevented, true);
  assert.equal(doc.activeElement, targets[0]);
});

test("Shift+Tab wraps from the first drawer control to the final", () => {
  const { doc, targets, press } = fixture();
  const event = press(targets[0], true);
  assert.equal(event.defaultPrevented, true);
  assert.equal(doc.activeElement, targets[2]);
});

test("focus starting outside the drawer (on the opener) enters at the pressed edge", () => {
  const { doc, trigger, targets, press } = fixture();
  assert.equal(press(trigger).defaultPrevented, true);
  assert.equal(doc.activeElement, targets[0]);
  assert.equal(press(trigger, true).defaultPrevented, true);
  assert.equal(doc.activeElement, targets[2]);
});

test("interior Tab presses are left to the browser", () => {
  const { doc, targets, press } = fixture();
  for (const shiftKey of [false, true]) {
    const event = press(targets[1], shiftKey);
    assert.equal(event.defaultPrevented, false, `interior Tab (shift=${shiftKey}) must not be intercepted`);
    assert.equal(doc.activeElement, targets[1]);
  }
});

test("closed drawer leaves Tab untouched", () => {
  const { doc, trigger, press } = fixture({ open: false });
  const event = press(trigger);
  assert.equal(event.defaultPrevented, false);
  assert.equal(doc.activeElement, trigger);
});

test("with no focusable drawer controls, Tab keeps focus on the dialog container", () => {
  const { doc, drawer, press } = fixture({ ids: [] });
  for (const shiftKey of [false, true]) {
    const event = press(drawer, shiftKey);
    assert.equal(event.defaultPrevented, true, `empty-drawer Tab (shift=${shiftKey}) must be suppressed`);
    assert.equal(doc.activeElement, drawer);
  }
});
