// Architecture guardrails: cascade layers, --z-layer-* tokens, zero !important,
// parent-owns-gap flex layout, scoped-CSS hygiene, semantic HTML, and no static inline styles.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const CSS_DIR = path.join(WEB, "public/assets/css");

function readCss(name) {
  return fs.readFileSync(path.join(CSS_DIR, name), "utf8");
}

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function tsxFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return tsxFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

test("variables.css defines semantic --gap-* and --z-layer-* tokens", () => {
  const vars = readCss("variables.css");
  for (const name of ["--gap-page", "--gap-card", "--gap-group", "--gap-field"]) {
    assert.match(vars, new RegExp(`${name}:var\\(--space-`), `missing ${name} token`);
  }
  for (const name of [
    "--z-layer-table",
    "--z-layer-nav",
    "--z-layer-popover",
    "--z-layer-dropdown",
    "--z-layer-menu",
    "--z-layer-toast",
    "--z-layer-floating",
    "--z-layer-overlay",
    "--z-layer-modal",
    "--z-layer-alert",
  ]) {
    assert.match(vars, new RegExp(`${name}:\\d+;`), `missing ${name} token`);
  }
});

test("cascade layer order and per-stylesheet @layer wrappers are intact", () => {
  const base = readCss("base.css");
  assert.match(base, /@layer reset,\s*components,\s*layout,\s*scoped;/);
  assert.match(base, /@layer reset\s*\{/);
  assert.match(base, /\[hidden\]\s*\{\s*display:\s*none;\s*\}/);

  assert.match(readCss("component.css"), /@layer components\s*\{/);
  assert.match(readCss("component.css"), /@layer layout\s*\{/);
  assert.match(readCss("cookie.css"), /@layer components\s*\{/);
  assert.match(readCss("layout.css"), /@layer layout\s*\{/);

  for (const scoped of [
    "layout-items.css",
    "layout-analysis.css",
    "layout-overview.css",
    "layout-workspace.css",
    "login.css",
    "legal.css",
    "demo.css",
    "summary.css",
    "user-menu.css",
  ]) {
    assert.match(readCss(scoped), /@layer scoped\s*\{/, `${scoped} must use @layer scoped`);
  }
});

test("zero !important and zero hardcoded numeric z-index across all CSS assets", () => {
  const cssFiles = fs.readdirSync(CSS_DIR).filter((name) => name.endsWith(".css"));
  for (const name of cssFiles) {
    const css = readCss(name);
    assert.doesNotMatch(css, /!important/i, `${name} must not use !important`);
    const zMatches = [...css.matchAll(/z-index\s*:\s*([^;}\n]+)/g)];
    for (const m of zMatches) {
      assert.match(
        m[1].trim(),
        /var\(--z-layer-/,
        `${name} z-index must use --z-layer-* token (got: ${m[1].trim()})`,
      );
    }
  }
});

test("scoped stylesheets never redefine top-level shared semantic classes", () => {
  const sharedClasses = [
    ".card",
    ".card-head",
    ".tbl-head",
    ".btn",
    ".compact-disclosure",
    ".record",
    ".empty",
    ".pill",
    ".chip",
    ".notice",
    ".topbar",
    ".page",
  ];
  for (const name of [
    "layout-items.css",
    "layout-analysis.css",
    "layout-overview.css",
    "layout-workspace.css",
    "login.css",
    "legal.css",
    "demo.css",
    "summary.css",
    "user-menu.css",
  ]) {
    const lines = readCss(name).split("\n");
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      for (const cls of sharedClasses) {
        const escaped = cls.replace(".", "\\.");
        assert.doesNotMatch(
          trimmed,
          new RegExp(`^${escaped}(?:\\b|\\[|:|\\s|,)`),
          `${name}:${index + 1} redefines top-level shared class ${cls}: ${trimmed}`,
        );
      }
    });
  }
});

test("HTML tag reset and flex/gap primitives eliminate per-page outer margin hacks", () => {
  const base = readCss("base.css");
  assert.match(
    base,
    /h1,h2,h3,h4,h5,h6,p,ul,ol,dl,dd,figure,blockquote,pre,form\{\s*margin:0;\s*\}/,
  );

  const component = readCss("component.css");
  for (const primitive of [
    ".stack",
    ".cluster",
    ".action-row",
    ".field-stack",
    ".fieldset-stack",
    ".fieldset-contents",
    ".notice",
    ".notice-ok",
    ".notice-error",
  ]) {
    assert.ok(component.includes(`${primitive}`), `component.css missing ${primitive}`);
  }

  const layout = readCss("layout.css");
  assert.match(
    layout,
    /\.card-section\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;[^}]*gap:\s*var\(--gap-card\);/,
  );
  for (const legacyMarginPattern of [
    /#page-settings\s*>\s*\.card\s*\{\s*margin-bottom:/,
    /#page-ideas\s*>\s*\.card\s*\{\s*margin-bottom:/,
    /#page-plan\s*>\s*\.plan-card\s*\{\s*margin-bottom:/,
    /\.main\s*>\s*\.card\s*\+\s*\.card\s*\{/,
  ]) {
    assert.doesNotMatch(layout, legacyMarginPattern);
  }

  const analysis = readCss("layout-analysis.css");
  assert.match(analysis, /\.analysis-tabs-wrap\s*\{/);
  assert.match(
    analysis,
    /\.analysis-output\s+\.output-disclosure\s*\{[^}]*padding:\s*0\s+var\(--space-3\);/,
  );
});

test("TSX uses semantic landmarks, unbroken heading levels, explicit button types, and zero static inline styles", () => {
  const shellLayout = readWeb("app/live/(shell)/layout.tsx");
  assert.match(shellLayout, /<header className="topbar">/);
  assert.doesNotMatch(shellLayout, /<div className="topbar">/);

  const workbench = readWeb("components/live/workbench.tsx");
  assert.match(workbench, /<h3 id="library-title">/);
  assert.match(workbench, /<h3 id="canvas-title">/);
  assert.match(workbench, /<h3 id="output-title">/);
  assert.equal((workbench.match(/className="analysis-tab"/g) ?? []).length, 2);

  const files = [
    ...tsxFiles(path.join(WEB, "app")),
    ...tsxFiles(path.join(WEB, "components")),
  ];
  for (const file of files) {
    const rel = path.relative(WEB, file).replace(/\\/g, "/");
    const src = fs.readFileSync(file, "utf8");

    for (const match of src.matchAll(/<button\b([^>]*)>/g)) {
      const attrs = match[1];
      if (!attrs.includes("type=") && !attrs.includes("...")) {
        assert.fail(`${rel} has <button> without explicit type= attribute`);
      }
    }

    for (const match of src.matchAll(/style=\{\{([\s\S]*?)\}\}/g)) {
      const body = match[1];
      assert.doesNotMatch(
        body,
        /\b(margin|padding|gap|whiteSpace|display|border(?:Top|Bottom|Left|Right)?)\s*:/,
        `${rel} has static layout/spacing inline style: {{${body.trim()}}}`,
      );
    }
  }
});

function parseCssContexts(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const stack = [];
  let buf = "";
  const mediaCounts = new Map();
  const seenSelectors = new Set();
  const dupSelectors = [];
  const normMedia = (h) =>
    h
      .replace(/\s+/g, " ")
      .replace(/@(\w+)\s*\(/g, "@$1 (")
      .replace(/\)\s*and\s*\(/g, ") and (")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .replace(/:\s*/g, ": ");
  const normSel = (s) => {
    const parts = [];
    let cur = "";
    let d = 0;
    for (const ch of s) {
      if (ch === "(") d += 1;
      else if (ch === ")") d = Math.max(0, d - 1);
      if (ch === "," && d === 0) {
        parts.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    parts.push(cur);
    return parts.map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean).join(", ");
  };

  let quote = null;
  let paren = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (quote) {
      buf += ch;
      if (ch === "\\" && i + 1 < clean.length) {
        i += 1;
        buf += clean[i];
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
    } else if (ch === "(") {
      paren += 1;
      buf += ch;
    } else if (ch === ")") {
      paren = Math.max(0, paren - 1);
      buf += ch;
    } else if (ch === "{" && paren === 0) {
      const hdr = buf.replace(/\s+/g, " ").trim();
      buf = "";
      if (hdr.startsWith("@media") || hdr.startsWith("@supports")) {
        const layer = stack.find((h) => h.startsWith("@layer")) ?? "";
        const key = `${layer}|${normMedia(hdr)}`;
        mediaCounts.set(key, (mediaCounts.get(key) ?? 0) + 1);
      }
      stack.push(hdr);
    } else if (ch === "}" && paren === 0) {
      const hdr = stack.pop();
      if (hdr && !hdr.startsWith("@")) {
        const layer = stack.find((h) => h.startsWith("@layer")) ?? "";
        const ctx = stack
          .filter((h) => !h.startsWith("@layer"))
          .map((h) => (h.startsWith("@media") || h.startsWith("@supports") ? normMedia(h) : h))
          .join(" | ");
        if (!ctx.startsWith("@keyframes")) {
          const fullKey = `${layer}||${ctx}||${normSel(hdr)}`;
          if (seenSelectors.has(fullKey)) dupSelectors.push(fullKey);
          seenSelectors.add(fullKey);
        }
      }
      buf = "";
    } else if (ch === ";" && paren === 0 && stack.every((h) => h.startsWith("@layer") || !h)) {
      buf = "";
    } else {
      buf += ch;
    }
  }
  const dupMedia = [...mediaCounts.entries()].filter(([, n]) => n > 1).map(([k]) => k);
  return { dupMedia, dupSelectors };
}

test("CSS stylesheets stay consolidated: zero duplicate @media/selectors and total line budget <= 5600", () => {
  const cssFiles = fs.readdirSync(CSS_DIR).filter((name) => name.endsWith(".css"));
  let totalLines = 0;
  for (const name of cssFiles) {
    const css = readCss(name);
    totalLines += css.split("\n").length - (css.endsWith("\n") ? 1 : 0);
    const { dupMedia, dupSelectors } = parseCssContexts(css);
    assert.deepEqual(dupMedia, [], `${name} has duplicate @media blocks: ${dupMedia.join(", ")}`);
    assert.deepEqual(
      dupSelectors,
      [],
      `${name} has duplicate exact selectors: ${dupSelectors.join(", ")}`,
    );
  }
  assert.ok(
    totalLines <= 5600,
    `total CSS lines (${totalLines}) exceeded tight consolidated budget of 5600`,
  );
});

test("CSS is borderless and every padding rule stays symmetric", () => {
  const cssFiles = fs.readdirSync(CSS_DIR).filter((name) => name.endsWith(".css"));
  const allowedBorder = [
    "*, *::before, *::after { box-sizing: border-box; border: 0; }",
    ":focus-visible { outline: none; box-shadow: var(--ring); }",
  ];
  const paddingSide = /^\s*padding-(top|right|bottom|left|block-start|block-end|inline-start|inline-end)\s*:/;
  const shorthand = /^\s*padding\s*:\s*([^;{}]+);/;
  const declarations = /(?:^|[;{])\s*(border(?:-[a-z]+)?|outline(?:-[a-z]+)?)\s*:/g;
  const splitPadding = (value) => {
    const parts = [];
    let current = "";
    let depth = 0;
    for (const ch of value) {
      if (ch === "(") depth += 1;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      if (/\s/.test(ch) && depth === 0) {
        if (current) parts.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    if (current) parts.push(current);
    return parts;
  };

  for (const name of cssFiles) {
    const lines = readCss(name).split("\n");
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      if (allowedBorder.includes(trimmed)) return;
      for (const match of line.matchAll(declarations)) {
        const property = match[1];
        if (/^border-(radius|collapse|spacing)$/.test(property)) continue;
        assert.fail(`${name}:${index + 1} must not use border/outline: ${trimmed}`);
      }
      if (paddingSide.test(line)) {
        assert.fail(`${name}:${index + 1} must not use one-sided padding: ${trimmed}`);
      }
      const padding = shorthand.exec(line);
      if (!padding) return;
      const value = padding[1].trim();
      if (value.includes("(")) return;
      const parts = splitPadding(value);
      if (parts.length === 3) {
        assert.fail(`${name}:${index + 1} must not use 3-value padding: ${trimmed}`);
      }
      if (parts.length === 4 && (parts[0] !== parts[2] || parts[1] !== parts[3])) {
        assert.fail(`${name}:${index + 1} must keep padding symmetric by axis: ${trimmed}`);
      }
    });
  }
});
