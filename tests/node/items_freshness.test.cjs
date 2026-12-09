// All Items sort default and the Archive delete form regression.
// Also covers Archive/Trash stale-page recovery on the actual page components.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const { loadTsModule } = require("./load-ts.cjs");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const ITEMS_PAGE = path.join(WEB, "app/live/(shell)/items/page.tsx");
const ARCHIVE_PAGE = path.join(WEB, "app/live/(shell)/archive/page.tsx");
const TRASH_PAGE = path.join(WEB, "app/live/(shell)/trash/page.tsx");
const ITEMS_QUERY = path.join(WEB, "lib/data/items-query.ts");
const CONFIRM_FORM = path.join(WEB, "components/live/confirm-form.tsx");

// Offline queryItems fixture: the fake Supabase builder records every call and
// resolves to the given { data, error, count } result, so no live data is read.
function loadFakeQueryItems(result, calls = []) {
  const chain = new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") return (resolve) => resolve(result);
        return (...args) => {
          calls.push([prop, ...args]);
          return chain;
        };
      },
    },
  );
  const fakeClient = {
    from: (...args) => {
      calls.push(["from", ...args]);
      return {
        select: (...args) => {
          calls.push(["select", ...args]);
          return chain;
        },
      };
    },
  };
  return loadTsModule(ITEMS_QUERY, {
    "server-only": {},
    "@/lib/data/collector-stats": {},
    "@/lib/data/read-tables": { itemsTable: () => "items", sourceStatusTable: () => "source_status" },
    "@/lib/supabase/server": { supabaseAdmin: () => fakeClient },
    "@/lib/variant": { isWritable: () => true },
    "@/lib/workspaces/scoped": { activeWorkspaceId: async () => "workspace-1" },
  }).queryItems;
}

// Execute the Archive page's own href builder (extracted verbatim from the
// source, minus its TypeScript annotation) against encoded filter fixtures.
function buildArchiveHref(source, q, page) {
  const archive = fs.readFileSync(ARCHIVE_PAGE, "utf8").replace(/\r\n/g, "\n");
  const start = archive.indexOf("function href(");
  assert.notEqual(start, -1, "archive href builder must exist");
  const closing = archive.indexOf("\n  }\n", start);
  assert.notEqual(closing, -1, "archive href builder must close");
  const fn = archive.slice(start, closing + 4).replace(/: \{[^}]*\}/, "");
  return new Function("source", "q", "page", `${fn}\nreturn href;`)(source, q, page);
}

// Execute the All Items page's own activeFilterCount calculation (extracted
// verbatim from the source) against filter fixtures.
function countActiveFilters({
  q = "",
  keyword = "",
  profile = null,
  source = "",
  from = "",
  to = "",
  days = 0,
  savedSince = "",
}) {
  const page = fs.readFileSync(ITEMS_PAGE, "utf8").replace(/\r\n/g, "\n");
  const start = page.indexOf("const hasPublishedDateFilter");
  assert.notEqual(start, -1, "All Items published-date filter count must exist");
  const end = page.indexOf(".length;", start);
  assert.notEqual(end, -1, "All Items activeFilterCount must exist");
  const snippet = page.slice(start, end + ".length;".length);
  return new Function(
    "q",
    "keyword",
    "scope",
    "source",
    "from",
    "to",
    "days",
    "savedSince",
    `${snippet}\nreturn activeFilterCount;`,
  )(q, keyword, { profile }, source, from, to, days, savedSince);
}

test("All Items defaults to published desc and omits the default from links and exports", () => {
  const page = fs.readFileSync(ITEMS_PAGE, "utf8");
  assert.match(page, /SORTS\.find\(\(s\) => s\.key === sp\.sort\)\?\.key \?\? "published"/);
  // Both the in-page links and the export params omit the default sort.
  assert.equal((page.match(/key === "sort" && value === "published"/g) ?? []).length, 2);
  assert.equal((page.match(/key === "sort" && value === "score"/g) ?? []).length, 0);
  // Score stays selectable through the existing SORTS list.
  assert.match(page, /\{ key: "score", label: "Reach" \}/);
  assert.match(page, /\{ key: "published", label: "วันที่" \}/);
});

test("All Items badge counts one published-date range as one filter", () => {
  const cases = [
    // A days-only scope derives `from`; days and the derived start are one filter.
    ["days with derived start", { days: 7, from: "2026-01-25" }, 1],
    ["bounded published range", { from: "2026-01-01", to: "2026-01-31" }, 1],
    ["from only", { from: "2026-01-01" }, 1],
    ["to only", { to: "2026-01-31" }, 1],
    // days describes the saved-date filter; it must not add a second count.
    ["savedSince with days", { savedSince: "2026-01-01T00:00:00Z", days: 7 }, 1],
    // savedSince filters created_at while from/to filter published: two filters.
    [
      "savedSince plus published range",
      { savedSince: "2026-01-01T00:00:00Z", days: 7, from: "2026-01-01", to: "2026-01-31" },
      2,
    ],
    ["no date filters", {}, 0],
    ["no date with an unrelated filter", { q: "ai" }, 1],
    [
      "unrelated filters without dates",
      { q: "ai", keyword: "agent", profile: { id: 1 }, source: "youtube" },
      4,
    ],
  ];
  for (const [name, fixture, expected] of cases) {
    assert.equal(countActiveFilters(fixture), expected, name);
  }
  // The has-filter derivation and the days-to-from derivation are unchanged.
  const page = fs.readFileSync(ITEMS_PAGE, "utf8").replace(/\r\n/g, "\n");
  assert.match(
    page,
    /const hasFilter = Boolean\(\s*q \|\| keyword \|\| scope\.profile \|\| source \|\| from \|\| to \|\| days \|\| savedSince,?\s*\);/,
  );
  assert.match(
    page,
    /const from = sp\.from \?\? \(days && !savedSince \? shiftDate\(today, -days \+ 1\) : ""\);/,
  );
});

test("Archive Delete submits through its own form, not a bare confirmation button", () => {
  const archive = fs.readFileSync(ARCHIVE_PAGE, "utf8");
  assert.match(archive, /import \{ ConfirmForm \} from "@\/components\/live\/confirm-form"/);
  assert.doesNotMatch(archive, /ConfirmButton/, "the archive delete must not rely on formAction");
  const deleteForm = archive.slice(archive.indexOf("<ConfirmForm"), archive.indexOf("</ConfirmForm>"));
  assert.match(deleteForm, /action=\{deleteItem\.bind\(null, item\.id!\)\}/);
  assert.match(deleteForm, /<button[^>]*type="submit"/);
  // Restore keeps its own separate form.
  assert.match(archive, /<form action=\{restoreItem\.bind\(null, item\.id!\)\}>/);
});

test("confirmation gates the submit and cancellation never submits", () => {
  const source = fs.readFileSync(CONFIRM_FORM, "utf8").replace(/\r\n/g, "\n");
  // First submit is intercepted; only the dialog's confirm action submits the real form.
  assert.match(source, /if \(confirmedRef\.current\) \{[\s\S]{0,120}event\.preventDefault\(\);/);
  assert.match(source, /formRef\.current\?\.requestSubmit\(\)/);
  assert.match(
    source,
    /<button[\s\S]{0,160}onClick=\{close\}[\s\S]{0,160}disabled=\{pending\}/,
  );
});

test("Archive href keeps encoded source and search filters and omits page 1", () => {
  const href = buildArchiveHref("fb ads&x", "C++ ไทย+", 3);
  const first = new URL(href({ page: 1 }), "http://localhost");
  assert.equal(first.pathname, "/live/archive");
  assert.equal(first.searchParams.get("source"), "fb ads&x");
  assert.equal(first.searchParams.get("q"), "C++ ไทย+");
  assert.equal(first.searchParams.has("page"), false, "page 1 is the canonical default");
  // The filter values are percent-encoded: the only raw "&" is the separator.
  assert.equal((first.search.match(/&/g) ?? []).length, 1);
  const second = new URL(href({ page: 2 }), "http://localhost");
  assert.equal(second.searchParams.get("page"), "2");
  assert.equal(second.searchParams.get("source"), "fb ads&x");
  assert.equal(second.searchParams.get("q"), "C++ ไทย+");
});

test("an unsafe Archive offset redirects to page 1 before the items query", () => {
  const archive = fs.readFileSync(ARCHIVE_PAGE, "utf8").replace(/\r\n/g, "\n");
  assert.match(archive, /const PAGE_SIZE = 100;/);
  // A safe-integer page can still overflow when scaled by PAGE_SIZE.
  const page = Math.floor(Number.MAX_SAFE_INTEGER / 100) + 2;
  const rangeStart = (page - 1) * 100;
  assert.equal(Number.isSafeInteger(page), true);
  assert.equal(Number.isSafeInteger(rangeStart), false);
  assert.match(
    archive,
    /const rangeStart = \(page - 1\) \* PAGE_SIZE;\s*if \(\s*page > 1 &&\s*\(!Number\.isSafeInteger\(rangeStart\) \|\| !Number\.isSafeInteger\(rangeStart \+ PAGE_SIZE - 1\)\)\s*\) \{\s*redirect\(href\(\{ page: 1 \}\)\);/,
  );
  assert.ok(
    archive.indexOf("Number.isSafeInteger(rangeStart)") <
      archive.indexOf("queryItems({"),
    "unsafe offsets must redirect before queryItems is called",
  );
});

test("Archive wires stale-page recovery with no retries, extra reads, or permission changes", () => {
  const archive = fs.readFileSync(ARCHIVE_PAGE, "utf8").replace(/\r\n/g, "\n");
  assert.match(archive, /import \{ redirect \} from "next\/navigation";/);
  // Ordinary invalid page input keeps the existing parsing.
  assert.match(
    archive,
    /const page = Number\.isSafeInteger\(requestedPage\) && requestedPage > 0 \? requestedPage : 1;/,
  );
  // Returned page count below the request: filtered page 1, built by href.
  assert.match(archive, /if \(page > data\.pages\) redirect\(href\(\{ page: 1 \}\)\);/);
  // PGRST103 from the Archive items request above page 1 recovers the same
  // way; every other failure propagates unchanged.
  assert.match(archive, /page > 1 && cause\?\.code === "PGRST103"\) redirect\(href\(\{ page: 1 \}\)\);/);
  assert.match(archive, /const cause = \(error as \{ cause\?: \{ code\?: unknown \} \} \| null\)\?\.cause;/);
  assert.match(archive, /redirect\(href\(\{ page: 1 \}\)\);\s*throw error;/);
  // The three recovery paths are the only redirects to page 1.
  assert.equal((archive.match(/redirect\(href\(\{ page: 1 \}\)\)/g) ?? []).length, 3);
  // Valid pages keep exactly the existing parallel reads: no retry, no extra read.
  assert.equal((archive.match(/countArchived\(\)/g) ?? []).length, 1);
  assert.equal((archive.match(/queryItems\(\{/g) ?? []).length, 1);
  assert.equal((archive.match(/getWorkspaceContext\(\)/g) ?? []).length, 1);
  const reads = archive.slice(archive.indexOf("Promise.all(["), archive.indexOf("]);"));
  assert.ok(reads.indexOf("countArchived()") < reads.indexOf("queryItems({"));
  assert.ok(reads.indexOf("queryItems({") < reads.indexOf("getWorkspaceContext()"));
  // Existing permission gates are untouched.
  assert.match(
    archive,
    /const canManage = caps\.manageItems \|\| \(writable && !workspaceContext\.enabled\);/,
  );
});

test("queryItems page counts drive the Archive decision: valid, shrunk, and genuine zero", async () => {
  const cases = [
    // Valid page inside the filtered range renders as-is.
    { name: "valid page", page: 2, total: 250, rows: [{ id: "a" }], redirect: false },
    // Shrunk to a single page: page 3 no longer exists.
    { name: "shrunk to one page", page: 3, total: 40, rows: [], redirect: true },
    // Shrunk but still multi-page: recovery goes to page 1, not the last page.
    { name: "shrunk to multiple pages", page: 5, total: 150, rows: [], redirect: true },
    // Genuine zero on page 1 keeps the existing empty state (pages is at least 1).
    { name: "genuine zero on page 1", page: 1, total: 0, rows: [], redirect: false },
  ];
  for (const fixture of cases) {
    const calls = [];
    const queryItems = loadFakeQueryItems(
      { data: fixture.rows, error: null, count: fixture.total },
      calls,
    );
    const result = await queryItems({ state: "archived", page: fixture.page, pageSize: 100 });
    assert.equal(result.page, fixture.page, fixture.name);
    assert.equal(result.total, fixture.total, fixture.name);
    assert.equal(result.pages, Math.max(1, Math.ceil(fixture.total / 100)), fixture.name);
    assert.deepEqual(result.items, fixture.rows, fixture.name);
    // The Archive predicate (asserted in the wiring test) decides from these.
    assert.equal(result.page > result.pages, fixture.redirect, fixture.name);
    // Exactly one narrow range read, addressed by the requested page.
    const ranges = calls.filter(([method]) => method === "range");
    assert.deepEqual(
      ranges,
      [["range", (fixture.page - 1) * 100, (fixture.page - 1) * 100 + 99]],
      fixture.name,
    );
  }
});

test("queryItems preserves the original PGRST103 backend error as cause", async () => {
  const backendError = {
    code: "PGRST103",
    message: "Invalid range requested",
    details: "range beyond the filtered rows",
    hint: null,
  };
  const calls = [];
  const queryItems = loadFakeQueryItems(
    { data: null, error: backendError, count: null },
    calls,
  );
  await assert.rejects(queryItems({ state: "archived", page: 3, pageSize: 100 }), (error) => {
    assert.equal(error.message, "items: Invalid range requested");
    assert.equal(error.cause, backendError, "the structured backend error is the cause");
    assert.equal(error.cause.code, "PGRST103");
    return true;
  });
  assert.equal(calls.filter(([method]) => method === "range").length, 1, "no retry");
});

test("queryItems preserves unrelated backend errors as cause instead of masking them", async () => {
  const backendError = { code: "42501", message: "permission denied for table items" };
  const queryItems = loadFakeQueryItems({ data: null, error: backendError, count: null });
  await assert.rejects(queryItems({ state: "archived", page: 2, pageSize: 100 }), (error) => {
    assert.equal(error.message, "items: permission denied for table items");
    assert.equal(error.cause, backendError, "the structured backend error is the cause");
    assert.notEqual(error.cause?.code, "PGRST103");
    return true;
  });
});

// --- Trash actual page recovery (synthetic queryItems, redirect throws) ---
function loadTrashPage(queryItems) {
  const compiled = ts.transpileModule(fs.readFileSync(TRASH_PAGE, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const mocks = {
    "next/link": { __esModule: true, default: () => null },
    "next/navigation": {
      redirect: (url) => {
        throw { __redirect: url };
      },
    },
    "@/components/live/confirm-form": { ConfirmForm: () => null },
    "@/components/live/item-rows": { ItemRows: () => null },
    "@/components/live/source-mix": { SourceMix: () => null, sourcesOnPage: () => ({}) },
    "@/components/submit-button": { SubmitButton: () => null },
    "@/lib/data/items-query": { queryItems },
    "@/lib/i18n": {
      tr: (_lang, th) => th,
      trTemplate: (_lang, tpl, vars = {}) =>
        Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), tpl),
    },
    "@/lib/i18n-server": { getLang: async () => "en" },
    "@/lib/variant": { isWritable: () => true },
    "@/lib/workspaces/capabilities": { workspaceCapabilities: () => ({ manageItems: true }) },
    "@/lib/workspaces/context": {
      getWorkspaceContext: async () => ({ workspace: {}, enabled: false }),
    },
    "../items/actions": { purgeItem: async () => {}, restoreItem: async () => {} },
  };
  const loaded = new Module(TRASH_PAGE, module);
  loaded.filename = TRASH_PAGE;
  loaded.paths = module.paths;
  loaded.require = (id) => (Object.hasOwn(mocks, id) ? mocks[id] : require(id));
  loaded._compile(compiled, TRASH_PAGE);
  return loaded.exports.default;
}

function runTrash(queryItems, page) {
  return loadTrashPage(queryItems)({
    searchParams: Promise.resolve(page === undefined ? {} : { page: String(page) }),
  });
}

async function outcomeOf(promise) {
  return promise.then(
    () => null,
    (error) => error,
  );
}

function wrappedError(code, message) {
  const cause = { code, message };
  return new Error(`items: ${message}`, { cause });
}

test("TrashPage redirects stale success pages to canonical /live/trash", async () => {
  const cases = [
    // Shrunk to one remaining page.
    { page: 3, result: { items: [], total: 40, page: 3, pages: 1 } },
    // Shrunk but still multi-page: canonical page 1, not the last page.
    { page: 5, result: { items: [], total: 150, page: 5, pages: 3 } },
  ];
  for (const fixture of cases) {
    const calls = [];
    const queryItems = async (args) => {
      calls.push(args);
      return fixture.result;
    };
    const error = await outcomeOf(runTrash(queryItems, fixture.page));
    assert.equal(error?.__redirect, "/live/trash", `page ${fixture.page}`);
    assert.deepEqual(calls, [{ state: "trash", page: fixture.page, pageSize: 50 }]);
  }
});

test("TrashPage keeps a valid later page and an empty first page without redirecting", async () => {
  const cases = [
    { page: 2, result: { items: [{ id: "a" }], total: 120, page: 2, pages: 3 } },
    { page: undefined, result: { items: [], total: 0, page: 1, pages: 1 } },
    { page: 1, result: { items: [], total: 0, page: 1, pages: 1 } },
  ];
  for (const fixture of cases) {
    const calls = [];
    const queryItems = async (args) => {
      calls.push(args);
      return fixture.result;
    };
    const result = await runTrash(queryItems, fixture.page);
    assert.ok(result, `page ${fixture.page} should render, not redirect to itself`);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].state, "trash");
    assert.equal(calls[0].pageSize, 50);
  }
});

test("TrashPage rejects an unsafe range before querying", async () => {
  const calls = [];
  const queryItems = async (args) => {
    calls.push(args);
    return { items: [], total: 0, page: 1, pages: 1 };
  };
  const page = Math.floor(Number.MAX_SAFE_INTEGER / 50) + 2;
  assert.equal(Number.isSafeInteger(page), true);
  assert.equal(Number.isSafeInteger((page - 1) * 50), false);
  const error = await outcomeOf(runTrash(queryItems, page));
  assert.equal(error?.__redirect, "/live/trash");
  assert.deepEqual(calls, [], "no items query for an unsafe range");
});

test("TrashPage recovers wrapped PGRST103 above page 1 and propagates other errors", async () => {
  // Wrapped PGRST103 (as queryItems throws) above page 1 recovers.
  const pgrst = wrappedError("PGRST103", "Invalid range requested");
  let error = await outcomeOf(
    runTrash(
      async () => {
        throw pgrst;
      },
      3,
    ),
  );
  assert.equal(error?.__redirect, "/live/trash");

  // Unrelated errors propagate unchanged above page 1.
  const unrelated = wrappedError("42501", "permission denied for table items");
  error = await outcomeOf(
    runTrash(
      async () => {
        throw unrelated;
      },
      2,
    ),
  );
  assert.equal(error, unrelated);

  // PGRST103 on page 1 propagates instead of redirecting to itself.
  error = await outcomeOf(
    runTrash(
      async () => {
        throw pgrst;
      },
      1,
    ),
  );
  assert.equal(error, pgrst);
});
