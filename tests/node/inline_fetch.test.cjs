// Inline Search Now: the runner claims the job atomically with a lease, keeps completion
// guarded by lease ownership, and never reports a phantom success when collection produced
// no items but hit errors. Dispatch also resolves one scope (keyword over profile).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relativePath, mocks = {}) {
  const filename = path.resolve(__dirname, "..", "..", relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id === "@/lib/data/sources") return load("apps/web/lib/data/sources.ts");
    if (id === "server-only") return {};
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const OWNER = "owner-user-0000";
const WORKSPACE = "workspace-0000";

/**
 * Fake jobs table. `claim` is the conditional `update(...).eq(id).eq(status).select("id")`;
 * every other update is a lease-guarded patch awaited without `.select`.
 */
function deps({ mergeResult, collectErrors = [], claimSucceeds = true } = {}) {
  const patches = [];
  const claims = [];
  const client = {
    from: () => ({
      update: (body) => {
        const filters = [];
        const builder = {
          eq: (column, value) => {
            filters.push([column, value]);
            return builder;
          },
          select: async () => {
            claims.push({ body, filters });
            return { data: claimSucceeds ? [{ id: 9 }] : [], error: null };
          },
          then: (resolve, reject) =>
            Promise.resolve({ data: null, error: null }).then(resolve, reject),
        };
        const originalThen = builder.then;
        builder.then = (resolve, reject) => {
          patches.push({ body, filters });
          return originalThen(resolve, reject);
        };
        return builder;
      },
    }),
  };
  const mocks = {
    "@/lib/supabase/server": { supabaseAdmin: () => client },
    "@/lib/log-event": { logEvent: () => {} },
    "@/lib/agent/devices": { assertDeviceForSession: async () => {} },
    "@/lib/agent/config": { isDeviceAgentEnabled: () => false },
    "@/lib/agent/scope": { validateDeviceScope: () => ({ ok: true }) },
    "./merge": { mergeItems: async () => mergeResult },
    "./sources": {
      collectYoutube: async () => ({
        items: [{ url: "https://e.com/a", title: "T" }],
        errors: collectErrors,
      }),
      collectGnews: async () => ({ items: [], errors: [] }),
      collectGoogleTrends: async () => ({
        items: [{ url: "https://trends.google.com/trends/explore?geo=TH&q=AI", title: "AI" }],
        errors: [],
      }),
      collectWikipedia: async () => ({
        items: [{ url: "https://th.wikipedia.org/wiki/AI", title: "AI" }],
        errors: [],
      }),
    },
  };
  return { patches, claims, mocks };
}

function loadRunner(mocks) {
  return load("apps/web/lib/collect/run-fetch.ts", mocks);
}

const scope = {
  jobId: 9,
  q: "AI",
  sources: ["youtube"],
  maxAgeDays: 30,
  workspaceId: WORKSPACE,
  ownerId: OWNER,
};

test("the runner claims a queued job atomically and stamps a lease", async () => {
  const { claims, mocks } = deps({ mergeResult: { added: 1, duplicates: 0, errors: [] } });
  await loadRunner(mocks).runInlineFetch(scope);

  assert.equal(claims.length, 1);
  assert.equal(claims[0].body.status, "running");
  assert.equal(claims[0].body.lease_owner, "inline:9");
  assert.ok(!Number.isNaN(Date.parse(claims[0].body.lease_until)));
  assert.deepEqual(
    claims[0].filters.filter(([column]) => column === "status"),
    [["status", "queued"]],
  );
});

test("a job claimed by another runner is left alone", async () => {
  const { patches, mocks } = deps({
    claimSucceeds: false,
    mergeResult: { added: 1, duplicates: 0, errors: [] },
  });
  await loadRunner(mocks).runInlineFetch(scope);
  assert.equal(patches.length, 0);
});

test("terminal updates are guarded by lease ownership", async () => {
  const { patches, mocks } = deps({ mergeResult: { added: 2, duplicates: 0, errors: [] } });
  await loadRunner(mocks).runInlineFetch(scope);
  const final = patches[patches.length - 1];
  assert.equal(final.body.status, "done");
  assert.deepEqual(
    final.filters.filter(([column]) => column === "lease_owner"),
    [["lease_owner", "inline:9"]],
  );
});

test("zero items plus an error finishes the job as error", async () => {
  const { patches, mocks } = deps({
    mergeResult: { added: 0, duplicates: 0, errors: ["upsert: boom"] },
  });
  await loadRunner(mocks).runInlineFetch(scope);
  const final = patches[patches.length - 1];
  assert.equal(final.body.status, "error");
  assert.match(final.body.error, /upsert: boom/);
  assert.equal(final.body.lease_owner, null);
});

test("items written despite a warning still finishes as done", async () => {
  const { patches, mocks } = deps({
    mergeResult: { added: 3, duplicates: 0, errors: ["minor warning"] },
  });
  await loadRunner(mocks).runInlineFetch(scope);
  const final = patches[patches.length - 1];
  assert.equal(final.body.status, "done");
  assert.match(final.body.error, /minor warning/);
});

test("a clean collect finishes as done with no error", async () => {
  const { patches, mocks } = deps({ mergeResult: { added: 5, duplicates: 0, errors: [] } });
  await loadRunner(mocks).runInlineFetch(scope);
  const final = patches[patches.length - 1];
  assert.equal(final.body.status, "done");
  assert.equal(final.body.error, null);
});

test("a thrown collect failure ends the job in error instead of leaving it running", async () => {
  const { patches, mocks } = deps({ mergeResult: { added: 0, duplicates: 0, errors: [] } });
  mocks["./merge"] = {
    mergeItems: async () => {
      throw new Error("db down");
    },
  };
  await loadRunner(mocks).runInlineFetch(scope);
  const final = patches[patches.length - 1];
  assert.equal(final.body.status, "error");
  assert.match(final.body.error, /db down/);
});

test("Playwright-only selection leaves the job for the worker (no inline claim)", async () => {
  const { patches, claims, mocks } = deps({ mergeResult: { added: 0, duplicates: 0, errors: [] } });
  await loadRunner(mocks).runInlineFetch({ ...scope, sources: ["ttads"] });
  assert.equal(patches.length, 0);
  assert.equal(claims.length, 0);
});

test("google_trends and wikipedia dispatch inline and finish done", async () => {
  const seen = [];
  const { patches, mocks } = deps({ mergeResult: { added: 2, duplicates: 0, errors: [] } });
  mocks["./sources"] = {
    collectYoutube: async () => ({ items: [], errors: [] }),
    collectGnews: async () => ({ items: [], errors: [] }),
    collectGoogleTrends: async (q) => {
      seen.push(["google_trends", q]);
      return { items: [{ url: "https://trends.google.com/trends/explore?geo=TH&q=AI", title: "AI" }], errors: [] };
    },
    collectWikipedia: async (q) => {
      seen.push(["wikipedia", q]);
      return { items: [{ url: "https://th.wikipedia.org/wiki/AI", title: "AI" }], errors: [] };
    },
  };
  await loadRunner(mocks).runInlineFetch({
    ...scope,
    sources: ["google_trends", "wikipedia"],
  });
  assert.deepEqual(seen, [
    ["google_trends", "AI"],
    ["wikipedia", "AI"],
  ]);
  const final = patches[patches.length - 1];
  assert.equal(final.body.status, "done");
  assert.equal(final.body.total, 2);
});

test("removed web source leaves the job for the worker like other non-inline sources", async () => {
  const { patches, claims, mocks } = deps({ mergeResult: { added: 0, duplicates: 0, errors: [] } });
  mocks["./sources"] = {
    collectYoutube: async () => ({ items: [], errors: [] }),
    collectGnews: async () => ({ items: [], errors: [] }),
    collectGoogleTrends: async () => ({ items: [], errors: [] }),
    collectWikipedia: async () => ({ items: [], errors: [] }),
  };
  await loadRunner(mocks).runInlineFetch({
    ...scope,
    sources: ["web"],
  });
  assert.equal(patches.length, 0);
  assert.equal(claims.length, 0);
});

function dispatchHarness() {
  const calls = { jobs: [], inline: [] };
  const afterCallbacks = [];
  const form = new FormData();
  const actions = load("apps/web/app/live/actions.ts", {
    "@/lib/data/live": { listProfiles: async () => [{ id: "profile-1", sources: ["youtube"] }, { id: "disabled", sources: ["fbads"] }] },
    "@/lib/data/search-sources": { getSearchSources: async () => ({ pickerList: [{ key: "youtube" }] }) },
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "next/server": {
      after: (callback) => {
        afterCallbacks.push(callback);
      },
    },
    "@/lib/collect/run-fetch": {
      canRunHostedFetch: (keywords, sources) => keywords.length > 0 && sources.every((source) => source === "youtube"),
      runInlineFetch: async (scopeIn) => {
        calls.inline.push(scopeIn);
      },
    },
    "@/lib/data/jobs": {
      createFetchJob: async (payload) => {
        calls.jobs.push(payload);
        return 41;
      },
    },
    "@/lib/log-event": { logEvent: () => {} },
    "@/lib/agent/devices": { assertDeviceForSession: async () => {} },
    "@/lib/agent/config": { isDeviceAgentEnabled: () => false },
    "@/lib/agent/scope": { validateDeviceScope: () => ({ ok: true }) },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => null }) }) }),
      }),
    },
    "@/lib/toast": { flashToast: async () => {} },
    "@/lib/variant": { assertWritable: () => {} },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async () => {},
      writeScope: async () => ({ workspaceId: WORKSPACE, ownerId: OWNER }),
    },
  });
  return { actions, calls, afterCallbacks, form };
}

test("keyword plus profile dispatches the keyword scope consistently", async () => {
  const { actions, calls, afterCallbacks, form } = dispatchHarness();
  form.set("q", "SEO");
  form.set("profile", "profile-1");
  form.set("mode", "public");
  form.set("fresh", "30");
  form.append("src", "youtube");

  await assert.rejects(actions.enqueueFetch(null, form), /REDIRECT:\/live\?job=41/);
  assert.equal(calls.jobs.length, 1);
  assert.equal(calls.jobs[0].profile_id, undefined);
  assert.equal(calls.jobs[0].q, "SEO");
  assert.equal(afterCallbacks.length, 1, "the keyword scope must run the inline collector");
  await afterCallbacks[0]();
  assert.equal(calls.inline.length, 1);
  assert.equal(calls.inline[0].q, "SEO");
});

test("a profile without a keyword cannot queue a hosted fallback job", async () => {
  const { actions, calls, afterCallbacks, form } = dispatchHarness();
  form.set("profile", "profile-1");
  form.set("mode", "public");
  form.set("fresh", "30");
  form.append("src", "youtube");

  assert.equal((await actions.enqueueFetch(null, form)).field, "sources");
  assert.equal(calls.jobs.length, 0);
  assert.equal(afterCallbacks.length, 0);
});

test("the animated form receives a receipt only after a valid job is created", async () => {
  const { actions, calls, form } = dispatchHarness();
  form.set("receipt", "1");
  assert.equal((await actions.enqueueFetch(null, form)).field, "q");
  assert.equal(calls.jobs.length, 0);
  form.set("q", "SEO");
  form.append("src", "youtube");
  assert.deepEqual(await actions.enqueueFetch(null, form), { jobId: 41 });
  assert.equal(calls.jobs.length, 1);
  assert.equal(calls.jobs[0].execution_target, "hosted");
});

test("a source disabled since opening the dropdown cannot queue a keyword job", async () => {
  const { actions, calls, form } = dispatchHarness();
  form.set("q", "SEO");
  form.append("src", "youtube");
  form.append("src", "fbads");
  assert.equal((await actions.enqueueFetch(null, form)).field, "sources");
  assert.equal(calls.jobs.length, 0);
});

test("a saved profile cannot queue work for a source outside the picker", async () => {
  const { actions, calls, form } = dispatchHarness();
  form.set("profile", "disabled");
  assert.equal((await actions.enqueueFetch(null, form)).field, "sources");
  assert.equal(calls.jobs.length, 0);
});

test("a profile with keywords and inline sources dispatches inline via after()", async () => {
  const calls = { jobs: [], inline: [] };
  const afterCallbacks = [];
  const form = new FormData();
  const actions = load("apps/web/app/live/actions.ts", {
    "@/lib/data/live": {
      listProfiles: async () => [
        { id: "kw-profile", keywords: ["lunch", "coffee"], sources: ["youtube"] },
      ],
    },
    "@/lib/data/search-sources": { getSearchSources: async () => ({ pickerList: [{ key: "youtube" }] }) },
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": {
      redirect: (url) => {
        throw new Error(`REDIRECT:${url}`);
      },
    },
    "next/server": {
      after: (callback) => {
        afterCallbacks.push(callback);
      },
    },
    "@/lib/collect/run-fetch": {
      canRunHostedFetch: () => true,
      runInlineFetch: async (scopeIn) => {
        calls.inline.push(scopeIn);
      },
    },
    "@/lib/data/jobs": {
      createFetchJob: async (payload) => {
        calls.jobs.push(payload);
        return 52;
      },
    },
    "@/lib/log-event": { logEvent: () => {} },
    "@/lib/agent/devices": { assertDeviceForSession: async () => {} },
    "@/lib/agent/config": { isDeviceAgentEnabled: () => false },
    "@/lib/agent/scope": { validateDeviceScope: () => ({ ok: true }) },
    "@/lib/supabase/server": {
      supabaseAdmin: () => ({
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => null }) }) }),
      }),
    },
    "@/lib/toast": { flashToast: async () => {} },
    "@/lib/variant": { assertWritable: () => {} },
    "@/lib/workspaces/scoped": {
      requireWorkspacePermission: async () => {},
      writeScope: async () => ({ workspaceId: WORKSPACE, ownerId: OWNER }),
    },
  });
  form.set("profile", "kw-profile");
  form.set("fresh", "7");

  await assert.rejects(actions.enqueueFetch(null, form), /REDIRECT:\/live\?job=52/);
  assert.equal(calls.jobs[0].profile_id, "kw-profile");
  assert.equal(afterCallbacks.length, 1);
  await afterCallbacks[0]();
  assert.equal(calls.inline.length, 1);
  assert.deepEqual(calls.inline[0].keywords, ["lunch", "coffee"]);
  assert.equal(calls.inline[0].profileId, "kw-profile");
});

test("multi-keyword inline fetch merges each keyword and hands mixed Playwright sources back to queued", async () => {
  const seen = [];
  const merged = [];
  const { patches, mocks } = deps({ mergeResult: { added: 1, duplicates: 0, errors: [] } });
  mocks["./sources"] = {
    collectYoutube: async (kw) => {
      seen.push(["youtube", kw]);
      return { items: [{ url: `https://e.com/${kw}`, title: kw }], errors: [] };
    },
    collectGnews: async () => ({ items: [], errors: [] }),
    collectGoogleTrends: async (kw) => {
      seen.push(["google_trends", kw]);
      return { items: [{ url: `https://trends/${kw}`, title: kw }], errors: [] };
    },
    collectWikipedia: async () => ({ items: [], errors: [] }),
  };
  mocks["./merge"] = {
    mergeItems: async (items, kw) => {
      merged.push([kw, items.length]);
      return { added: items.length, duplicates: 0, errors: [] };
    },
  };

  await loadRunner(mocks).runInlineFetch({
    ...scope,
    q: "lunch",
    keywords: ["lunch", "*"],
    profileId: "kw-profile",
    sources: ["youtube", "google_trends", "tiktok"],
  });

  assert.deepEqual(seen, [
    ["youtube", "lunch"],
    ["google_trends", "lunch"],
    ["google_trends", "*"],
  ]);
  assert.deepEqual(merged, [
    ["lunch", 2],
    ["*", 1],
  ]);
  const final = patches[patches.length - 1];
  assert.equal(final.body.status, "queued");
  assert.deepEqual(final.body.payload, {
    profile_id: "kw-profile",
    sources: ["tiktok"],
    max_age_days: 30,
  });
});
