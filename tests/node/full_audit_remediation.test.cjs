// Full audit remediation regression suite. Reads the shipped sources directly
// and executes the pure helpers that can run without a TypeScript toolchain.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");
const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", ".git", "coverage"]);
const SOURCE_EXTS = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs"]);

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function webPath(rel) {
  return path.join(WEB, rel);
}

function readFirst(candidates) {
  for (const rel of candidates) {
    if (fs.existsSync(webPath(rel))) return { rel, source: readWeb(rel) };
  }
  assert.fail(`Missing source file; tried ${candidates.join(", ")}`);
}

function sourceFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") && entry.name !== ".well-known") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...sourceFiles(full));
      continue;
    }
    if (SOURCE_EXTS.has(path.extname(entry.name))) files.push(full);
  }
  return files;
}

function findDefinition(name) {
  const definition = new RegExp(
    `(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b|(?:export\\s+)?(?:const|let|var)\\s+${name}\\b`,
  );
  for (const file of sourceFiles(WEB)) {
    const source = fs.readFileSync(file, "utf8");
    if (definition.test(source)) {
      return { rel: path.relative(WEB, file).replace(/\\/g, "/"), source };
    }
  }
  assert.fail(`Could not locate the ${name} definition under apps/web`);
}

function findFileNamed(name) {
  const file = sourceFiles(WEB).find((candidate) => path.basename(candidate) === name);
  assert.ok(file, `Could not locate ${name} under apps/web`);
  return fs.readFileSync(file, "utf8");
}

function extractFunction(source, name) {
  const declaration = new RegExp(
    `^(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\s*\\([\\s\\S]*?^}`,
    "m",
  );
  const match = declaration.exec(source);
  return match ? match[0] : null;
}

/** Strip the small amount of TypeScript syntax around a function signature. */
function evaluateFunction(source, name) {
  const extracted = extractFunction(source, name);
  if (!extracted) return null;
  const brace = extracted.indexOf("{");
  let signature = extracted.slice(0, brace);
  signature = signature
    .replace(/^export\s+/, "")
    .replace(/\?\s*(?=[,):])/g, "")
    .replace(
      /:\s*[A-Za-z_$][\w$]*(?:<[^>]*>)?(?:\s*\|\s*[A-Za-z_$][\w$]*)*(?:\[\])?(?=\s*[,)])/g,
      "",
    )
    .replace(/\)\s*:\s*[^{]+$/, ")");
  try {
    return new Function(`return (${signature}${extracted.slice(brace)});`)();
  } catch {
    return null;
  }
}

function fieldsNear(source, first, second, distance = 900) {
  const lower = source.toLowerCase();
  const a = lower.indexOf(first.toLowerCase());
  if (a < 0) return false;
  let b = lower.indexOf(second.toLowerCase());
  while (b >= 0) {
    if (Math.abs(a - b) <= distance) return true;
    b = lower.indexOf(second.toLowerCase(), b + 1);
  }
  return false;
}

test("LineChart draws one scored item as a dot and keeps inline styles out", () => {
  const source = readWeb("components/live/charts.tsx");
  const start = source.indexOf("export function LineChart");
  assert.ok(start >= 0, "charts.tsx must export LineChart");
  const chart = source.slice(start);

  assert.match(chart, /lang = "en"[^)]*:\s*\{[^}]*lang\?: Lang/);
  assert.match(chart, /scored\.length === 1[\s\S]{0,220}<circle[^>]*className="chart-dot"/);
  assert.match(chart, /\{scored\.length >= 2 && \(/);
  assert.match(chart, /<polygon[\s\S]*<polyline/);
  assert.doesNotMatch(chart, /style=\{\{/, "LineChart must not use static inline layout styles");
});

test("next.config disables poweredByHeader and emits five security headers", () => {
  const config = readWeb("next.config.ts");
  assert.match(config, /poweredByHeader\s*:\s*false/);

  const candidates = [
    "content-security-policy",
    "x-frame-options",
    "x-content-type-options",
    "referrer-policy",
    "permissions-policy",
    "strict-transport-security",
    "cross-origin-opener-policy",
    "cross-origin-resource-policy",
  ];
  const lower = config.toLowerCase();
  const present = candidates.filter((header) => lower.includes(header));
  assert.ok(
    present.length >= 5,
    `next.config.ts must define at least five security headers, found: ${present.join(", ") || "none"}`,
  );
});

test("proxy exempts GET /api/rail/index and validates x-request-id", () => {
  const proxy = readFirst(["proxy.ts", "src/proxy.ts"]).source;
  assert.match(proxy, /\/api\/rail\/index/);
  assert.match(proxy, /\bGET\b/);
  assert.ok(
    fieldsNear(proxy, "GET", "/api/rail/index", 20000),
    "GET /api/rail/index must be handled as a public-route exemption",
  );
  assert.match(proxy, /public|exempt|bypass|allow|skip/i);

  assert.match(proxy, /x-request-id/i);
  const hasPattern = /\/\^[^\n]*\$?\//.test(proxy);
  const hasTest = /\b(?:test|match|exec)\(/.test(proxy);
  assert.ok(hasPattern && hasTest, "x-request-id must be checked against a validation pattern");
});

test("health route returns a private, non-cacheable response", () => {
  const route = readWeb("app/api/health/route.ts");
  assert.match(route, /Cache-Control/i);
  assert.match(route, /["'`]private,\s*no-store["'`]/);
});

test("csvCell escapes formulas, whitespace, and control characters", () => {
  const located = findDefinition("csvCell");
  assert.match(located.source, /(?:export\s+)?(?:async\s+)?function\s+csvCell/);
  assert.match(located.source, /[=+\-@]/, "csvCell must account for formula prefixes");
  assert.match(located.source, /startsWith|test\(|\^/, "csvCell must check the cell prefix");
  assert.match(
    located.source,
    /trim|\\s|\\t|\\r|\\n|whitespace/i,
    "csvCell must account for leading or trailing whitespace",
  );
  assert.match(
    located.source,
    /\\x0|\\u00|\\p\{Cc\}|charCodeAt|codePointAt|control/i,
    "csvCell must escape control characters",
  );

  const csvCell = evaluateFunction(located.source, "csvCell");
  assert.equal(typeof csvCell, "function", "csvCell must be a pure, extractable helper");
  for (const value of ["=1+1", "+1+1", "-1+1", "@SUM(A1)"]) {
    const output = csvCell(value);
    assert.equal(typeof output, "string");
    assert.ok(
      !/^[=+\-@]/.test(output),
      `formula-like cell ${JSON.stringify(value)} must be neutralized, got ${JSON.stringify(output)}`,
    );
  }
  const spacedFormula = csvCell("  =2+2");
  assert.ok(
    !/^\s*[=+\-@]/.test(spacedFormula),
    `leading whitespace must not bypass formula escaping, got ${JSON.stringify(spacedFormula)}`,
  );
  const control = csvCell("a\u0001b");
  assert.ok(
    !control.includes("\u0001") || (control.startsWith('"') && control.endsWith('"')),
    "control characters must be removed or quoted",
  );
});

test("rail session treats a view-only custom role as viewer", () => {
  const source = readWeb("lib/rail/session.ts");
  const start = source.indexOf("context.workspace.isOwner");
  assert.ok(start >= 0, "rail session must resolve the workspace role");
  const role = source.slice(start, source.indexOf("};", start));

  // Only write/collection permissions escalate a custom role; viewer is the fallback.
  assert.match(role, /permissions\.includes\("items\.manage"\)/);
  assert.match(role, /permissions\.includes\("collect\.run"\)/);
  assert.doesNotMatch(role, /permissions\.includes\("items\.view"\)/);
  assert.match(role, /:\s*"viewer"/);
  assert.ok(
    fieldsNear(source, "items.manage", '"viewer"', 900),
    "the write-permission branch must fall through to the viewer role",
  );
  assert.match(source, /custom|read-only|readonly/i);
});

test("fetchPilotPage guards invalid URLs and returns read_failed", () => {
  const located = findDefinition("fetchPilotPage");
  const fn = extractFunction(located.source, "fetchPilotPage");
  assert.ok(fn, "fetchPilotPage must be a declared function");
  assert.match(fn, /new URL\(|URL\.canParse|new URL\b/);
  assert.match(fn, /\btry\s*\{/);
  assert.match(fn, /\bcatch\s*(?:\(|\{)/);
  assert.match(
    fn,
    /\btry\s*\{[\s\S]*normalizePilotUrl\(input\)[\s\S]*\}\s*catch\s*\{[\s\S]*read_failed/,
    "an invalid input URL must be caught and returned as read_failed",
  );
});

test("i18n EN values are Thai-free and include audit copy", () => {
  const source = readWeb("lib/i18n.ts");
  const marker = source.indexOf("export const EN");
  assert.ok(marker >= 0, "i18n.ts must export EN");
  const open = source.indexOf("{", marker);
  let depth = 0;
  let close = -1;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '"' || source[i] === "'" || source[i] === "`") {
      const quote = source[i];
      i += 1;
      while (i < source.length) {
        if (source[i] === "\\") i += 1;
        else if (source[i] === quote) break;
        i += 1;
      }
      continue;
    }
    if (source[i] === "/" && source[i + 1] === "/") {
      i = source.indexOf("\n", i);
      if (i < 0) break;
      continue;
    }
    if (source[i] === "/" && source[i + 1] === "*") {
      i = source.indexOf("*/", i + 2);
      if (i < 0) break;
      i += 1;
      continue;
    }
    if (source[i] === "{") depth += 1;
    if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  assert.ok(close > open, "could not isolate the EN object");
  const en = new Function(`return (${source.slice(open, close + 1)});`)();
  const thai = /[\u0E00-\u0E7F]/u;
  const withThai = Object.entries(en)
    .filter(([, value]) => typeof value === "string" && thai.test(value))
    .map(([key]) => key);
  assert.deepEqual(withThai, [], "EN values must not contain Thai characters");

  const required = [
    "สรุปสัญญาณตลาด",
    "ดูข้อค้นพบทั้งหมด",
    "ลองใหม่",
    "หลักฐานที่ใช้",
    "เข้าร่วม workspace",
    "เชิญเข้าร่วม",
    "ในบทบาท",
    "ลิงก์นี้ล็อกไว้สำหรับ",
    "แต่คุณ login ด้วย",
    "ยอมรับคำเชิญ",
    "กลับหน้าแอป",
  ];
  const missing = required.filter((key) => !Object.hasOwn(en, key));
  assert.deepEqual(missing, [], "EN must contain the audit and join-flow keys");

  assert.equal(en["เข้าร่วม workspace"], "Join workspace");
  assert.equal(en["เชิญเข้าร่วม"], "You're invited to join");
  assert.equal(en["ยอมรับคำเชิญ"], "Accept invitation");
});

test("rail chat links evidence to the item edit route", () => {
  const source = findFileNamed("rail-chat.tsx");
  assert.match(source, /evidenceHref/);
  assert.match(source, /\/live\/items\/\$\{[^}]+\}\/edit/);
  assert.ok(
    fieldsNear(source, "evidenceHref", "/live/items/", 3000),
    "evidenceHref must point at the /live/items/<id>/edit route",
  );
});

test("global and live-shell error boundaries exist", () => {
  for (const rel of ["app/error.tsx", "app/live/(shell)/error.tsx"]) {
    const full = webPath(rel);
    assert.ok(fs.existsSync(full), `${rel} must exist`);
    const source = fs.readFileSync(full, "utf8");
    assert.match(source, /["']use client["']/, `${rel} must be a client component`);
    assert.match(source, /export\s+default\s+/, `${rel} must default-export the boundary`);
  }
});
