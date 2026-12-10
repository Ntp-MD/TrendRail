// Regression: after activeWorkspaceId() resolves, the Sources page must start
// the context, picker, sample metadata, source status, and collector stats
// reads in one parallel batch, so a slow picker (getSearchSources) cannot hold
// up the sample/health readers. A scope rejection must start none of them.
// Synthetic mocks only; the page module is transpiled like other node tests.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const WEB = path.resolve(__dirname, "..", "..", "apps/web");
const PAGE = path.resolve(WEB, "app/live/(shell)/sources/page.tsx");

function loadTsx(filename, mocks = {}) {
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
      const base = path.join(WEB, id.slice(2));
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      return loadTsx(target, mocks);
    }
    if (id.startsWith(".")) {
      const base = path.resolve(path.dirname(filename), id);
      const target = fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : `${base}.ts`;
      return loadTsx(target, mocks);
    }
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

async function flush(turns = 10) {
  for (let i = 0; i < turns; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

function setup({ activeWorkspaceIdImpl, searchSourcesImpl }) {
  const readCalls = [];
  const canCalls = [];
  const role = { permissions: ["sources.manage"] };

  const mocks = {
    "next/link": () => null,
    "@/components/i18n/language-provider": { T: () => null },
    "@/components/live/integration-setup": { IntegrationSetup: () => null },
    "@/components/live/source-collection-time": { SourceCollectionTime: () => null },
    "@/components/live/source-icon": { SourceIcon: () => null },
    "@/components/live/sources-health-test": { SourcesHealthTest: () => null },
    "@/lib/auth/verified-user": {
      getVerifiedUser: async () => ({ id: "user-1" }),
    },
    "@/lib/data/items-query": {
      getCollectorStats: async (...args) => {
        readCalls.push(["getCollectorStats", ...args]);
        return {};
      },
      getSourceStatus: async (...args) => {
        readCalls.push(["getSourceStatus", ...args]);
        return {};
      },
    },
    "@/lib/data/live": {
      getSampleMetadata: async (...args) => {
        readCalls.push(["getSampleMetadata", ...args]);
        return { bySource: {}, keywords: [], sampleSize: 0, limitReached: false };
      },
    },
    "@/lib/data/search-sources": {
      getSearchSources: (...args) => {
        readCalls.push(["getSearchSources", ...args]);
        return searchSourcesImpl(...args);
      },
    },
    "@/lib/i18n-server": { getLang: async () => "th" },
    "@/lib/integrations/settings": { getSetupRequest: async () => null },
    "@/lib/integrations/source-help": { SETUP_HELP: {} },
    "@/lib/variant": { isWritable: () => true },
    "@/lib/workspaces/context": {
      getWorkspaceContext: async (...args) => {
        readCalls.push(["getWorkspaceContext", ...args]);
        return {
          enabled: true,
          accountId: "user-1",
          workspace: { role, isOwner: false },
          memberships: [],
        };
      },
    },
    "@/lib/workspaces/permissions": {
      can: (roleArg, permission, isOwner = false) => {
        canCalls.push([roleArg, permission, isOwner]);
        return Boolean(isOwner || roleArg?.permissions?.includes(permission));
      },
    },
    "@/lib/workspaces/scoped": { activeWorkspaceId: activeWorkspaceIdImpl },
  };

  const { default: SourcesPage } = loadTsx(PAGE, mocks);
  return { SourcesPage, readCalls, canCalls, role };
}

test("sample and health readers start before the deferred picker resolves", async () => {
  let resolvePicker;
  let pickerResolved = false;
  const pickerGate = new Promise((resolve) => {
    resolvePicker = resolve;
  });
  pickerGate.then(() => {
    pickerResolved = true;
  });

  const { SourcesPage, readCalls, canCalls, role } = setup({
    activeWorkspaceIdImpl: async () => "ws-1",
    searchSourcesImpl: () =>
      pickerGate.then(() => ({ statuses: {}, settings: [], pickerList: [] })),
  });

  const pagePromise = SourcesPage();
  await flush();

  // The picker is still pending, yet every read in the batch has been entered.
  assert.equal(pickerResolved, false, "picker must still be deferred at this point");
  assert.deepEqual(
    readCalls.map(([name]) => name),
    [
      "getWorkspaceContext",
      "getSearchSources",
      "getSampleMetadata",
      "getSourceStatus",
      "getCollectorStats",
    ],
    "all five reads start in one batch before the picker resolves",
  );
  assert.deepEqual(readCalls[1], ["getSearchSources", "ws-1"]);
  for (const [name, ...args] of readCalls) {
    if (name !== "getSearchSources") assert.deepEqual(args, [], `${name} keeps no-arg call`);
  }

  resolvePicker();
  const element = await pagePromise;
  assert.equal(element.type, "section", "page renders after the picker resolves");
  assert.equal(readCalls.length, 5, "each read runs exactly once");
  assert.deepEqual(canCalls, [[role, "sources.manage", false]]);
});

test("workspace scope rejection starts none of the batched reads", async () => {
  const { SourcesPage, readCalls } = setup({
    activeWorkspaceIdImpl: async () => {
      throw new Error("scope unavailable (synthetic)");
    },
    searchSourcesImpl: async () => ({ statuses: {}, settings: [], pickerList: [] }),
  });

  const pagePromise = SourcesPage();
  const outcome = pagePromise.then(
    () => null,
    (error) => error,
  );
  await flush();

  assert.deepEqual(readCalls, [], "no batched read may start when scope resolution rejects");
  const error = await outcome;
  assert.match(error.message, /scope unavailable \(synthetic\)/);
});
