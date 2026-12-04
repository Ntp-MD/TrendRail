// AGENTS.md UI & CSS architecture guardrails: root-mounted global stylesheets,
// cascade layers, z-index tokens, zero !important, parent-owned gap/margin reset,
// symmetric padding, semantic HTML, and consolidated CSS without legacy design locks.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const APP = path.join(WEB, "app");
const CSS_DIR = path.join(WEB, "public/assets/css");

function cssFiles() {
  return fs.readdirSync(CSS_DIR).filter((name) => name.endsWith(".css"));
}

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

function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function parseCssStructure(css) {
  const clean = stripComments(css);
  const stack = [];
  let buf = "";
  const mediaCounts = new Map();
  const seenSelectors = new Set();
  const dupSelectors = [];
  const topLevelOutsideLayer = [];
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
      if (
        stack.length === 0 &&
        hdr &&
        !hdr.startsWith("@layer") &&
        hdr !== ":root" &&
        !hdr.startsWith("@font-face")
      ) {
        topLevelOutsideLayer.push(hdr);
      }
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
  return { dupMedia, dupSelectors, topLevelOutsideLayer };
}

test("shared stylesheets stay mounted in the root layout only, never in nested routes", () => {
  const rootLayoutPath = path.join(APP, "layout.tsx");
  const rootLayout = fs.readFileSync(rootLayoutPath, "utf8");
  const rootHrefs = [...rootLayout.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert.ok(rootHrefs.length > 0, "root layout must mount shared stylesheets");

  const sharedStylesheets = new Set(rootHrefs);
  for (const name of cssFiles()) {
    const css = readCss(name);
    if (/@layer\s+(reset|components|layout)\b/.test(css)) {
      sharedStylesheets.add(`/assets/css/${name}`);
    }
  }

  for (const file of tsxFiles(APP)) {
    if (path.resolve(file) === path.resolve(rootLayoutPath)) continue;
    const source = fs.readFileSync(file, "utf8");
    const rel = path.relative(APP, file).replace(/\\/g, "/");
    for (const href of sharedStylesheets) {
      assert.ok(
        !source.includes(`href="${href}"`),
        `${rel} must not mount shared stylesheet ${href}`,
      );
    }
  }
});

test("cascade layer order and @layer wrappers follow reset, components, layout, scoped", () => {
  const allCss = cssFiles().map((name) => ({ name, css: readCss(name) }));
  const orderDeclared = allCss.some(({ css }) =>
    /@layer\s+reset,\s*components,\s*layout,\s*scoped;/.test(css),
  );
  assert.ok(orderDeclared, "a shared stylesheet must declare @layer reset, components, layout, scoped;");

  const allowedUnlayered = new Set([
    "[hidden]",
    "details:not([open]) > :not(summary)",
    "@media (prefers-reduced-motion: reduce)",
    "@media print",
  ]);

  for (const { name, css } of allCss) {
    for (const match of css.matchAll(/@layer\s+([a-z0-9_-]+)/gi)) {
      assert.match(
        match[1],
        /^(reset|components|layout|scoped)$/,
        `${name} uses unexpected cascade layer "${match[1]}"`,
      );
    }
    const { topLevelOutsideLayer } = parseCssStructure(css);
    const unexpected = topLevelOutsideLayer.filter((hdr) => !allowedUnlayered.has(hdr));
    assert.deepEqual(
      unexpected,
      [],
      `${name} has rules outside @layer: ${unexpected.join(", ")}`,
    );
  }
});

test("zero !important and zero hardcoded numeric z-index across all CSS assets", () => {
  for (const name of cssFiles()) {
    const css = stripComments(readCss(name));
    assert.doesNotMatch(css, /!important/i, `${name} must not use !important`);
    for (const m of css.matchAll(/z-index\s*:\s*([^;}\n]+)/g)) {
      const value = m[1].trim();
      assert.match(
        value,
        /var\(--|^(?:auto|inherit|initial|unset|revert(?:-layer)?)$/,
        `${name} z-index must use a CSS custom property token (got: ${value})`,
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
  for (const name of cssFiles()) {
    const css = readCss(name);
    if (!/@layer\s+scoped\b/.test(css)) continue;
    const lines = css.split("\n");
    lines.forEach((line, index) => {
      const trimmed = line.trim();
      for (const cls of sharedClasses) {
        const escaped = cls.replace(".", "\\.");
        assert.doesNotMatch(
          trimmed,
          new RegExp(`^${escaped}(?:[:\\[,\\s{]|$)`),
          `${name}:${index + 1} redefines top-level shared class ${cls}: ${trimmed}`,
        );
      }
    });
  }
});

test("reset layer normalizes default browser element margins for parent-owned spacing", () => {
  const resetStyles = cssFiles()
    .map((name) => readCss(name))
    .filter((css) => /@layer\s+reset\b/.test(css));
  assert.ok(resetStyles.length > 0, "at least one stylesheet must define @layer reset");
  const hasMarginReset = resetStyles.some((css) =>
    /h1[\s\S]*?p[\s\S]*?\{[^}]*margin:\s*0\s*;/.test(css),
  );
  assert.ok(hasMarginReset, "@layer reset must normalize default heading/element margins to 0");
});

test("TSX uses semantic landmarks, explicit button types, and zero static inline styles", () => {
  const shellLayout = readWeb("app/live/(shell)/layout.tsx");
  assert.match(shellLayout, /<header\b/);
  assert.match(shellLayout, /<main\b/);
  assert.doesNotMatch(shellLayout, /<div className="topbar">/);

  const files = [...tsxFiles(APP), ...tsxFiles(path.join(WEB, "components"))];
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

test("CSS stylesheets stay consolidated with zero duplicate @media or duplicate selectors", () => {
  for (const name of cssFiles()) {
    const { dupMedia, dupSelectors } = parseCssStructure(readCss(name));
    assert.deepEqual(dupMedia, [], `${name} has duplicate @media blocks: ${dupMedia.join(", ")}`);
    assert.deepEqual(
      dupSelectors,
      [],
      `${name} has duplicate exact selectors: ${dupSelectors.join(", ")}`,
    );
  }
});

test("every padding rule stays symmetric (uniform or axis-paired)", () => {
  const paddingSide =
    /^\s*padding-(top|right|bottom|left|block-start|block-end|inline-start|inline-end)\s*:/;
  const shorthand = /^\s*padding\s*:\s*([^;{}]+);/;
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

  for (const name of cssFiles()) {
    const lines = readCss(name).split("\n");
    lines.forEach((line, index) => {
      const trimmed = line.trim();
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
