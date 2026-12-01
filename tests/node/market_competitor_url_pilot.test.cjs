const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { EventEmitter } = require("node:events");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

function load(relative, mocks = {}) {
  const source = readFileSync(path.join(__dirname, "../../apps/web", relative), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", compiled)(exports, (name) => mocks[name] ?? require(name));
  return exports;
}

const sourcePath = "lib/analysis/competitor-url-source.ts";
const source = load(sourcePath);

test("price extraction uses the named THB offer and fails closed on ambiguity", () => {
  const metadata = '<script type="application/ld+json">{"@type":"MenuItem","name":"Lunch Set","offers":{"@type":"Offer","price":"119","priceCurrency":"THB"}}</script>';
  assert.equal(source.extractPilotPrice(metadata, "Lunch Set").value, 119);
  assert.equal(source.extractPilotPrice(metadata, "LUNCH SET").excerpt, "Lunch Set — 119 THB");
  const unrelated = '<script type="application/ld+json">{"@type":"Organization","name":"Lunch Set","price":"119","priceCurrency":"THB"}</script>';
  assert.notEqual(source.extractPilotPrice(unrelated, "Lunch Set").status, "ok");
  assert.equal(source.extractPilotPrice("<p>ชุดอาหารกลางวัน ฿99</p>", "ชุดอาหารกลางวัน").value, 99);
  assert.equal(source.extractPilotPrice("<p>Lunch Set THB 99 or THB 119</p>", "Lunch Set").status, "ambiguous");
  assert.equal(source.extractPilotPrice("<p>Family Lunch Set THB 119</p>", "Lunch Set").status, "field_not_found");
  assert.equal(source.extractPilotPrice('<div id="app"></div><script src="app.js"></script>', "Lunch Set").status, "unsupported");
});

test("DNS destinations outside the public address policy are rejected before any connection", async () => {
  const { fetchPilotPage } = load(sourcePath, {
    "node:dns/promises": { lookup: async () => [{ address: "10.0.0.1", family: 4 }] },
    "node:https": { request: () => assert.fail("a private address must never reach the transport") },
  });
  assert.equal((await fetchPilotPage("https://menu.fixture.com/lunch")).status, "unsupported");
});

test("each redirect is screened before the next connection and transport uses the verified address", async () => {
  const connected = [];
  const { fetchPilotPage } = load(sourcePath, {
    "node:dns/promises": {
      lookup: async (host) => [{ address: host === "menu.fixture.com" ? "93.184.216.34" : "10.0.0.1", family: 4 }],
    },
    "node:https": {
      request(options, onResponse) {
        connected.push(options);
        const req = new EventEmitter();
        req.end = () => onResponse({
          statusCode: 302, headers: { location: "https://redirect.fixture.com/menu" }, destroy() {},
        });
        return req;
      },
    },
  });
  assert.equal((await fetchPilotPage("https://menu.fixture.com/lunch")).status, "unsupported");
  assert.deepEqual(connected.map(({ hostname, servername }) => ({ hostname, servername })),
    [{ hostname: "93.184.216.34", servername: "menu.fixture.com" }]);
});

test("unauthorized, viewer, cross-workspace and Mockup requests never reach storage", async () => {
  const workspaceId = "00000000-0000-0000-0000-000000000001";
  let mode = "guest";
  const prohibited = () => assert.fail("storage is outside the authorization boundary");
  const { POST } = load("app/api/overview/competitor-url/route.ts", {
    "@/lib/analysis/competitor-url-source": source,
    "@/lib/data/competitor-url-pilot": { checkCompetitorUrl: prohibited, saveCompetitorUrlTarget: prohibited },
    "@/lib/variant": { assertWritable() { if (mode === "mockup") throw new Error(); } },
    "@/lib/workspaces/scoped": {
      activeWorkspaceId: async () => mode === "guest" ? null : workspaceId,
      requireActorId: async () => workspaceId,
      requireWorkspacePermission: async () => { if (mode === "viewer") throw new Error(); },
    },
  });
  for (mode of ["guest", "viewer", "cross-workspace", "mockup"]) {
    const request = new Request("https://app.fixture.com/api/overview/competitor-url", {
      method: "POST",
      headers: { origin: "https://app.fixture.com", "content-type": "application/json" },
      body: JSON.stringify({
        kind: "check", workspaceId: mode === "cross-workspace" ? "another" : workspaceId,
        targetId: workspaceId, idempotencyKey: "fixture-request-01",
      }),
    });
    assert.equal((await POST(request)).status, 403, mode);
  }
});

test("manual checks keep the last successful price and replay completed requests without fetching", async () => {
  const records = [];
  const fetches = [99, 119, 119, null];
  const workspaceId = "workspace-a";
  const targetId = "target-a";
  const url = "https://menu.fixture.com/lunch";
  const query = (table) => {
    let rows = table === "competitor_url_targets"
      ? [{ id: targetId, workspace_id: workspaceId, canonical_url: url, offer_label: "Lunch Set", "competitors.confirmed": true }]
      : [...records].reverse();
    let mutation;
    const builder = {
      select: () => builder,
      eq(key, value) { rows = rows.filter((row) => row[key] === value); return builder; },
      in(key, values) { rows = rows.filter((row) => values.includes(row[key])); return builder; },
      lt() { rows = []; return builder; },
      order: () => builder,
      limit(count) { rows = rows.slice(0, count); return builder; },
      insert(value) {
        if (records.some((row) => row.idempotency_key === value.idempotency_key ||
          (row.target_id === value.target_id && row.status === "running"))) {
          mutation = { data: null, error: { code: "23505" } };
          return builder;
        }
        const row = { ...value, status: "running", id: String(records.length + 1) };
        records.push(row);
        rows = [row];
        return builder;
      },
      update(value) { mutation = value; return builder; },
      single() {
        if (mutation?.error) return mutation;
        return { data: Object.assign(rows[0], mutation ?? {}), error: null };
      },
      maybeSingle: () => ({ data: rows[0] ?? null, error: null }),
      then(resolve) { resolve({ data: rows, error: null }); },
    };
    return builder;
  };
  const { checkCompetitorUrl, readCompetitorUrlResult } = load("lib/data/competitor-url-pilot.ts", {
    "server-only": {},
    "@/lib/supabase/server": { supabaseAdmin: () => ({ from: query }) },
    "@/lib/variant": {},
    "@/lib/workspaces/scoped": {},
    "@/lib/analysis/competitor-url-source": {
      ...source,
      fetchPilotPage: async () => {
        assert.ok(fetches.length, "replayed checks must never fetch");
        const value = fetches.shift();
        return value === null ? { status: "read_failed" } :
          { status: "ok", body: `<p>Lunch Set THB ${value}</p>`, httpStatus: 200 };
      },
    },
  });
  for (const [index, expected] of ["baseline", "changed", "unchanged", "read_failed"].entries()) {
    const result = await checkCompetitorUrl(workspaceId, targetId, `fixture-request-0${index}`);
    assert.equal(result.status, expected);
    if (expected === "read_failed") assert.equal(result.previous.value, 119);
  }
  assert.equal((await checkCompetitorUrl(workspaceId, targetId, "fixture-request-01")).previous.value, 99);
  assert.equal(await checkCompetitorUrl("workspace-b", targetId, "fixture-request-01"), null);
  assert.equal(records.length, 4);

  const running = { id: "run-other-tab", workspace_id: workspaceId, target_id: targetId,
    status: "running", idempotency_key: "first-tab-request", created_at: new Date().toISOString() };
  records.push(running);
  const conflict = await checkCompetitorUrl(workspaceId, targetId, "second-tab-request");
  assert.equal(conflict.status, "running");
  assert.equal(conflict.runId, running.id);
  running.status = "failed";
  assert.equal((await readCompetitorUrlResult(workspaceId, targetId, conflict.runId)).status, "failed");
  assert.equal(await readCompetitorUrlResult("workspace-b", targetId, conflict.runId), null);
  assert.equal(records.length, 5);
});
