// Freshness chip relative labels at a fixed clock. Offline: the real component
// is transpiled and its hooks are driven by a minimal harness (no browser, no
// DOM), with the real i18n templates and Date.now pinned to FIXED_NOW.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const COMPONENT = path.resolve(WEB, "components/live/freshness.tsx");
const FIXED_NOW = Date.parse("2026-06-15T12:00:00.000Z");

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Transpile a local TS/TSX module with JSX; callers inject boundary mocks. */
function load(filename, mocks = {}) {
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
    if (id.startsWith("@/")) {
      const base = path.resolve(WEB, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return load(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      if (fs.existsSync(target)) return load(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

// Minimal useState/useEffect harness: state setters applied during effects mark
// the harness dirty so renderFreshness re-renders until the chip settles.
let activeHarness = null;
let currentLang = "th";

function createHarness() {
  const states = [];
  const effects = [];
  let hookIndex = 0;
  let pending = [];
  let dirty = false;
  return {
    get dirty() {
      return dirty;
    },
    beginRender() {
      hookIndex = 0;
      pending = [];
      dirty = false;
    },
    useState(initial) {
      const index = hookIndex++;
      if (!(index in states)) {
        states[index] = typeof initial === "function" ? initial() : initial;
      }
      const setState = (value) => {
        const next = typeof value === "function" ? value(states[index]) : value;
        if (!Object.is(next, states[index])) {
          states[index] = next;
          dirty = true;
        }
      };
      return [states[index], setState];
    },
    useEffect(fn, deps) {
      const index = hookIndex++;
      const prev = effects[index];
      const changed =
        !prev ||
        !prev.deps ||
        !deps ||
        prev.deps.length !== deps.length ||
        deps.some((dep, i) => !Object.is(dep, prev.deps[i]));
      if (changed) pending.push({ index, fn, deps });
    },
    runEffects() {
      const due = pending;
      pending = [];
      for (const { index, fn, deps } of due) {
        effects[index]?.cleanup?.();
        const cleanup = fn();
        effects[index] = {
          deps,
          cleanup: typeof cleanup === "function" ? cleanup : undefined,
        };
      }
    },
    teardown() {
      for (const effect of effects) effect?.cleanup?.();
      effects.length = 0;
    },
  };
}

const hookMock = {
  useState: (...args) => activeHarness.useState(...args),
  useEffect: (...args) => activeHarness.useEffect(...args),
};

const { Freshness } = load(COMPONENT, {
  react: hookMock,
  "@/components/i18n/language-provider": { useLang: () => currentLang },
});

function renderFreshness(at, lang) {
  currentLang = lang;
  const harness = createHarness();
  activeHarness = harness;
  const realNow = Date.now;
  Date.now = () => FIXED_NOW;
  try {
    let element = null;
    for (let i = 0; i < 10; i += 1) {
      harness.beginRender();
      element = Freshness({ at });
      harness.runEffects();
      if (!harness.dirty) break;
    }
    return element;
  } finally {
    harness.teardown();
    activeHarness = null;
    Date.now = realNow;
  }
}

function textOf(node) {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return textOf(node.props?.children);
}

function chipText(element) {
  return textOf(element?.props?.children).replace(/\s+/g, " ").trim();
}

function agoIso(elapsedMs) {
  return new Date(FIXED_NOW - elapsedMs).toISOString();
}

const PREFIX = { th: "บันทึกล่าสุด", en: "Last saved" };

function assertLabel(elapsedMs, thai, english) {
  for (const [lang, label] of [
    ["th", thai],
    ["en", english],
  ]) {
    const at = agoIso(elapsedMs);
    const element = renderFreshness(at, lang);
    assert.ok(element, `${lang} renders a chip for elapsed ${elapsedMs}ms`);
    assert.equal(
      chipText(element),
      `${PREFIX[lang]} ${label}`,
      `${lang} label for elapsed ${elapsedMs}ms (at=${at})`,
    );
    assert.equal(
      element.props.title,
      new Date(at).toLocaleString(lang === "en" ? "en-GB" : "th-TH"),
      `${lang} keeps the absolute title for elapsed ${elapsedMs}ms`,
    );
  }
}

test("freshness shows completed minutes below 60m and hours from 60m", () => {
  assertLabel(0, "0 นาทีที่แล้ว", "0 min ago");
  assertLabel(59 * MINUTE_MS + 30_000, "59 นาทีที่แล้ว", "59 min ago");
  assertLabel(59 * MINUTE_MS + 59_000, "59 นาทีที่แล้ว", "59 min ago");
  assertLabel(60 * MINUTE_MS, "1 ชั่วโมงที่แล้ว", "1 h ago");
  assertLabel(61 * MINUTE_MS, "1 ชั่วโมงที่แล้ว", "1 h ago");
});

test("freshness shows completed hours below 48h and completed days from 48h", () => {
  assertLabel(2 * HOUR_MS, "2 ชั่วโมงที่แล้ว", "2 h ago");
  assertLabel(47 * HOUR_MS + 59 * MINUTE_MS, "47 ชั่วโมงที่แล้ว", "47 h ago");
  assertLabel(47 * HOUR_MS + 59 * MINUTE_MS + 59_000, "47 ชั่วโมงที่แล้ว", "47 h ago");
  assertLabel(48 * HOUR_MS, "2 วันที่แล้ว", "2 d ago");
  assertLabel(49 * HOUR_MS, "2 วันที่แล้ว", "2 d ago");
  assertLabel(71 * HOUR_MS + 59 * MINUTE_MS, "2 วันที่แล้ว", "2 d ago");
  assertLabel(72 * HOUR_MS, "3 วันที่แล้ว", "3 d ago");
  assertLabel(10 * DAY_MS, "10 วันที่แล้ว", "10 d ago");
});

test("freshness omits missing, invalid, and future timestamps in both locales", () => {
  const omitted = [
    null,
    "",
    "not-a-date",
    new Date(FIXED_NOW + 1_000).toISOString(),
    new Date(FIXED_NOW + DAY_MS).toISOString(),
  ];
  for (const at of omitted) {
    for (const lang of ["th", "en"]) {
      assert.equal(renderFreshness(at, lang), null, `${lang} omits at=${at}`);
    }
  }
});

test("freshness chip is stale only strictly after 48h", () => {
  for (const lang of ["th", "en"]) {
    const at48h = agoIso(48 * HOUR_MS);
    const notStale = renderFreshness(at48h, lang);
    assert.ok(notStale, `${lang} renders at exactly 48h`);
    assert.equal(notStale.props.className, "freshness", `${lang} is not stale at exactly 48h`);

    const justStale = renderFreshness(agoIso(48 * HOUR_MS + 1), lang);
    assert.ok(justStale, `${lang} renders at 48h + 1ms`);
    assert.equal(
      justStale.props.className,
      "freshness stale",
      `${lang} is stale at 48h + 1ms`,
    );

    const before48h = renderFreshness(agoIso(47 * HOUR_MS + 59 * MINUTE_MS), lang);
    assert.ok(before48h, `${lang} renders at 47h59m`);
    assert.equal(before48h.props.className, "freshness", `${lang} is not stale at 47h59m`);
  }
});
