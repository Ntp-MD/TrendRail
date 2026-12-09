const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function loadTs(relative, mocks = {}) {
  const filename = path.join(WEB, relative);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded.require = (id) => {
    if (id === "server-only") return {};
    if (Object.hasOwn(mocks, id)) return mocks[id];
    if (id.startsWith(".")) return loadTs(path.relative(WEB, path.resolve(path.dirname(filename), `${id}.ts`)), mocks);
    if (id.startsWith("@/")) return loadTs(path.relative(WEB, path.resolve(WEB, `${id.slice(2)}.ts`)), mocks);
    return require(id);
  };
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const member = { mode: "member", workspaceId: "ws-1", accountId: "acct-1", role: "editor" };
const guest = { mode: "guest", workspaceId: null, accountId: null, role: "viewer" };

test("planner selects bounded tools and high-risk analysis", () => {
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  const aggregate = planRailRetrieval({ message: "How many items did we save?", scope: member });
  assert.ok(aggregate.tools.includes("aggregate_workspace_records"));
  assert.equal(aggregate.risk, "high");
  assert.ok(aggregate.subqueries.length <= 3);
  const compare = planRailRetrieval({ message: "Compare our competitors", scope: member });
  assert.ok(compare.tools.includes("compare_workspace_records"));
  const web = planRailRetrieval({ message: "latest coffee market news", scope: guest });
  assert.ok(web.tools.includes("search_public_web"));
  assert.ok(!web.tools.includes("search_workspace_records"));
});

test("planner denies private tools to viewers and guests", () => {
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  for (const scope of [guest, { ...member, role: "viewer" }]) {
    const plan = planRailRetrieval({ message: "show our saved records", scope });
    assert.ok(!plan.tools.includes("search_workspace_records"));
    assert.ok(!plan.tools.includes("get_workspace_context"));
  }
});

test("planner selects expected tool for all 20 labeled bilingual golden questions", () => {
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  const fixturePath = path.join(ROOT, "tests/fixtures/rail/golden-questions.json");
  const cases = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const labeled = cases.filter((entry) => Boolean(entry.expectedTool));
  assert.equal(labeled.length, 20);

  for (const entry of labeled) {
    const plan = planRailRetrieval({ message: entry.question, scope: entry.scope });
    assert.ok(
      plan.tools.includes(entry.expectedTool),
      `${entry.id} (${entry.question}): expected ${entry.expectedTool}, got ${JSON.stringify(plan.tools)}`,
    );
  }

  for (const entry of cases.filter((item) =>
    ["scope_guest", "scope_viewer"].includes(item.category),
  )) {
    const plan = planRailRetrieval({ message: entry.question, scope: entry.scope });
    assert.ok(
      !plan.tools.some((tool) =>
        [
          "aggregate_workspace_records",
          "compare_workspace_records",
          "get_workspace_record",
          "search_workspace_records",
          "get_workspace_context",
        ].includes(tool),
      ),
      `${entry.id} leaked private tools: ${JSON.stringify(plan.tools)}`,
    );
  }

  const hours = planRailRetrieval({ message: "เปิดกี่โมง", scope: member });
  assert.ok(!hours.tools.includes("aggregate_workspace_records"));
});

test("hybrid turns: small talk, generic advice, and ordinary creative stay conversational with zero tools", () => {
  const { routeRailTurn } = loadTs("lib/rail/retrieval.ts");
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  const chatHistoryEn = [
    { role: "user", content: "Can we chat? I sell coffee." },
    { role: "assistant", content: "Sure, we can chat." },
  ];
  const chatHistoryTh = [
    { role: "user", content: "คุยเล่นกันหน่อย ฉันขายกาแฟ" },
    { role: "assistant", content: "ได้เลย คุยเล่นกัน" },
  ];
  const cases = [
    // Ordinary small talk with incidental "I/today" (EN + TH).
    ["Hi, how are you today? I had coffee this morning.", []],
    ["Hello! I am feeling tired today.", []],
    ["สวัสดีครับ วันนี้เป็นไงบ้าง ฉันเหนื่อยนิดหน่อยวันนี้", []],
    // "hi" greeting prefix must not swallow longer English words.
    ["History is fun today, I learned about it.", []],
    ["High five, I am happy today.", []],
    // Casual contextual follow-ups after ordinary chat.
    ["What about today?", chatHistoryEn],
    ["แล้ววันนี้ล่ะ?", chatHistoryTh],
    // Broad "I want to check/save" chatter is not an action request.
    ["I want to check how you're doing today.", []],
    ["I want to save this conversation.", []],
    ["I think I want to save money someday.", []],
    // History alone never activates tools for a plain greeting turn.
    [
      "How are you today?",
      [
        { role: "user", content: "Create a to-do to follow up" },
        { role: "assistant", content: "Done." },
      ],
    ],
    // Generic Thai pricing advice (contains ใหม่) needs no lookup.
    ["ช่วยแนะนำวิธีคิดราคาเมนูใหม่", []],
    // Mixed greeting + generic weekly focus advice stays conversational,
    // even after a greeting turn (no fact fetch, no tools).
    [
      "สวัสดีครับ สัปดาห์นี้ควรโฟกัสอะไร โปรดตอบเป็นภาษาอังกฤษ",
      [
        { role: "user", content: "สวัสดี" },
        { role: "assistant", content: "สวัสดีค่ะ วันนี้อยากคุยเรื่องอะไรดีคะ?" },
      ],
    ],
    // Ordinary creative requests stay conversational.
    ["Write a caption for our lunch promo.", []],
    ["ช่วยเขียนแคปชันโปรโมชันให้หน่อย", []],
    ["Create a caption for lunch.", []],
  ];
  for (const [message, history] of cases) {
    const route = routeRailTurn({ message, history });
    assert.equal(route.kind, "conversation", `${message}: ${JSON.stringify(route)}`);
    assert.equal(route.priorUserMessage, null, message);
    const plan = planRailRetrieval({ message, scope: member, history });
    assert.deepEqual(plan.tools, [], `${message}: ${JSON.stringify(plan.tools)}`);
  }
  // The greeting matcher leaves "History"/"High" intact (no mixed opener).
  for (const message of ["History is fun today, I learned about it.", "High five, I am happy today."]) {
    assert.equal(routeRailTurn({ message }).mixedOpener, false, message);
  }
});

test("hybrid turns: workspace facts, mixed greetings, public queries, and saved-figure creative are factual", () => {
  const { routeRailTurn } = loadTs("lib/rail/retrieval.ts");
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  // [message, history, expectedTool|null, mixedOpener]
  const cases = [
    // Concrete workspace metrics (EN + TH).
    ["How many items did we save?", [], "aggregate_workspace_records", false],
    ["ยอดขายของเราเดือนนี้เท่าไร", [], "search_workspace_records", false],
    // Mixed greeting plus facts (EN + TH).
    ["Hi, what records did we save?", [], "search_workspace_records", true],
    ["สวัสดีครับ รายการที่เราบันทึกไว้มีอะไรบ้าง", [], "search_workspace_records", true],
    // A "hi"-initial word keeps its full shape ahead of a factual clause.
    ["Highlight: how many items did we save?", [], "aggregate_workspace_records", false],
    // Public time-sensitive queries (EN + TH), incl. the coffee-news case.
    ["What is the latest coffee market news today?", [], "search_public_web", false],
    ["ข่าวร้านกาแฟล่าสุดมีอะไร", [], "search_public_web", false],
    // Creative requests that explicitly need actual saved figures.
    ["Write a caption using our actual saved lunch price.", [], "search_workspace_records", false],
    [
      "ช่วยเขียนแคปชันโปรโมชันโดยใช้ราคาจากรายการที่เราบันทึกไว้",
      [],
      "search_workspace_records",
      false,
    ],
    // Workspace facts win over generic advice when saved figures are named.
    ["แนะนำวิธีคิดราคาจากต้นทุนที่เราบันทึกไว้", [], null, false],
  ];
  for (const [message, history, expectedTool, mixedOpener] of cases) {
    const route = routeRailTurn({ message, history });
    assert.equal(route.kind, "factual", `${message}: ${JSON.stringify(route)}`);
    assert.equal(route.mixedOpener, mixedOpener, message);
    if (expectedTool) {
      const plan = planRailRetrieval({ message, scope: member, history });
      assert.ok(
        plan.tools.includes(expectedTool),
        `${message}: expected ${expectedTool}, got ${JSON.stringify(plan.tools)}`,
      );
    }
  }
  // A short follow-up inherits a factual prior, with its referent attached.
  const followUpHistory = [
    { role: "user", content: "What records did we save?" },
    { role: "assistant", content: "You saved coffee market news." },
  ];
  const followUp = routeRailTurn({ message: "And what about today?", history: followUpHistory });
  assert.equal(followUp.kind, "factual");
  assert.equal(followUp.priorUserMessage, "What records did we save?");
  const followUpPlan = planRailRetrieval({
    message: "And what about today?",
    scope: member,
    history: followUpHistory,
  });
  assert.ok(followUpPlan.tools.includes("search_workspace_records"));
});

test("hybrid turns: explicit add/create todo requests are actions in English and Thai", () => {
  const { routeRailTurn } = loadTs("lib/rail/retrieval.ts");
  const cases = [
    "Create a to-do to follow up.",
    "Add a todo: follow up with the supplier.",
    "Please add a task to check prices.",
    "Can you add a todo to follow up?",
    "Hi, create a to-do to follow up.",
    "สร้างรายการติดตามผลให้หน่อย",
    "เพิ่มรายการงานให้หน่อย",
    "ช่วยสร้าง to-do ให้หน่อย",
    "สร้างงานติดตามลูกค้าให้หน่อย",
  ];
  for (const message of cases) {
    assert.equal(routeRailTurn({ message }).kind, "action", message);
  }
  assert.equal(routeRailTurn({ message: "Hi, create a to-do to follow up." }).mixedOpener, true);
});

test("hybrid turns: no action inheritance, opt-out retained, and scope denial blocks private tools", () => {
  const { routeRailTurn, wantsWebOptOut } = loadTs("lib/rail/retrieval.ts");
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  const privateTools = [
    "aggregate_workspace_records",
    "compare_workspace_records",
    "get_workspace_record",
    "search_workspace_records",
    "get_workspace_context",
  ];
  // A short follow-up after an action turn stays conversational (EN + TH).
  const actionHistories = [
    [
      { role: "user", content: "Create a to-do to follow up" },
      { role: "assistant", content: "Done." },
    ],
    [
      { role: "user", content: "สร้างรายการติดตามผลให้หน่อย" },
      { role: "assistant", content: "สร้างแล้วค่ะ" },
    ],
  ];
  for (const history of actionHistories) {
    for (const message of ["What about today?", "แล้ววันนี้ล่ะ?"]) {
      const route = routeRailTurn({ message, history });
      assert.equal(route.kind, "conversation", `${message} after action: ${JSON.stringify(route)}`);
      assert.equal(route.priorUserMessage, null, message);
      assert.deepEqual(planRailRetrieval({ message, scope: member, history }).tools, [], message);
    }
  }
  // Web opt-out is retained: still a factual turn, recognisably opted out.
  for (const message of [
    "What is the latest coffee news today? Don't search the web.",
    "ข่าวล่าสุดวันนี้ ไม่ต้องค้นเว็บ",
  ]) {
    assert.equal(routeRailTurn({ message }).kind, "factual", message);
    assert.equal(wantsWebOptOut(message), true, message);
    assert.equal(routeRailTurn({ message: "What is the latest coffee news today?" }).kind, "factual");
  }
  // True scope denial: guests/viewers get no private tools; a member editor does.
  const question = "What records did we save?";
  assert.equal(routeRailTurn({ message: question }).kind, "factual");
  for (const scope of [guest, { ...member, role: "viewer" }]) {
    const plan = planRailRetrieval({ message: question, scope });
    assert.ok(
      !plan.tools.some((tool) => privateTools.includes(tool)),
      `${JSON.stringify(scope)} leaked ${JSON.stringify(plan.tools)}`,
    );
  }
  assert.ok(
    planRailRetrieval({ message: question, scope: member }).tools.includes(
      "search_workspace_records",
    ),
  );
});

test("tool authority: public search/check/find are factual, workspace search and true workflows stay action, bare assent never acts", () => {
  const { routeRailTurn } = loadTs("lib/rail/retrieval.ts");
  const { planRailRetrieval } = loadTs("lib/rail/planner.ts");
  // A leading search/check/find verb alone is a public lookup: factual, so the
  // evidence pipeline verifies or abstains instead of the Jarvis tool loop.
  const factualCases = [
    "Search the web for the latest public lunch offers",
    "Check today's weather",
    "Find the latest public lunch offers",
    "Look up today's weather",
    "ค้นหาข่าวล่าสุดวันนี้",
    "เช็คสภาพอากาศวันนี้",
  ];
  for (const message of factualCases) {
    const route = routeRailTurn({ message });
    assert.equal(route.kind, "factual", `${message}: ${JSON.stringify(route)}`);
  }
  assert.ok(
    planRailRetrieval({ message: factualCases[0], scope: member }).tools.includes(
      "search_public_web",
    ),
  );

  // Explicit read-only workspace workflows keep the action route.
  const workspaceActionCases = [
    "Search workspace records for Sakura and summarize the matches",
    "ค้นหารายการที่บันทึกไว้และสรุปผลให้หน่อย",
  ];
  for (const message of workspaceActionCases) {
    assert.equal(routeRailTurn({ message }).kind, "action", message);
  }
  assert.ok(
    planRailRetrieval({ message: workspaceActionCases[0], scope: member }).tools.includes(
      "search_workspace_records",
    ),
  );

  // True create/add/sweep/collect/save/publish workflows keep the action route.
  const trueWorkflowCases = [
    "Create a to-do to follow up.",
    "Save the lunch promo for our workspace.",
    "Publish a dashboard brief about lunch offers.",
    "Sweep competitor prices today.",
    "Collect competitor prices today.",
    "Run a sweep for competitor prices.",
    "บันทึกโปรโมชันนี้ให้หน่อย",
    "เผยแพร่สรุปโปรโมชันให้หน่อย",
    "กวาดราคาคู่แข่งวันนี้",
    "ต้องการให้บันทึกสรุปวันนี้",
  ];
  for (const message of trueWorkflowCases) {
    assert.equal(routeRailTurn({ message }).kind, "action", message);
  }

  // Bare assent without a trusted exact token never gives the model tools,
  // and history may never confer action authority on it.
  const assentMessages = ["Go ahead", "Confirm", "Do it now", "ยืนยัน"];
  const assentHistories = [
    [],
    [
      { role: "user", content: "Search workspace records for Sakura and summarize the matches" },
      { role: "assistant", content: "Searching your workspace records." },
    ],
    [
      { role: "user", content: "สร้างรายการติดตามผลให้หน่อย" },
      { role: "assistant", content: "สร้างแล้วค่ะ" },
    ],
    [
      { role: "user", content: "What records did we save?" },
      { role: "assistant", content: "You saved coffee market news." },
    ],
  ];
  for (const history of assentHistories) {
    for (const message of assentMessages) {
      const route = routeRailTurn({ message, history });
      assert.equal(route.kind, "conversation", `${message}: ${JSON.stringify(route)}`);
      assert.notEqual(route.kind, "action", message);
      assert.equal(route.priorUserMessage, null, message);
      assert.deepEqual(planRailRetrieval({ message, scope: member, history }).tools, [], message);
    }
  }
});
