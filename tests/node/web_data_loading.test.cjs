// getSampleMetadata: narrow keyword/source read for filter options (plan P1b).
// Verifies the selected columns, active-state filters, sample ceiling flag and
// keyword/source option parity against a scripted PostgREST client. No Supabase.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const SAMPLE_SIZE = 3000;
const PAGE_SIZE = 1000;

/**
 * Build a fake PostgREST builder: record the chain, return `builder` from every method
 * (filters may be chained after range()), and resolve the awaited builder with only the
 * rows inside the requested range up to `rowCount`.
 */
function fakeDb(table, captures, rowCount) {
  let range = null;
  const builder = {
    select(columns) {
      captures.selects.push({ table, columns });
      return builder;
    },
    is(column, value) {
      captures.filters.push({ table, op: "is", column, value });
      return builder;
    },
    not(column, op, value) {
      captures.filters.push({ table, op: "not", column, op2: op, value });
      return builder;
    },
    eq(column, value) {
      captures.filters.push({ table, op: "eq", column, value });
      return builder;
    },
    in(column, values) {
      captures.filters.push({ table, op: "in", column, values });
      return builder;
    },
    gte(column, value) {
      captures.filters.push({ table, op: "gte", column, value });
      return builder;
    },
    order(column, options) {
      captures.orders.push({ table, column, ...options });
      return builder;
    },
    range(from, to) {
      captures.ranges.push({ table, from, to });
      range = { from, to };
      return builder;
    },
    then(resolve, reject) {
      let rows = [];
      if (table === "items" && range) {
        const count = Math.max(0, Math.min(range.to - range.from + 1, rowCount - range.from));
        rows = tableRows(count, range.from);
      }
      return Promise.resolve({ data: rows, count: table === "items" && !range ? rowCount : null, error: null }).then(resolve, reject);
    },
  };
  return builder;
}

/** Deterministic rows: `count` rows starting at `offset`, cycling a small keyword/source set. */
function tableRows(count, offset) {
  const keywords = ["ai", "seo", "train"];
  const sources = ["youtube", "gnews", "tiktok"];
  const rows = [];
  for (let index = 0; index < count; index += 1) {
    const absolute = offset + index;
    rows.push({
      keyword: keywords[absolute % keywords.length],
      source: sources[absolute % sources.length],
    });
  }
  return rows;
}

function load(relativePath, mocks) {
  return loadTs(path.resolve(__dirname, "..", "..", relativePath), mocks);
}

/** Transpile a local TS module (and its local imports) so fixtures need no ts-node hook. */
function loadTs(filename, mocks) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    // `server-only` throws outside a React Server Component; the fixture stubs it out.
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) {
      // Resolve the app's `@/` alias to the real .ts module, reusing this loader's mocks.
      return loadTs(path.resolve(__dirname, "..", "..", "apps/web", `${id.slice(2)}.ts`), mocks);
    }
    if (id.startsWith(".")) {
      return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

function loadWithRows(rowCount, expectedWorkspaceId) {
  const captures = { selects: [], filters: [], orders: [], ranges: [] };
  const supabaseAdmin = () => ({
    from: (table) => fakeDb(table, captures, rowCount),
  });
  const activeWorkspaceId = async () => expectedWorkspaceId;
  const live = load("apps/web/lib/data/live.ts", {
    "@/lib/supabase/server": { supabaseAdmin },
    "@/lib/workspaces/scoped": { activeWorkspaceId },
  });
  return { live, captures };
}

test("sample metadata selects only keyword,source and applies active-state + workspace filters", async () => {
  process.env.APP_VARIANT = "prod";
  const workspaceId = "ws-1";
  const { live, captures } = loadWithRows(25, workspaceId);
  const result = await live.getSampleMetadata({ days: 7 });

  // Only two columns are projected: no title/body/metric/score/views payload.
  assert.deepEqual(
    captures.selects.map((select) => select.columns),
    ["keyword,source"],
  );
  // Active-state filters (deleted/archived) are present.
  const columns = captures.filters.map((filter) => filter.column);
  assert.equal(columns.includes("deleted_at"), true);
  assert.equal(columns.includes("archived_at"), true);
  assert.equal(columns.includes("created_at"), true);
  assert.equal(columns.includes("workspace_id"), true);
  // Sample order matches getSummary: score DESC then id ASC.
  assert.deepEqual(
    captures.orders.map((order) => order.column),
    ["score", "id"],
  );
  // The sample stays bounded by the 1,000-row page / 3,000-row ceiling.
  assert.equal(captures.ranges[0].from, 0);
  assert.equal(captures.ranges[0].to, PAGE_SIZE - 1);
  assert.equal(result.limitReached, false);
});

test("keyword filter uses eq, profile keywords use in, both trimmed", async () => {
  process.env.APP_VARIANT = "prod";
  const eq = loadWithRows(3, "ws-1");
  await eq.live.getSampleMetadata({ q: "  ai  " });
  assert.deepEqual(
    eq.captures.filters.filter((filter) => filter.column === "keyword"),
    [{ table: "items", op: "eq", column: "keyword", value: "ai" }],
  );

  const inScope = loadWithRows(3, "ws-1");
  await inScope.live.getSampleMetadata({ keywords: [" seo ", "train", ""] });
  const keywordFilter = inScope.captures.filters.find(
    (filter) => filter.column === "keyword" && filter.op === "in",
  );
  assert.deepEqual(keywordFilter.values, ["seo", "train"]);
});

test("metadata dedupes keywords and counts sources within the sample", async () => {
  process.env.APP_VARIANT = "prod";
  const { live } = loadWithRows(6, "ws-1");
  const result = await live.getSampleMetadata({});
  // tableRows cycles 3 keywords / 3 sources, so all three appear exactly once.
  assert.deepEqual(result.keywords, ["ai", "seo", "train"]);
  assert.deepEqual(result.bySource, { youtube: 2, gnews: 2, tiktok: 2 });
  assert.equal(result.sampleSize, 6);
});

test("a full climb to the sample ceiling sets limitReached, a partial page does not", async () => {
  process.env.APP_VARIANT = "prod";
  // Exactly SAMPLE_SIZE rows: every page is full, so more rows may exist beyond the ceiling.
  const full = loadWithRows(SAMPLE_SIZE, "ws-1");
  const fullResult = await full.live.getSampleMetadata({});
  assert.equal(fullResult.limitReached, true);
  assert.equal(fullResult.sampleSize, SAMPLE_SIZE);
  assert.equal(full.captures.ranges.length, SAMPLE_SIZE / PAGE_SIZE);

  // One row short: the last page is partial, so the loop stops knowing there are no more.
  const partial = loadWithRows(SAMPLE_SIZE - 1, "ws-1");
  const partialResult = await partial.live.getSampleMetadata({});
  assert.equal(partialResult.limitReached, false);
  assert.equal(partialResult.sampleSize, SAMPLE_SIZE - 1);
});

test("summary projects the fields its consumers read, including share links", async () => {
  process.env.APP_VARIANT = "prod";
  const { live, captures } = loadWithRows(1, "ws-1");
  await live.getSummary({});

  const itemsSelect = captures.selects.find(
    (select) => select.table === "items" && select.columns.includes("keyword,title"),
  );
  assert.ok(itemsSelect, "summary sample select was captured");
  const fields = itemsSelect.columns.split(",");
  // Share pages read id/url/author/published/created_at; Overview reads id/url/created_at;
  // AI summary inputs read url. A summary row missing these renders broken client links.
  for (const field of ["id", "url", "author", "published", "created_at"]) {
    assert.equal(fields.includes(field), true, `summary select includes ${field}`);
  }
});

test("summary keeps a verified exact total at zero and the page boundary", async () => {
  for (const count of [0, PAGE_SIZE]) {
    const { live, captures } = loadWithRows(count, "ws-1");
    const summary = await live.getSummary({});
    assert.equal(summary.total, count);
    assert.equal(summary.items.length, count);
    assert.equal(summary.sampleSize, count);
    assert.equal(summary.sampled, false);
    assert.equal(captures.ranges.length, count / PAGE_SIZE);
  }
});

test("summary reports an exact total above the sample ceiling as sampled", async () => {
  process.env.APP_VARIANT = "prod";
  const exactCount = SAMPLE_SIZE + 250;
  const { live, captures } = loadWithRows(exactCount, "ws-1");
  const summary = await live.getSummary({});
  assert.equal(summary.total, exactCount);
  assert.equal(summary.items.length, SAMPLE_SIZE);
  assert.equal(summary.sampleSize, SAMPLE_SIZE);
  assert.equal(summary.sampled, true);
  assert.equal(captures.ranges.length, SAMPLE_SIZE / PAGE_SIZE);
});

test("summary treats a null or missing exact count as a count failure", async () => {
  process.env.APP_VARIANT = "prod";
  for (const missingCount of [null, undefined]) {
    const { live, captures } = loadWithRows(missingCount, "ws-1");
    await assert.rejects(live.getSummary({}), /items count: exact count unavailable/);
    // The count failure stops the read before any sample rows could stand in as the total.
    assert.equal(captures.ranges.length, 0);
  }
});
