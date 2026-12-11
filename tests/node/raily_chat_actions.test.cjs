// Raily human status copy + 1-click chat actions: STATUS_COPY wording,
// hidden raw tool-call UI, share-route guards, and pure payload helpers.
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

const handlerSource = fs.readFileSync(path.join(web, "lib/rail/handler.ts"), "utf8");
const railChatSource = fs.readFileSync(
  path.join(web, "components/rail/rail-chat.tsx"),
  "utf8",
);
const knowledgeHubSource = fs.readFileSync(
  path.join(web, "components/workspace/knowledge-hub.tsx"),
  "utf8",
);
const shareRouteSource = fs.readFileSync(
  path.join(web, "app/api/workspace/share/route.ts"),
  "utf8",
);

test("STATUS_COPY running_tool uses human copy with no tool wording; SSE phase stays running_tool", () => {
  const block = handlerSource.match(/const STATUS_COPY = \{([\s\S]*?)\n\};/);
  assert.ok(block, "STATUS_COPY block must exist");
  const values = [...block[1].matchAll(/text(?:Th|En):\s*"([^"]*)"/g)].map((match) => match[1]);
  assert.equal(values.length, 10, "every STATUS_COPY entry keeps Th + En copy");
  for (const value of values) {
    assert.doesNotMatch(value, /tool/i, `STATUS_COPY copy must not mention tools: ${value}`);
    assert.doesNotMatch(value, /เครื่องมือ/, `STATUS_COPY copy must not mention เครื่องมือ: ${value}`);
  }
  assert.match(handlerSource, /กำลังตรวจข้อมูลที่เกี่ยวข้อง\u2026/);
  assert.match(handlerSource, /Checking relevant information\u2026/);
  assert.match(handlerSource, /phase:\s*"running_tool"/);
});

test("rail-chat.tsx does not render the raw rail-tools list but keeps tool_result parsing", () => {
  assert.doesNotMatch(railChatSource, /rail-tools/);
  assert.doesNotMatch(railChatSource, /tool\.tool\.replaceAll/);
  assert.doesNotMatch(railChatSource, /t\("อ่านได้"\)|t\("อ่านไม่ได้"\)/);
  assert.match(railChatSource, /event\.type === "tool_result"/);
});

// --- Pure payload helpers ---------------------------------------------------

const chatActions = loadTs(path.join(web, "lib/workspace-rag/chat-actions.ts"));

test("buildTaskPayloadFromReply caps title/rationale, keeps priority medium, and falls back cleanly", () => {
  const payload = chatActions.buildTaskPayloadFromReply(
    "  ## ตรวจราคากาแฟในอโศก  ",
    "ราคาเฉลี่ยอยู่ที่ 199 บาทค่ะ",
  );
  assert.equal(payload.title, "ตรวจราคากาแฟในอโศก");
  assert.match(payload.rationale, /คำถาม: ## ตรวจราคากาแฟในอโศก/);
  assert.match(payload.rationale, /คำตอบ: ราคาเฉลี่ยอยู่ที่ 199 บาทค่ะ/);
  assert.equal(payload.priority, "medium");

  const long = chatActions.buildTaskPayloadFromReply("ก".repeat(600), "ข".repeat(1200));
  assert.ok(long.title.length <= 280, `title ${long.title.length} <= 280`);
  assert.ok(long.rationale.length <= 950, `rationale ${long.rationale.length} <= 950`);
  assert.equal(long.priority, "medium");

  const fromReply = chatActions.buildTaskPayloadFromReply("", "คำตอบแรก\nบรรทัดสอง");
  assert.equal(fromReply.title, "คำตอบแรก");

  const empty = chatActions.buildTaskPayloadFromReply("", "");
  assert.equal(empty.title, "งานจากคำตอบ Raily");
  assert.equal(empty.priority, "medium");
});

test("buildBriefPayloadFromReply is a note with Raily Brief title and markdown body", () => {
  const now = new Date("2026-01-15T08:00:00.000Z");
  const payload = chatActions.buildBriefPayloadFromReply(
    "สรุปเทรนด์กาแฟให้หน่อย",
    "เทรนด์กาแฟปีนี้เน้นเมนูเย็นค่ะ",
    now,
  );
  assert.equal(payload.source_type, "note");
  assert.ok(payload.title.startsWith("Raily Brief: "));
  assert.match(payload.title, /สรุปเทรนด์กาแฟให้หน่อย/);
  assert.equal(payload.source_name, payload.title);
  assert.match(payload.text, /^# Raily Brief: /);
  assert.match(payload.text, /2026-01-15T08:00:00\.000Z/);
  assert.match(payload.text, /## คำถาม\n\nสรุปเทรนด์กาแฟให้หน่อย/);
  assert.match(payload.text, /## คำตอบจาก Raily\n\nเทรนด์กาแฟปีนี้เน้นเมนูเย็นค่ะ/);
  assert.equal(payload.content, payload.text);

  const empty = chatActions.buildBriefPayloadFromReply("", "", now);
  assert.equal(empty.title, "Raily Brief: บันทึกจาก Raily");
  assert.equal(empty.source_type, "note");
});

test("extractShareKeywordsFromReply returns up to 5 deduped meaningful keywords", () => {
  const keywords = chatActions.extractShareKeywordsFromReply(
    "Coffee price in Asok Bangkok the",
    "The coffee coffee price price lunch Bangkok market trends and the drinks",
  );
  assert.ok(keywords.length >= 1 && keywords.length <= 5);
  assert.equal(new Set(keywords).size, keywords.length);
  assert.ok(keywords.includes("coffee"));
  assert.ok(keywords.includes("price"));
  assert.equal(keywords.includes("the"), false);
  assert.equal(keywords.includes("and"), false);

  const thai = chatActions.extractShareKeywordsFromReply(
    "ราคา กาแฟ อโศก",
    "ราคา กาแฟ อโศก เพิ่มขึ้นเล็กน้อยค่ะ",
  );
  assert.ok(thai.length >= 1 && thai.length <= 5);
  assert.ok(thai.includes("กาแฟ"));

  assert.deepEqual(chatActions.extractShareKeywordsFromReply("", ""), []);
});

// --- Share route guards + behaviour ------------------------------------------

const sharesCore = loadTs(path.join(web, "lib/workspaces/shares-core.ts"));
const expiryCore = loadTs(path.join(web, "lib/workspaces/expiry.ts"));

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

function viewerContext() {
  const context = ownerContext();
  context.workspace.isOwner = false;
  context.workspace.roleName = "viewer";
  context.workspace.permissions = ["items.view"];
  context.workspace.role = { permissions: ["items.view"] };
  return context;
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
    "@/lib/variant": {
      assertWritable: () => {
        if (state.writable === false) {
          throw new Error("Read-only deployment: writes are disabled");
        }
      },
    },
    "@/lib/workspaces/context": {
      getWorkspaceContext: async () => state.context,
    },
    "@/lib/workspaces/permissions": {
      can: (role, permission, isOwner) =>
        Boolean(isOwner || role?.permissions?.includes(permission)),
    },
    "@/lib/workspaces/shares": {
      createWorkspaceShare: async (input) => {
        state.createCalls.push(input);
        return "tok-test-123";
      },
    },
    "@/lib/workspaces/shares-core": sharesCore,
    "@/lib/workspaces/expiry": expiryCore,
  });
}

function shareRequest(body) {
  return new Request("https://trendrail.example/api/workspace/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("share route source keeps nodejs runtime, force-dynamic, no-store, and guard calls", () => {
  assert.match(shareRouteSource, /export const runtime = "nodejs"/);
  assert.match(shareRouteSource, /export const dynamic = "force-dynamic"/);
  assert.match(shareRouteSource, /"Cache-Control":\s*"no-store"/);
  assert.match(shareRouteSource, /assertWritable\(\)/);
  assert.match(shareRouteSource, /workspaceContext\(\)/);
  assert.match(shareRouteSource, /assertPermission\(context,\s*"sharing\.manage"\)/);
  assert.match(shareRouteSource, /normalizeKeywordScope/);
  assert.match(shareRouteSource, /isShareExpiryDays/);
  assert.match(shareRouteSource, /createWorkspaceShare/);
  assert.match(shareRouteSource, /"\/share\/" \+ token/);
});

test("share route denies viewer without sharing.manage with 403 forbidden and never creates", async () => {
  const state = { writable: true, context: viewerContext(), createCalls: [] };
  const { POST } = loadShareRoute(state);
  const response = await POST(shareRequest({ keywords: ["coffee"] }));
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { ok: false, code: "forbidden" });
  assert.equal(state.createCalls.length, 0);
});

test("share route returns 401 forbidden when workspace context is missing", async () => {
  const state = {
    writable: true,
    context: { enabled: true, accountId: null, memberships: [], workspace: null },
    createCalls: [],
  };
  const { POST } = loadShareRoute(state);
  const response = await POST(shareRequest({ keywords: ["coffee"] }));
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { ok: false, code: "forbidden" });
  assert.equal(state.createCalls.length, 0);
});

test("share route returns 403 forbidden when writes are disabled (assertWritable)", async () => {
  const state = { writable: false, context: ownerContext(), createCalls: [] };
  const { POST } = loadShareRoute(state);
  const response = await POST(shareRequest({ keywords: ["coffee"] }));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { ok: false, code: "forbidden" });
  assert.equal(state.createCalls.length, 0);
});

test("share route creates with defaults: 7 days, downloads off, normalized keywords", async () => {
  const state = { writable: true, context: ownerContext(), createCalls: [] };
  const { POST } = loadShareRoute(state);
  const response = await POST(shareRequest({ keywords: ["coffee", "price", "coffee"] }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    ok: true,
    token: "tok-test-123",
    url: "/share/tok-test-123",
    expiresInDays: 7,
  });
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

test("share route accepts string keywords with explicit days and downloads", async () => {
  const state = { writable: true, context: ownerContext(), createCalls: [] };
  const { POST } = loadShareRoute(state);
  const response = await POST(
    shareRequest({ keywords: "กาแฟ, อโศก, กาแฟ", days: 30, allowDownloads: true }),
  );
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.expiresInDays, 30);
  assert.equal(data.url, "/share/tok-test-123");
  assert.deepEqual(state.createCalls[0].keywords, ["กาแฟ", "อโศก"]);
  assert.equal(state.createCalls[0].days, 30);
  assert.equal(state.createCalls[0].allowDownloads, true);
});

test("share route rejects invalid expiry days without creating", async () => {
  const state = { writable: true, context: ownerContext(), createCalls: [] };
  const { POST } = loadShareRoute(state);
  const response = await POST(shareRequest({ keywords: ["coffee"], days: 5 }));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { ok: false, code: "invalid_request" });
  assert.equal(state.createCalls.length, 0);
});

// --- Knowledge hub action bar (static contract) ------------------------------

test("knowledge-hub stores prompt and renders the 1-click action bar with calm notices", () => {
  assert.match(knowledgeHubSource, /prompt\?: string/);
  assert.match(knowledgeHubSource, /prompt: trimmed/);
  for (const label of ["สร้างงาน", "บันทึกเป็น Brief", "สร้างลิงก์แชร์", "คัดลอกลิงก์", "คัดลอกแล้ว"]) {
    assert.ok(knowledgeHubSource.includes(label), `missing label ${label}`);
  }
  for (const endpoint of ["/api/lead/todos", "/api/workspace/knowledge", "/api/workspace/share"]) {
    assert.ok(knowledgeHubSource.includes(endpoint), `missing endpoint ${endpoint}`);
  }
  assert.match(knowledgeHubSource, /variant="outline"/);
  assert.match(knowledgeHubSource, /size="sm"/);
  assert.match(knowledgeHubSource, /min-h-11/);
  assert.match(knowledgeHubSource, /className="flex flex-wrap gap-2"/);
  assert.match(knowledgeHubSource, /aria-busy=/);
  assert.match(knowledgeHubSource, /role="status"/);
  assert.match(knowledgeHubSource, /href="\/live"/);
  assert.match(knowledgeHubSource, /href="\/live\/knowledge"/);
  assert.match(
    knowledgeHubSource,
    /buildTaskPayloadFromReply|buildBriefPayloadFromReply|extractShareKeywordsFromReply/,
  );
  assert.doesNotMatch(knowledgeHubSource, /!important/);
  assert.doesNotMatch(knowledgeHubSource, /style=\{/);
});
