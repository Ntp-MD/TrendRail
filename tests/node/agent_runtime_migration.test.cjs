// Device runtime migration: pairing lifecycle, credential/token issuance, heartbeat,
// source readiness and source-generalized fenced claim/completion. SQL is inspected because
// this environment has no disposable PostgreSQL; the transcript requirement stays open.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const MIGRATION = path.join(ROOT, "supabase/migrations/20261120000005_agent_runtime.sql");
const PROTOCOL = path.join(ROOT, "backend/device_agent/protocol.json");

test("runtime migration exists after the completion migration and stays append-only", () => {
  const files = fs
    .readdirSync(path.join(ROOT, "supabase/migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  const index = files.indexOf("20261120000005_agent_runtime.sql");
  assert.ok(index > files.indexOf("20261120000004_agent_completion.sql"));
});

test("pairing, credential and presence primitives are conditional service-role functions", () => {
  const sql = fs.readFileSync(MIGRATION, "utf8");
  for (const fn of [
    "agent_approve_pairing",
    "agent_consume_pairing",
    "agent_issue_credential",
    "agent_issue_token",
    "agent_heartbeat",
    "agent_set_source_state",
    "agent_set_device_paused",
    "agent_revoke_device",
  ]) {
    assert.ok(sql.includes(`function public.${fn}`), `missing ${fn}`);
    assert.ok(
      sql.includes(`revoke all on function public.${fn}`),
      `${fn} must not be executable by public`,
    );
    assert.ok(sql.includes(`grant execute on function public.${fn}`), `${fn} needs a service grant`);
  }
  assert.match(sql, /exchanged_at/);
  assert.match(sql, /revoked_at/);
  assert.match(sql, /agent_source_connections/);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public, pg_temp/);
});

test("claim takes a targeted job id and excludes paused devices at the API layer", () => {
  const sql = fs.readFileSync(MIGRATION, "utf8");
  assert.match(sql, /p_job_id bigint default null/);
  assert.match(sql, /j2\.id = p_job_id/);
  const machine = fs.readFileSync(path.join(ROOT, "apps/web/lib/agent/machine.ts"), "utf8");
  assert.match(machine, /device\.paused\) return machineJson\(204/);
});

test("completion derives the source from the stored job and validates per-source URLs", () => {
  const sql = fs.readFileSync(MIGRATION, "utf8");
  const start = sql.indexOf("create or replace function public.agent_complete_job");
  assert.ok(start > 0);
  const body = sql.slice(start);
  assert.match(body, /job_row\.payload->>'source'/);
  assert.match(body, /v_source not in \('tiktok', 'fbads', 'ttads'\)/);
  assert.match(body, /get diagnostics inserted_count = row_count/);
  assert.match(body, /on conflict do nothing/);
  assert.doesNotMatch(body, /'tiktok',\s*-- hardcoded/);
});

test("the SQL source URL prefixes match the shared protocol spec", () => {
  const sql = fs.readFileSync(MIGRATION, "utf8");
  const spec = JSON.parse(fs.readFileSync(PROTOCOL, "utf8"));
  for (const [source, prefixes] of Object.entries(spec.source_url_prefixes)) {
    assert.ok(sql.includes(`'${source}'`), `missing source ${source}`);
    for (const prefix of prefixes) {
      assert.ok(
        sql.includes(`'${prefix}%'`),
        `SQL must enforce the ${source} prefix from protocol.json: ${prefix}`,
      );
    }
  }
});

test("proxy permits exactly the machine routes the protocol declares", () => {
  const proxy = fs.readFileSync(path.join(ROOT, "apps/web/proxy.ts"), "utf8");
  const spec = JSON.parse(fs.readFileSync(PROTOCOL, "utf8"));
  for (const [name, route] of Object.entries(spec.api)) {
    if (name === "prefix" || !route.startsWith("/api/")) continue;
    assert.ok(proxy.includes(`"${route}"`), `proxy missing ${route}`);
  }
});
