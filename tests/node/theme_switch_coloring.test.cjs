// Theme switching and semantic color guardrails: the toggle must update both
// theme hooks, the Tailwind dark variant must follow data-theme, the token
// palette must stay free of dead aliases, and every text/control pair must
// keep WCAG 2.x contrast in both color schemes.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const CSS_DIR = path.join(WEB, "public/assets/css");

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function readCss(name) {
  return fs.readFileSync(path.join(CSS_DIR, name), "utf8");
}

// Return the full text of the first block whose opening brace follows `header`.
// Biome may break comma-separated selectors across lines, so allow flexible
// whitespace within the header and before its opening brace.
function cssBlock(css, header) {
  const selector = header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
  const match = new RegExp(`${selector}\\s*\\{`).exec(css);
  assert.ok(match, `missing ${header} block`);
  const start = match.index;
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  assert.fail(`unterminated ${header} block`);
}

function declarations(block) {
  const tokens = new Map();
  for (const match of block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens.set(match[1], match[2].trim());
  }
  return tokens;
}

function token(tokens, name, scheme) {
  const value = tokens.get(name);
  assert.ok(value, `${scheme} must define ${name}`);
  return value;
}

function rgb(hex, label) {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  assert.ok(match, `${label} must be a six-digit hex color (got ${hex})`);
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function linear(channel) {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

// WCAG 2.x relative luminance and contrast ratio.
function luminance(hex, label) {
  const [r, g, b] = rgb(hex, label);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(foreground, background, label) {
  const a = luminance(foreground, label);
  const b = luminance(background, label);
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

const TEXT_PAIRS = [
  ["--ink", "--surface"],
  ["--ink", "--shell"],
  ["--ink", "--inset"],
  ["--ink", "--popover"],
  ["--sub", "--surface"],
  ["--sub", "--shell"],
  ["--sub", "--inset"],
  ["--sub", "--popover"],
  ["--faint", "--surface"],
  ["--faint", "--shell"],
  ["--faint", "--inset"],
  ["--faint", "--popover"],
  ["--success", "--success-tint"],
  ["--danger", "--danger-tint"],
  ["--warning", "--warning-tint"],
  ["--info", "--info-tint"],
  ["--on-brand", "--brand"],
  ["--brand-ink", "--brand-tint"],
  ["--brand-ink", "--surface"],
];

const CONTROL_PAIRS = [
  ["--control-line", "--surface"],
  ["--control-line", "--canvas"],
  ["--control-line", "--popover"],
];

test("theme toggle writes both the data-theme attribute and the dark class", () => {
  const source = readWeb("components/live/theme-toggle.tsx");
  assert.match(
    source,
    /dataset\.theme\s*=/,
    "theme-toggle.tsx must set document.documentElement.dataset.theme",
  );
  assert.match(
    source,
    /classList\.toggle\(\s*"dark"\s*,/,
    "theme-toggle.tsx must toggle the dark class alongside data-theme",
  );
});

test("globals.css scopes theme selectors to @layer base and maps the dark variant", () => {
  const css = readWeb("app/globals.css");
  const base = cssBlock(css, "@layer base");
  assert.match(base, /(?:^|\n)\s*:root\s*\{/, ":root must live inside @layer base");
  assert.match(
    base,
    /(?:^|\n)\s*\.dark,\s*:root\[data-theme="dark"\]\s*\{/,
    '.dark, :root[data-theme="dark"] must live inside @layer base',
  );

  const variant = /@custom-variant\s+dark\s+([^;]+);/.exec(css);
  assert.ok(variant, "globals.css must declare @custom-variant dark");
  assert.match(
    variant[1],
    /\[data-theme="dark"\]/,
    "@custom-variant dark must match [data-theme=\"dark\"]",
  );
});

test("variables.css and globals.css keep Light and Dark token parity", () => {
  const variables = readCss("variables.css");
  const globals = readWeb("app/globals.css");
  const base = cssBlock(globals, "@layer base");
  const mappings = [
    ["--brand", "--primary"],
    ["--on-brand", "--primary-foreground"],
    ["--surface", "--card"],
    ["--popover", "--popover"],
    ["--shell", "--sidebar"],
    ["--ink", "--foreground"],
  ];
  const expectedBrand = { Light: "#3b4bf5", Dark: "#7c8cff" };

  for (const [scheme, variablesTokens, globalsTokens] of [
    [
      "Light",
      declarations(cssBlock(variables, ":root")),
      declarations(cssBlock(base, ":root")),
    ],
    [
      "Dark",
      declarations(cssBlock(variables, ':root[data-theme="dark"]')),
      declarations(cssBlock(base, '.dark, :root[data-theme="dark"]')),
    ],
  ]) {
    for (const [cssToken, uiToken] of mappings) {
      const cssValue = token(variablesTokens, cssToken, `${scheme} variables.css`).toLowerCase();
      const uiValue = token(globalsTokens, uiToken, `${scheme} globals.css`).toLowerCase();
      assert.equal(
        uiValue,
        cssValue,
        `${scheme} globals.css ${uiToken} must match variables.css ${cssToken} (${cssValue})`,
      );
    }
    assert.equal(
      token(variablesTokens, "--brand", `${scheme} variables.css`).toLowerCase(),
      expectedBrand[scheme],
      `${scheme} --brand must be ${expectedBrand[scheme].toUpperCase()}`,
    );
    assert.equal(
      token(globalsTokens, "--primary", `${scheme} globals.css`).toLowerCase(),
      expectedBrand[scheme],
      `${scheme} --primary must be ${expectedBrand[scheme].toUpperCase()}`,
    );
  }
});

test("variables.css drops retired aliases and keeps WCAG text/control contrast", () => {
  const css = readCss("variables.css");
  for (const retired of ["--ring", "--muted", "--accent"]) {
    assert.doesNotMatch(
      css,
      new RegExp(`(?:^|[\\s;{])${retired}\\s*:`),
      `variables.css must not declare ${retired}`,
    );
  }

  const light = declarations(cssBlock(css, ":root"));
  const dark = declarations(cssBlock(css, ':root[data-theme="dark"]'));

  assert.notEqual(
    dark.get("--surface"),
    dark.get("--canvas"),
    "Dark --surface must differ from --canvas",
  );
  assert.notEqual(
    dark.get("--popover"),
    dark.get("--surface"),
    "Dark --popover must differ from --surface",
  );

  for (const [scheme, tokens] of [
    ["Light", light],
    ["Dark", dark],
  ]) {
    for (const [fg, bg] of TEXT_PAIRS) {
      const foreground = token(tokens, fg, scheme);
      const background = token(tokens, bg, scheme);
      const ratio = contrast(foreground, background, `${scheme} ${fg}`);
      assert.ok(
        ratio >= 4.5,
        `${scheme} ${fg} (${foreground}) on ${bg} (${background}) must reach 4.5:1, got ${ratio.toFixed(2)}:1`,
      );
    }
    for (const [fg, bg] of CONTROL_PAIRS) {
      const foreground = token(tokens, fg, scheme);
      const background = token(tokens, bg, scheme);
      const ratio = contrast(foreground, background, `${scheme} ${fg}`);
      assert.ok(
        ratio >= 3.0,
        `${scheme} ${fg} (${foreground}) on ${bg} (${background}) must reach 3.0:1, got ${ratio.toFixed(2)}:1`,
      );
    }
  }
});

test("source icons and charts use the resolved source color tokens", () => {
  const icon = readWeb("components/live/source-icon.tsx");
  assert.match(
    icon,
    /var\(--src-tiktok\b/,
    "source-icon.tsx must paint TikTok with --src-tiktok",
  );
  assert.doesNotMatch(
    icon,
    /--src-tiktok-fg/,
    "source-icon.tsx must not reference the retired --src-tiktok-fg token",
  );

  const charts = readWeb("components/live/charts.tsx");
  assert.doesNotMatch(
    charts,
    /--accent\b/,
    "charts.tsx must not reference the retired --accent token",
  );
});
