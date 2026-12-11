// UI craft regression suite: Thai rhythm, shared surface padding, swap/toggle
// affordances, floating disclosures, table overflow fades, shell i18n wiring,
// reduced-motion guards, mobile input ergonomics, and image alt text.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");
const CSS = path.join(WEB, "public", "assets", "css");

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function readCss(name) {
  return fs.readFileSync(path.join(CSS, name), "utf8");
}

/** Find the first rule whose comma-separated selector list contains `selector`. */
function ruleBody(source, selector) {
  const rule = /(?:^|\n)[ \t]*([^\n@{}][^{}\n]*)\{([^{}]*)\}/g;
  for (const match of source.matchAll(rule)) {
    const selectors = match[1].split(",").map((part) => part.trim());
    if (selectors.includes(selector)) return match[2];
  }
  return null;
}

/** Return the contents of the first CSS block whose header matches `header`. */
function cssBlock(source, header) {
  const start = source.indexOf(header);
  if (start < 0) return null;
  const open = source.indexOf("{", start + header.length);
  if (open < 0) return null;
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  return null;
}

/** Recursively collect files whose names end with `extension`. */
function walkFiles(dir, extension) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkFiles(file, extension);
    return entry.name.endsWith(extension) ? [file] : [];
  });
}

const TSX_ROOTS = ["app", "components"].map((dir) => path.join(WEB, dir));

function tsxFiles() {
  return TSX_ROOTS.flatMap((root) => walkFiles(root, ".tsx")).map((file) => ({
    file: path.relative(ROOT, file).replaceAll("\\", "/"),
    source: fs.readFileSync(file, "utf8"),
  }));
}

/** Return every opening JSX tag named `name`, including multiline props and nested braces. */
function jsxTags(source, name) {
  const tags = [];
  for (const match of source.matchAll(new RegExp(`<${name}\\b`, "g"))) {
    let depth = 0;
    let quote = null;
    for (let index = match.index + match[0].length; index < source.length; index += 1) {
      const char = source[index];
      if (quote) {
        if (char === quote && source[index - 1] !== "\\") quote = null;
      } else if (char === '"' || char === "'" || char === "`") {
        quote = char;
      } else if (char === "{") {
        depth += 1;
      } else if (char === "}") {
        depth -= 1;
      } else if (char === ">" && depth === 0) {
        tags.push(source.slice(match.index, index + 1));
        break;
      }
    }
  }
  return tags;
}

/** Return the text inside the braces starting at `open`, honoring nested braces and strings. */
function bracedContent(source, open) {
  let depth = 0;
  let quote = null;
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote && source[index - 1] !== "\\") quote = null;
    } else if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  return "";
}

test("Thai root raises tight line-height to 1.4", () => {
  const variables = readCss("variables.css");
  const block = /:root:lang\(th\)\s*\{([^}]*)\}/.exec(variables);
  assert.ok(block, "variables.css must scope Thai typography under :root:lang(th)");
  assert.match(block[1], /--lh-tight:\s*1\.4\s*;/, "Thai :root:lang(th) must set --lh-tight: 1.4");
});

test("shared surface classes use one uniform spacing token for padding", () => {
  const targets = [
    ["component.css", ".notice"],
    ["component.css", ".status"],
    ["component.css", ".record"],
    ["component.css", ".empty"],
    ["component.css", ".cookie-notice"],
    ["layout.css", ".mobile-nav-drawer"],
    ["layout.css", ".src-picker"],
  ];
  for (const [file, selector] of targets) {
    const body = ruleBody(readCss(file), selector);
    assert.ok(body, `${file} must define ${selector}`);
    const padding = /(?:^|\n)\s*padding\s*:\s*([^;]+);/.exec(body);
    assert.ok(padding, `${selector} in ${file} must declare padding`);
    assert.match(
      padding[1].trim(),
      /^var\(--space-[a-z0-9-]+\)$/,
      `${selector} in ${file} must use one uniform spacing token, got "${padding[1].trim()}"`,
    );
  }
});

test("submit stack, icon swap and sticky table headers keep their polish primitives", () => {
  const component = readCss("component.css");
  const stack = ruleBody(component, ".btn-submit-stack");
  assert.ok(stack, "component.css must define .btn-submit-stack");
  assert.match(stack, /display:\s*inline-grid/);
  assert.match(stack, /place-items:\s*center/);

  assert.match(
    component,
    /\.icon-swap\[data-state="on"\] \.icon-a\s*\{[^}]*opacity:\s*0/,
    "the on-state must fade the primary swap icon out",
  );
  assert.match(
    component,
    /\.icon-swap\[data-state="on"\] \.icon-b\s*\{[^}]*opacity:\s*1/,
    "the on-state must fade the alternate swap icon in",
  );

  const header = ruleBody(component, ".tbl-scroll th");
  assert.ok(header, "component.css must style .tbl-scroll th");
  assert.match(header, /position:\s*sticky/);
  assert.match(header, /top:\s*0/);
});

test("dismissible details position floating panels with --pop tokens", () => {
  const details = readWeb("components/live/dismissible-details.tsx");
  for (const token of ["--pop-x", "--pop-y", "--pop-max-h"]) {
    assert.ok(
      details.includes(`setProperty("${token}"`),
      `DismissibleDetails must set ${token} on the floating panel`,
    );
  }
  assert.match(
    details,
    /dataset\.floating = "true"/,
    "DismissibleDetails must mark a placed panel with data-floating",
  );

  for (const file of ["layout.css", "scoped.css"]) {
    const source = readCss(file);
    const start = source.indexOf('[data-floating="true"]');
    assert.ok(start >= 0, `${file} must style floating panels`);
    const end = source.indexOf("}", start);
    const block = source.slice(start, end);
    const topAuto = block.indexOf("top: auto");
    const inset = block.indexOf("inset-block-start: var(--pop-y)");
    assert.ok(topAuto >= 0, `${file} floating panels must reset top to auto`);
    assert.ok(inset >= 0, `${file} floating panels must use inset-block-start: var(--pop-y)`);
    assert.ok(topAuto < inset, `${file} must reset top: auto before applying --pop-y`);
  }
});

test("filter, mobile nav and sidebar controls expose stateful affordances", () => {
  const filters = readWeb("components/live/filter-disclosure.tsx");
  assert.match(filters, /activeCount = 0/);
  assert.match(filters, /activeCount > 0/);
  assert.match(filters, /pill pill-new/);

  const mobile = readWeb("components/live/mobile-nav.tsx");
  assert.match(mobile, /event\.key !== "Tab"/);
  assert.match(mobile, /event\.shiftKey && \(active === first \|\| !activeInside\)/);
  assert.match(mobile, /last\.focus\(\)/);
  assert.match(mobile, /first\.focus\(\)/);
  assert.match(mobile, /className="icon-swap"/);
  assert.match(mobile, /data-state=\{open \? "on" : "off"\}/);

  const toggle = readWeb("components/live/sidebar-toggle.tsx");
  assert.match(toggle, /lang === "th"/);
  assert.match(toggle, /"ซ่อนแถบข้าง"/);
  assert.match(toggle, /"แสดงแถบข้าง"/);
  assert.match(toggle, /aria-expanded=\{expanded\}/);
  assert.match(toggle, /title=\{label\}/);
  assert.match(toggle, /aria-label=\{label\}/);
  assert.match(toggle, /className="icon-swap"/);
  assert.match(toggle, /data-state=\{expanded \? "off" : "on"\}/);
});

test("integration switches update optimistically and confirm with is-confirmed", () => {
  const setup = readWeb("components/live/integration-setup.tsx");
  assert.match(setup, /const \[optimisticEnabled, setOptimisticEnabled\]/);
  assert.match(setup, /setOptimisticEnabled\(next\)/);
  assert.match(setup, /setOptimisticEnabled\(null\)/);
  assert.match(setup, /is-confirmed/);
});

test("user menu and settings links route copy through the i18n helpers", () => {
  const menu = readWeb("components/live/user-menu.tsx");
  assert.match(menu, /const t = useT\(\)/);
  for (const key of ['t("รายละเอียดบัญชี")', 't("ตั้งค่า")', 't("ออกจากระบบ")']) {
    assert.ok(menu.includes(key), `UserMenu must translate ${key}`);
  }

  const links = readWeb("components/live/settings-links.tsx");
  assert.match(links, /import \{ tr \} from "@\/lib\/i18n"/);
  assert.ok(links.includes('tr(lang, "ทั้งหมด")'));
  assert.ok(links.includes("tr(lang, item.label)"));
});

test("TableScrollFade tracks every horizontal scroller with observers and passive scroll", () => {
  const fade = readWeb("components/live/table-scroll-fade.tsx");
  assert.match(fade, /^"use client";/m);
  assert.match(fade, /TARGET_SELECTOR = "\.tbl-scroll, \.scroll-fade-x"/);
  assert.match(fade, /new ResizeObserver/);
  assert.match(fade, /new MutationObserver/);
  assert.match(fade, /\.observe\(document\.body/);
  assert.match(fade, /passive:\s*true/);
  assert.match(fade, /removeEventListener\("scroll"/);
  assert.match(fade, /EDGE_THRESHOLD = 2/);
  assert.match(fade, /element\.scrollLeft/);
  assert.match(fade, /element\.scrollWidth - element\.clientWidth/);
  for (const state of ["none", "start", "end", "both"]) {
    assert.ok(fade.includes(`"${state}"`), `TableScrollFade must emit data-fade="${state}"`);
  }
  assert.match(fade, /setAttribute\("data-fade"/);
  assert.match(fade, /removeAttribute\("data-fade"\)/);
  assert.match(fade, /mutationObserver\.disconnect\(\)/);
  assert.match(fade, /resizeObserver\.disconnect\(\)/);
  assert.match(fade, /return null;/);
});

test("shell mounts TableScrollFade beside the toast host and localizes workspace access", () => {
  const layout = readWeb("app/live/(shell)/layout.tsx");
  assert.match(
    layout,
    /import \{ TableScrollFade \} from "@\/components\/live\/table-scroll-fade"/,
  );
  assert.match(layout, /<TableScrollFade \/>/);

  const toast = layout.indexOf("<ToastHost toast={toast} />");
  const fade = layout.indexOf("<TableScrollFade />");
  assert.ok(toast >= 0, "shell must render the toast host");
  assert.ok(fade > toast && fade - toast < 200, "TableScrollFade must mount beside ToastHost");

  assert.doesNotMatch(layout, /No workspace access/);
  assert.match(layout, /title=\{tr\(lang, "ไม่มีสิทธิ์เข้าถึงพื้นที่ทำงาน"\)\}/);
  assert.match(layout, /\{tr\(lang, "ไม่มีสิทธิ์เข้าถึงพื้นที่ทำงาน"\)\}/);
});

test("shared stylesheets define reduced-motion guards", () => {
  for (const file of ["base.css", "component.css", "layout.css"]) {
    const block = cssBlock(readCss(file), "@media (prefers-reduced-motion: reduce)");
    assert.ok(block, `${file} must declare @media (prefers-reduced-motion: reduce)`);
    assert.match(block, /animation(?:-duration)?\s*:/, `${file} must suppress animation`);
    assert.match(block, /transition(?:-duration)?\s*:/, `${file} must suppress transitions`);
  }
});

test("mobile inputs stay 16px and paste handlers never block pasting", () => {
  const componentMobile = cssBlock(readCss("component.css"), "@media (max-width: 1023px)");
  assert.ok(componentMobile, "component.css must keep its mobile breakpoint");
  assert.match(
    componentMobile,
    /(?:input|select|textarea)[^{}]*\{[^}]*font-size:\s*16px/,
    "component.css mobile text controls must keep font-size: 16px",
  );

  const layoutMobile = cssBlock(readCss("layout.css"), "@media (max-width: 1023px)");
  assert.ok(layoutMobile, "layout.css must keep its mobile breakpoint");
  assert.match(
    layoutMobile,
    /\.workspace-search input[^{}]*\{[^}]*font-size:\s*16px/,
    "layout.css workspace search must keep font-size: 16px on mobile",
  );

  for (const { file, source } of tsxFiles()) {
    for (const match of source.matchAll(/\bonPaste\s*=\s*\{/g)) {
      const handler = bracedContent(source, match.index + match[0].length - 1);
      assert.doesNotMatch(
        handler,
        /\bpreventDefault\s*\(/,
        `${file} must not block pasting from an onPaste handler`,
      );
    }
  }
});

test("scroll surfaces contain overscroll and metrics keep tabular numerals", () => {
  for (const file of ["component.css", "layout.css", "scoped.css"]) {
    assert.match(
      readCss(file),
      /overscroll-behavior(?:-(?:inline|block))?:\s*contain\b/,
      `${file} must contain overscroll in its scroll surfaces`,
    );
  }

  const component = readCss("component.css");
  for (const selector of [".tnum", ".col-metric"]) {
    const body = ruleBody(component, selector);
    assert.ok(body, `component.css must define ${selector}`);
    assert.match(
      body,
      /font-variant-numeric:\s*tabular-nums\b/,
      `${selector} must keep tabular-nums metrics`,
    );
  }
});

test("lead-studio pending copy names checking relevant information, not running tools", () => {
  const leadStudio = readWeb("components/live/lead-studio.tsx");
  assert.ok(
    leadStudio.includes("Raily กำลังตรวจข้อมูลที่เกี่ยวข้อง…"),
    "Thai pending copy must say Raily is checking relevant information",
  );
  assert.ok(
    leadStudio.includes("Raily is checking relevant information…"),
    "English pending copy must say Raily is checking relevant information",
  );
  assert.doesNotMatch(leadStudio, /กำลังคิดและเรียกเครื่องมือ/);
  assert.doesNotMatch(leadStudio, /เรียกเครื่องมือ/);
  assert.doesNotMatch(leadStudio, /thinking and running tools/);
  assert.doesNotMatch(leadStudio, /running tools/);
});

test("every img element declares alt text", () => {
  for (const { file, source } of tsxFiles()) {
    for (const tag of jsxTags(source, "img")) {
      assert.match(tag, /\salt\s*=/, `${file} must declare alt on <img>: ${tag.split("\n")[0]}`);
    }
  }
});
