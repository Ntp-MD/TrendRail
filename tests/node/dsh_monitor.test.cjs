const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after, before, test } = require('node:test');
const { pathToFileURL } = require('node:url');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const SERVER_PATH = path.join(PROJECT_ROOT, 'tools', 'dsh-monitor', 'server.mjs');
const NEW_JOB_ID = '11111111-1111-4111-8111-111111111111';
const OLD_JOB_ID = '22222222-2222-4222-8222-222222222222';
const CSP = "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'";

const NEW_SPEC = `## Goal
Wire the live monitor.

## Acceptance
- Snapshot first.
- Log deltas after.`;
const OLD_SPEC = 'Old completed job.';

const VALID_EVENTS = [
  { type: 'session', sessionId: 'session-live-fixture' },
  { type: 'status', phase: 'step_start', turn: 1, step: 1 },
  { type: 'thinking', text: 'Inspecting the live fixture.' },
  {
    type: 'tool_call',
    callId: 'call-1',
    tool: 'read',
    input: { file_path: '.dsh-worker/jobs/fixture.json' }
  },
  { type: 'tool_result', callId: 'call-1', status: 'completed', result: 'ok' },
  {
    type: 'status',
    phase: 'step_end',
    turn: 1,
    step: 1,
    usage: { inputTokens: 21, outputTokens: 7, totalTokens: 28, cacheReadTokens: 3 }
  },
  { type: 'text', text: 'Everything is wired.' }
];

let fixtureRoot;
let monitor;
let baseUrl;
let newLogPath;

function jobRecord(id, overrides) {
  return {
    job_id: id,
    branch: 'fixture/branch',
    status: 'running',
    pid: process.pid,
    session_id: 'session-' + id.slice(0, 8),
    started_at: '2026-01-02T00:00:00.000Z',
    ended_at: null,
    exit_code: null,
    commit_sha: null,
    content_sha256: null,
    spec: NEW_SPEC,
    worktree: 'C:\\outside\\allowed\\worktree',
    log: 'C:\\outside\\allowed\\job.log',
    lock: 'C:\\outside\\allowed\\job.lock',
    ...overrides
  };
}

function writeFixture() {
  fs.mkdirSync(path.join(fixtureRoot, '.dsh-worker', 'jobs'), { recursive: true });
  fs.mkdirSync(path.join(fixtureRoot, '.dsh-worker', 'logs'), { recursive: true });
  fs.mkdirSync(path.join(fixtureRoot, 'tools', 'dsh-mcp'), { recursive: true });

  fs.writeFileSync(
    path.join(fixtureRoot, 'tools', 'dsh-mcp', 'opencode-go.yml'),
    [
      '- id: agent-default-model',
      '  name: "@deepseek-ai/dsh-agent-default-model"',
      '  config:',
      '    provider: opencode-go',
      '    model: deepseek-v4.1-flash',
      '- id: llm-pi-ai',
      '  config:',
      '    providers:',
      '      opencode-go:',
      '        models:',
      '          - id: deepseek-v4.1-flash',
      '            name: DeepSeek V4.1 Flash 1017',
      ''
    ].join('\n')
  );

  fs.writeFileSync(
    path.join(fixtureRoot, '.dsh-worker', 'jobs', NEW_JOB_ID + '.json'),
    JSON.stringify(jobRecord(NEW_JOB_ID, {
      branch: 'fixture/live',
      session_id: 'session-live-fixture'
    }))
  );

  fs.writeFileSync(
    path.join(fixtureRoot, '.dsh-worker', 'jobs', OLD_JOB_ID + '.json'),
    JSON.stringify(jobRecord(OLD_JOB_ID, {
      branch: 'fixture/older',
      status: 'done',
      pid: null,
      session_id: 'session-old-fixture',
      started_at: '2026-01-01T00:00:00.000Z',
      ended_at: '2026-01-01T00:01:00.000Z',
      exit_code: 0,
      commit_sha: 'a'.repeat(40),
      content_sha256: 'b'.repeat(64),
      spec: OLD_SPEC
    }))
  );

  newLogPath = path.join(fixtureRoot, '.dsh-worker', 'logs', NEW_JOB_ID + '.log');
  const lines = VALID_EVENTS.map((event) => JSON.stringify(event)).join('\n');
  fs.writeFileSync(newLogPath, lines + '\nnot-json\n{"type":"partial"');
  fs.writeFileSync(path.join(fixtureRoot, '.dsh-worker', 'logs', OLD_JOB_ID + '.log'), '');
}

function readWithTimeout(reader, timeout) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for SSE data')), timeout);
    reader.read().then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function sseReader(reader) {
  let buffer = '';
  return {
    async next(deadline) {
      for (;;) {
        const boundary = buffer.indexOf('\n\n');
        if (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          let event = 'message';
          const dataLines = [];
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
          }
          if (!dataLines.length) continue;
          return { event, data: JSON.parse(dataLines.join('\n')) };
        }

        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error('Timed out waiting for SSE data');
        const chunk = await readWithTimeout(reader, remaining);
        if (chunk.done) throw new Error('SSE stream ended early');
        buffer += Buffer.from(chunk.value).toString('utf8');
      }
    }
  };
}

before(async () => {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-monitor-'));
  writeFixture();

  const module = await import(pathToFileURL(SERVER_PATH).href);
  monitor = module.createMonitorServer({ root: fixtureRoot, port: 0, pollMs: 80 });

  await new Promise((resolve, reject) => {
    if (monitor.server.listening) {
      resolve();
      return;
    }
    monitor.server.once('listening', resolve);
    monitor.server.once('error', reject);
  });
  const address = monitor.server.address();
  assert.equal(address.address, '127.0.0.1');
  baseUrl = 'http://127.0.0.1:' + address.port;
});

after(async () => {
  if (monitor) await monitor.close();
  if (fixtureRoot) fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

test('GET / serves the self-contained HUD with the security headers', async () => {
  const response = await fetch(baseUrl + '/');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/html/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('content-security-policy'), CSP);

  const html = await response.text();
  assert.match(html, /<title>DSH Flightdeck<\/title>/);
  assert.ok(html.includes('LIVE • RUNNING'));
  assert.ok(html.includes('Proof rail'));
  assert.ok(!html.includes('innerHTML'), 'dynamic rendering must not use innerHTML');
  assert.ok(!html.includes('<script src='), 'the HUD must not load external scripts');
  assert.ok(!html.includes('<link rel="stylesheet"'), 'the HUD must not load external styles');
  assert.ok(!html.includes('https://'), 'the HUD must make no external requests');
});

test('non-GET requests are rejected with 405', async () => {
  const response = await fetch(baseUrl + '/api/jobs', { method: 'POST' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.error, 'Method not allowed');
});

test('invalid job ids are rejected with 400', async () => {
  const response = await fetch(baseUrl + '/api/jobs/not-a-uuid');
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error, 'Invalid job id');

  const streamResponse = await fetch(baseUrl + '/api/stream?job_id=not-a-uuid');
  assert.equal(streamResponse.status, 400);
});

test('GET /api/jobs returns the pinned model and sorted summaries', async () => {
  const response = await fetch(baseUrl + '/api/jobs');
  assert.equal(response.status, 200);
  const body = await response.json();

  assert.deepEqual(body.model, {
    provider: 'opencode-go',
    model: 'deepseek-v4.1-flash',
    name: 'DeepSeek V4.1 Flash 1017'
  });
  assert.equal(body.jobs.length, 2);
  assert.equal(body.jobs[0].job_id, NEW_JOB_ID);
  assert.equal(body.jobs[0].branch, 'fixture/live');
  assert.equal(body.jobs[0].live, true);
  assert.equal(body.jobs[0].steps, 1);
  assert.equal(body.jobs[0].last_phase, 'step_end');
  assert.equal(body.jobs[0].last_tool, 'read');
  assert.deepEqual(body.jobs[0].tokens, { input: 21, output: 7, total: 28, cache_read: 3 });
  assert.equal(body.jobs[1].job_id, OLD_JOB_ID);
  assert.equal(body.jobs[1].status, 'done');
  assert.equal(body.jobs[1].duration_sec, 60);
  assert.equal(body.jobs[1].commit_sha, 'a'.repeat(40));
  assert.equal(body.jobs[1].content_sha256, 'b'.repeat(64));
  assert.ok(!JSON.stringify(body).includes('outside'), 'job paths must not leak through the API');
});

test('GET /api/jobs/:id returns the exact spec and parsed JSONL events', async () => {
  const response = await fetch(baseUrl + '/api/jobs/' + NEW_JOB_ID);
  assert.equal(response.status, 200);
  const body = await response.json();

  assert.equal(body.model.name, 'DeepSeek V4.1 Flash 1017');
  assert.equal(body.job.job_id, NEW_JOB_ID);
  assert.equal(body.spec, NEW_SPEC);
  assert.equal(body.events.length, VALID_EVENTS.length);
  assert.equal(body.total_events, VALID_EVENTS.length);
  assert.equal(body.events[0].type, 'session');
  assert.equal(body.events[3].type, 'tool_call');
  assert.equal(body.events[3].tool, 'read');
  assert.equal(body.events[body.events.length - 1].text, 'Everything is wired.');
  assert.ok(!JSON.stringify(body).includes('worktree'), 'detail job paths must not leak through the API');
});

test('GET /api/stream sends a snapshot and then incremental log data', { timeout: 5000 }, async () => {
  const controller = new AbortController();
  const response = await fetch(baseUrl + '/api/stream', {
    headers: { accept: 'text/event-stream' },
    signal: controller.signal
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const reader = response.body.getReader();
  const events = sseReader(reader);

  const snapshot = await events.next(Date.now() + 2000);
  assert.equal(snapshot.event, 'snapshot');
  assert.equal(snapshot.data.model.name, 'DeepSeek V4.1 Flash 1017');
  assert.equal(snapshot.data.follow_job_id, NEW_JOB_ID);
  assert.equal(snapshot.data.jobs[0].job_id, NEW_JOB_ID);

  const liveEvent = { type: 'text', text: 'live delta' };
  fs.appendFileSync(newLogPath, '\n' + JSON.stringify(liveEvent) + '\n');

  let delta = null;
  const deadline = Date.now() + 1000;
  while (Date.now() < deadline) {
    const message = await events.next(deadline);
    if (message.event === 'log') {
      delta = message;
      break;
    }
  }
  assert.ok(delta, 'the appended JSONL line must arrive as a log event within 1000ms');
  assert.equal(delta.data.type, 'text');
  assert.equal(delta.data.text, 'live delta');

  await monitor.close();
  assert.equal(monitor.server.listening, false);

  let settleTimer = null;
  const settled = await Promise.race([
    reader.read().then(() => true, () => true),
    new Promise((resolve) => {
      settleTimer = setTimeout(() => resolve(false), 1000);
    })
  ]);
  if (settleTimer !== null) clearTimeout(settleTimer);
  assert.equal(settled, true, 'active SSE responses must terminate when close() is called');
  controller.abort();
});
