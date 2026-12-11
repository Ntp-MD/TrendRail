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
const SETTINGS_SOURCE = fs
  .readFileSync(path.join(ROOT, "apps", "web", "components", "live", "settings-links.tsx"), "utf8")
  .replace(/\r\n/g, "\n");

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

/** The shipped shared drawer-link click handler, verbatim. */
const linkHandlerStart = SOURCE.indexOf(
  "const handleNavLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {",
);
assert.notEqual(linkHandlerStart, -1, "mobile-nav must keep its shared handleNavLinkClick handler");
const linkHandlerText = balancedSlice(SOURCE, linkHandlerStart, "handleNavLinkClick");

function shippedNavLinkClick(close, win) {
  const text = linkHandlerText.replace("(event: MouseEvent<HTMLAnchorElement>)", "(event)");
  assert.notEqual(text, linkHandlerText, "handleNavLinkClick signature must be stripped for execution");
  return new Function("close", "window", `${text}\nreturn handleNavLinkClick;`)(close, win);
}

function clickLink({ currentUrl, href = currentUrl, target = "", ...activation }) {
  const closes = [];
  const handler = shippedNavLinkClick(
    (returnFocus) => closes.push(returnFocus),
    { location: { href: currentUrl } },
  );
  const event = {
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    currentTarget: { href, target },
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...activation,
  };
  handler(event);
  return { event, closes };
}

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
    "marketOpen",
    "writable",
    "drawerRef",
    "triggerRef",
    "focusableElementsIn",
    "document",
    "close",
    "closeSettings",
    "closeMarket",
    `return (${handlerText});`,
  )(
    open,
    false,
    false,
    true,
    { current: drawer },
    { current: trigger },
    focusableElementsIn,
    doc,
    () => {},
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

test("exact current URL prevents navigation and closes with opener focus restored", () => {
  const currentUrl = "https://example.test/live/settings?section=profiles#top";
  const { event, closes } = clickLink({ currentUrl });
  assert.equal(event.defaultPrevented, true, "exact match must not navigate");
  assert.deepEqual(closes, [true], "exact match must reuse close(true)");
  assert.match(
    linkHandlerText,
    /event\.currentTarget\.href === window\.location\.href/,
    "comparison must use the resolved anchor URL against the actual current URL",
  );
  assert.doesNotMatch(linkHandlerText, /\bactive\(/, "exact check must not use the broader active-styling predicate");
});

test("changed path, query, or fragment closes without focus restore and allows navigation", () => {
  const currentUrl = "https://example.test/live/settings?section=profiles#top";
  const destinations = [
    "https://example.test/live/items?section=profiles#top",
    "https://example.test/live/settings?section=jobs#top",
    "https://example.test/live/settings?section=profiles#other",
    "https://example.test/live/settings",
    "https://example.test/live/settings?section=profiles",
  ];
  for (const href of destinations) {
    const { event, closes } = clickLink({ currentUrl, href });
    assert.equal(event.defaultPrevented, false, `${href} must navigate`);
    assert.deepEqual(closes, [false], `${href} must reuse close(false)`);
  }
});

test("modified, non-primary, already-prevented, and non-self activations are ignored", () => {
  const currentUrl = "https://example.test/live/settings?section=profiles#top";
  const activations = [
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
    { button: 2 },
    { defaultPrevented: true },
    { target: "_blank" },
  ];
  for (const activation of activations) {
    const { event, closes } = clickLink({ currentUrl, ...activation });
    assert.deepEqual(closes, [], `${JSON.stringify(activation)} must not close the drawer`);
    if (!activation.defaultPrevented) {
      assert.equal(event.defaultPrevented, false, `${JSON.stringify(activation)} must keep default behavior`);
    }
  }
});

test("one shared handler wires every drawer link and the settings callback forwards the event", () => {
  assert.equal(
    (SOURCE.match(/onClick=\{handleNavLinkClick\}/g) ?? []).length,
    8,
    "all main drawer and market-panel links must share handleNavLinkClick",
  );
  assert.match(SOURCE, /mobile-market-links/, "market destinations live in a nested mobile panel");
  assert.match(handlerText, /closeMarket\(\)/, "Escape in the market panel must close the market panel first");
  assert.match(SOURCE, /onNavigate=\{handleNavLinkClick\}/, "settings subview must reuse the same handler");
  assert.doesNotMatch(SOURCE, /onClick=\{\(\) => close\(false\)\}/, "no drawer link may bypass the shared handler");

  assert.match(
    SETTINGS_SOURCE,
    /onNavigate\?: \(event: MouseEvent<HTMLAnchorElement>\) => void;/,
    "SettingsLinks must type onNavigate as receiving the link event",
  );
  const forwards = [...SETTINGS_SOURCE.matchAll(/\(event\) => onNavigate\?\.\(event\)/g)];
  assert.equal(forwards.length, 2, "both SettingsLinks rows must forward the click event");
  const forwarded = [];
  const settingsClick = new Function("onNavigate", `return (${forwards[0][0]});`)((event) =>
    forwarded.push(event),
  );
  const event = { marker: "settings-link" };
  settingsClick(event);
  assert.equal(forwarded[0], event, "settings callback must receive the original link event");

  const desktopClick = new Function("onNavigate", `return (${forwards[0][0]});`)(undefined);
  assert.doesNotThrow(() => desktopClick(event), "desktop SettingsLinks without onNavigate must stay a no-op");
});

test("existing dismissal controls keep their close and focus-restoration paths", () => {
  assert.match(
    SOURCE,
    /mobile-nav-scrim[\s\S]*?onClick=\{\(\) => close\(true\)\}/,
    "scrim must still close and restore opener focus",
  );
  assert.match(
    SOURCE,
    /mobile-nav-back[\s\S]*?onClick=\{closeSettings\}/,
    "Settings Back must still return to the main drawer view",
  );
  assert.match(handlerText, /event\.key === "Escape"/, "Escape handling must stay in the nav handler");
  assert.match(handlerText, /closeSettings\(\)/, "Escape in the settings subview must still use closeSettings");
  assert.match(handlerText, /close\(true\)/, "Escape in the main drawer must still restore opener focus");
});
