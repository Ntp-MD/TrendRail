// Share answer snapshot normalization + share route `answer` handling; fixtures only.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.resolve(__dirname, "..", "..");
const web = path.join(root, "apps/web");

function loadTs(filename, mocks = {}) {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith("@/")) return loadTs(path.join(web, `${id.slice(2)}.ts`), mocks);
    if (id.startsWith(".")) return loadTs(path.resolve(path.dirname(filename), `${id}.ts`), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

// Pure normalization only: the Supabase client must never be touched here.
const shares = loadTs(path.join(web, "lib/workspaces/shares.ts"), {
  "@/lib/supabase/server": {
    supabaseAdmin: () => {
      throw new Error("supabase must not be called in normalization tests");
    },
  },
});

test("normalizeShareAnswerSnapshot trims a valid snapshot and derives sourceDomain from the hostname", () => {
  const before = Date.now();
  const snapshot = shares.normalizeShareAnswerSnapshot({
    question: "  ราคากาแฟในอโศกเป็นอย่างไร?  ",
    reply: "  ราคาเฉลี่ยอยู่ที่ 199 บาทค่ะ  ",
    sources: [
      {
        title: "  กาแฟอโศก  ",
        url: "  https://www.example.com/coffee  ",
        sourceDomain: "not-the-hostname.example",
      },
      { title: "   ", url: "https://news.example.org/story" },
    ],
    createdAt: "2000-01-01T00:00:00.000Z",
  });
  const after = Date.now();

  assert.ok(snapshot, "valid input must normalize");
  assert.equal(snapshot.question, "ราคากาแฟในอโศกเป็นอย่างไร?");
  assert.equal(snapshot.reply, "ราคาเฉลี่ยอยู่ที่ 199 บาทค่ะ");
  assert.deepEqual(snapshot.sources, [
    { title: "กาแฟอโศก", url: "https://www.example.com/coffee", sourceDomain: "example.com" },
    { title: "news.example.org", url: "https://news.example.org/story", sourceDomain: "news.example.org" },
  ]);
  assert.match(snapshot.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const createdAt = Date.parse(snapshot.createdAt);
  assert.ok(createdAt >= before && createdAt <= after, `createdAt ${snapshot.createdAt} is server time`);
});

test("normalizeShareAnswerSnapshot returns null for empty question/reply and non-objects", () => {
  assert.equal(shares.normalizeShareAnswerSnapshot(null), null);
  assert.equal(shares.normalizeShareAnswerSnapshot(undefined), null);
  assert.equal(shares.normalizeShareAnswerSnapshot("junk"), null);
  assert.equal(shares.normalizeShareAnswerSnapshot(42), null);
  assert.equal(shares.normalizeShareAnswerSnapshot([]), null);
  assert.equal(shares.normalizeShareAnswerSnapshot({}), null);
  assert.equal(shares.normalizeShareAnswerSnapshot({ question: "   ", reply: "คำตอบ" }), null);
  assert.equal(shares.normalizeShareAnswerSnapshot({ question: "คำถาม", reply: "  " }), null);
  assert.equal(shares.normalizeShareAnswerSnapshot({ question: 42, reply: "คำตอบ" }), null);
  assert.equal(shares.normalizeShareAnswerSnapshot({ question: "คำถาม" }), null);
});

test("normalizeShareAnswerSnapshot truncates oversize question, reply, and source titles without throwing", () => {
  const snapshot = shares.normalizeShareAnswerSnapshot({
    question: " q ".repeat(600),
    reply: "r".repeat(13000),
    sources: [{ title: "t".repeat(400), url: "https://example.com/long" }],
  });
  assert.ok(snapshot);
  assert.equal(snapshot.question.length, 1000);
  assert.equal(snapshot.question, " q ".repeat(600).trim().slice(0, 1000));
  assert.equal(snapshot.reply.length, 12000);
  assert.equal(snapshot.reply, "r".repeat(12000));
  assert.equal(snapshot.sources[0].title.length, 300);
  assert.equal(snapshot.sources[0].title, "t".repeat(300));
});

test("normalizeShareAnswerSnapshot keeps only unique https sources, at most 8", () => {
  const snapshot = shares.normalizeShareAnswerSnapshot({
    question: "คำถาม",
    reply: "คำตอบ",
    sources: [
      { title: "Secure", url: "https://www.example.com/a" },
      { title: "Insecure", url: "http://example.com/b" },
      { title: "Other scheme", url: "ftp://example.com/c" },
      { title: "Broken", url: "not a url" },
      { title: "Duplicate", url: "https://www.example.com/a" },
      "junk",
      null,
      { title: "Second", url: "https://example.org/d" },
    ],
  });
  assert.ok(snapshot);
  assert.deepEqual(snapshot.sources, [
    { title: "Secure", url: "https://www.example.com/a", sourceDomain: "example.com" },
    { title: "Second", url: "https://example.org/d", sourceDomain: "example.org" },
  ]);

  const many = shares.normalizeShareAnswerSnapshot({
    question: "คำถาม",
    reply: "คำตอบ",
    sources: Array.from({ length: 10 }, (_, i) => ({
      title: `Source ${i}`,
      url: `https://example.com/${i}`,
    })),
  });
  assert.ok(many);
  assert.equal(many.sources.length, 8);
  assert.equal(many.sources[7].url, "https://example.com/7");

  const noSources = shares.normalizeShareAnswerSnapshot({
    question: "คำถาม",
    reply: "คำตอบ",
    sources: "not-an-array",
  });
  assert.deepEqual(noSources.sources, []);
});

// --- Share route: non-object `answer` rejected, normalized snapshot passed ---

function ownerContext() {
  return {
    enabled: true,
    accountId: "acct-1",
    memberships: [],
    workspace: {
      workspaceId: "ws-1",
      name: "Test Workspace",
      slug: "ws-1",
      ownerId: "acct-1",
      isOwner: true,
      roleName: "admin",
      permissions: ["sharing.manage"],
      role: { permissions: ["sharing.manage"] },
    },
  };
}

function loadShareRoute(state) {
  return loadTs(path.join(web, "app/api/workspace/share/route.ts"), {
    "next/server": {
      NextResponse: {
        json: (data, init = {}) =>
          new Response(JSON.stringify(data), {
            status: init.status ?? 200,
            headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
          }),
      },
    },
    "@/lib/variant": { assertWritable: () => {} },
    "@/lib/workspaces/context": { getWorkspaceContext: async () => state.context },
    "@/lib/workspaces/permissions": {
      can: (role, permission, isOwner) =>
        Boolean(isOwner || role?.permissions?.includes(permission)),
    },
    "@/lib/workspaces/shares": {
      createWorkspaceShare: async (input) => {
        state.createCalls.push(input);
        return "tok-test-123";
      },
      normalizeShareAnswerSnapshot: shares.normalizeShareAnswerSnapshot,
    },
  });
}

function shareRequest(body) {
  return new Request("https://trendrail.example/api/workspace/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("share route rejects a non-object answer with 400 invalid_request and never creates", async () => {
  for (const answer of ["not-an-object", 42, ["array"], true]) {
    const state = { context: ownerContext(), createCalls: [] };
    const { POST } = loadShareRoute(state);
    const response = await POST(shareRequest({ keywords: ["coffee"], answer }));
    assert.equal(response.status, 400, `answer=${JSON.stringify(answer)}`);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { ok: false, code: "invalid_request" });
    assert.equal(state.createCalls.length, 0);
  }
});

test("share route passes the normalized snapshot to createWorkspaceShare", async () => {
  const state = { context: ownerContext(), createCalls: [] };
  const { POST } = loadShareRoute(state);
  const before = Date.now();
  const response = await POST(
    shareRequest({
      keywords: ["coffee"],
      answer: {
        question: "  คำถาม?  ",
        reply: "  คำตอบ  ",
        sources: [
          { title: "แหล่งที่มา", url: "https://www.example.com/a" },
          { title: "ไม่ปลอดภัย", url: "http://example.com/b" },
        ],
      },
    }),
  );
  const after = Date.now();
  assert.equal(response.status, 200);
  assert.equal(state.createCalls.length, 1);
  const answer = state.createCalls[0].answer;
  assert.ok(answer, "normalized answer must be passed through");
  assert.equal(answer.question, "คำถาม?");
  assert.equal(answer.reply, "คำตอบ");
  assert.deepEqual(answer.sources, [
    { title: "แหล่งที่มา", url: "https://www.example.com/a", sourceDomain: "example.com" },
  ]);
  const createdAt = Date.parse(answer.createdAt);
  assert.ok(createdAt >= before && createdAt <= after);
});

test("share route without answer keeps the keyword-only create call unchanged", async () => {
  const state = { context: ownerContext(), createCalls: [] };
  const { POST } = loadShareRoute(state);
  const response = await POST(shareRequest({ keywords: ["coffee", "price"] }));
  assert.equal(response.status, 200);
  assert.deepEqual(state.createCalls, [
    {
      workspaceId: "ws-1",
      keywords: ["coffee", "price"],
      days: 7,
      allowDownloads: false,
      createdBy: "acct-1",
    },
  ]);
});
