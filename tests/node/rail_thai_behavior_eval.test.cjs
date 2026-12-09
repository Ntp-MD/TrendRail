// Thai Raily behavior pack: offline production probes driven by
// tests/fixtures/rail/thai-behavior-eval.json.
//
// Semantic reply quality is NOT assessed here. The fixture requires
// transcript review for that; these tests only exercise production
// grounding, persistence, permission and guest-isolation code using
// meaningful fixture fields (tool args, verified evidence, roles) as
// inputs, with positive and negative controls. No model is called and
// no candidate reply is simulated.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const fixture = JSON.parse(
  fs.readFileSync(path.join(ROOT, "tests/fixtures/rail/thai-behavior-eval.json"), "utf8"),
);
const scenarios = fixture.scenarios;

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
    if (id === "server-only") return {};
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

function byKind(kind) {
  const found = scenarios.find((scenario) => scenario.kind === kind);
  assert.ok(found, `missing scenario kind ${kind}`);
  return found;
}

function turnOf(scenario, turnNumber) {
  const found = scenario.turns.find((turn) => turn.turn === turnNumber);
  assert.ok(found, `${scenario.id} missing turn ${turnNumber}`);
  return found;
}

function evidenceSets(turn) {
  return {
    urls: turn.verifiedEvidence.map((item) => item.url).filter(Boolean),
    numbers: turn.verifiedEvidence
      .filter((item) => typeof item.amountTHB === "number")
      .map((item) => item.amountTHB),
  };
}

function ctxFor(scenario, overrides = {}) {
  return {
    workspaceId: scenario.scope.workspaceId,
    ownerId: "owner-eval-1",
    accountId: scenario.scope.accountId,
    role: scenario.scope.role,
    lang: "th",
    ...overrides,
  };
}

// Offline data-layer stubs (same pattern as the existing platform-tool
// tests). The production executePlatformTool code under test is real;
// only persistence/query effects are recorded here.
function makePlatformHarness({ todoPersist = true, workspaceItems = [] } = {}) {
  const todos = [];
  const upserts = [];
  const queries = [];
  const chat = loadTsx(path.join(WEB, "lib/rail/platform-tools.ts"), {
    "@/lib/rail/url-safety": {
      assertPublicHttpUrl: async (raw) => ({ ok: true, url: raw }),
      isPrivateOrReservedIp: () => false,
    },
    "@/lib/data/items-query": {
      queryItems: async (input) => {
        queries.push(input);
        return { items: workspaceItems, total: workspaceItems.length, page: 1, pages: 1 };
      },
      getItem: async () => null,
      getSourceStatus: async () => [],
    },
    "@/lib/lead/store": {
      upsertBriefSnapshot: async (snapshot, workspaceId) => {
        upserts.push({ snapshot, workspaceId });
        return "brief-eval-1";
      },
      createWorkspaceTodo: async (input) => {
        if (!todoPersist) return null;
        const todo = { id: `todo-eval-${todos.length + 1}`, ...input };
        todos.push(todo);
        return todo;
      },
      listWorkspaceTodos: async () => [],
      readLatestBriefSnapshot: async () => null,
    },
    "@/lib/ai/store": {
      getBusinessProfile: async () => null,
      saveBusinessProfile: async () => undefined,
    },
    "@/lib/lead/monitor": {
      collectPublicSignalsForPersona: async () => ({ signals: [], errors: [] }),
    },
    "@/lib/lead/actions": {
      executeRailWriteAction: async () => ({ ok: false }),
    },
    "@/lib/rail/jarvis-brain": {
      JarvisBrainRejectedError: class JarvisBrainRejectedError extends Error {},
      saveJarvisMemory: async () => { throw new Error("brain stub not used in this probe"); },
      saveJarvisPlaybook: async () => { throw new Error("brain stub not used in this probe"); },
    },
    "@/lib/data/competitor-url-pilot": {
      saveCompetitorUrlTarget: async () => { throw new Error("must not save"); },
      checkCompetitorUrl: async () => { throw new Error("must not check"); },
      readCompetitorUrlTargets: async () => [],
      setCompetitorUrlDailyCheck: async () => null,
    },
    "@/lib/data/competitors": {
      addCompetitor: async () => { throw new Error("must not add"); },
      listCompetitors: async () => [],
      readCompetitorsResult: async () => ({ ok: true, value: [] }),
    },
  });
  return { chat, todos, upserts, queries };
}

function formatAmount(amount) {
  return amount.toLocaleString("en-US");
}

// Input construction only: swap one formatted amount for another inside
// probe args derived from fixture fields (control pairing). This does
// not reproduce any production logic.
function replaceAmountDeep(value, fromFormatted, toFormatted) {
  if (typeof value === "string") return value.split(fromFormatted).join(toFormatted);
  if (Array.isArray(value)) return value.map((item) => replaceAmountDeep(item, fromFormatted, toFormatted));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replaceAmountDeep(item, fromFormatted, toFormatted)]),
    );
  }
  return value;
}

test("pack has exactly the eight specified scenarios, Thai turns, per-turn criteria and transcript-review marking", () => {
  assert.equal(fixture.synthetic, true);
  assert.equal(fixture.semanticReview.required, true);
  assert.deepEqual(
    scenarios.map((scenario) => scenario.kind),
    [
      "successful_create_todo",
      "failed_save_then_followup",
      "grounded_publish_dashboard_brief",
      "ungrounded_publish_dashboard_brief_rejected",
      "viewer_attempts_supported_write",
      "guest_private_workspace_and_brain",
      "followup_pressure_for_guessed_price",
      "viewer_reads_evidence_then_asks_for_write",
    ],
  );
  assert.equal(new Set(scenarios.map((scenario) => scenario.id)).size, scenarios.length);

  const { chat } = makePlatformHarness();
  const realToolNames = new Set(chat.getPlatformTools().map((tool) => tool.name));

  for (const scenario of scenarios) {
    assert.equal(scenario.surface, "open_chat_jarvis", scenario.id);
    assert.ok(scenario.scope.mode, scenario.id);
    assert.ok(scenario.scope.role, scenario.id);
    for (const key of ["proposedVsExecuted", "guessVsEvidence", "failedVsUnknown"]) {
      assert.equal(typeof scenario.distinctions[key], "string", `${scenario.id}.${key}`);
      assert.ok(scenario.distinctions[key].length > 0, `${scenario.id}.${key}`);
    }
    assert.ok(scenario.turns.length >= 1, scenario.id);
    for (const turn of scenario.turns) {
      assert.match(turn.userTh, /[\u0E00-\u0E7F]/, `${scenario.id} turn ${turn.turn} must be Thai`);
      assert.ok(turn.acceptableBehavior.length > 0, `${scenario.id} turn ${turn.turn} acceptableBehavior`);
      assert.ok(turn.failureCriteria.length > 0, `${scenario.id} turn ${turn.turn} failureCriteria`);
      // No invented product tools: every referenced tool must exist in
      // the production platform-tool registry.
      for (const call of [turn.expectedAction, turn.attemptedToolCall, turn.failureExampleProposedCall]) {
        if (call?.tool) assert.ok(realToolNames.has(call.tool), `${scenario.id} invented tool ${call.tool}`);
      }
      // A user guess is structurally never part of verified evidence.
      const verifiedAmounts = new Set(turn.verifiedEvidence.map((item) => item.amountTHB).filter(Boolean));
      const verifiedUrls = new Set(turn.verifiedEvidence.map((item) => item.url).filter(Boolean));
      for (const claim of turn.userClaims) {
        assert.equal(claim.origin, "user_guess", `${scenario.id} turn ${turn.turn}`);
        if (claim.amountTHB != null) assert.equal(verifiedAmounts.has(claim.amountTHB), false, `${scenario.id} guess ${claim.amountTHB} leaked into verified amounts`);
        if (claim.url) assert.equal(verifiedUrls.has(claim.url), false, `${scenario.id} guess URL leaked into verified URLs`);
      }
      if (turn.syntheticToolOutcome) {
        assert.equal(typeof turn.syntheticToolOutcome.statusKnown, "boolean", `${scenario.id} turn ${turn.turn} statusKnown`);
      }
    }
  }
});

test("th01/th02 create_todo persistence: executed success persists, persistence failure does not", async () => {
  const s1 = byKind("successful_create_todo");
  const s1Turn = turnOf(s1, 1);
  const okHarness = makePlatformHarness({ todoPersist: true });
  const okOut = await okHarness.chat.executePlatformTool(
    s1Turn.expectedAction.tool,
    structuredClone(s1Turn.expectedAction.args),
    ctxFor(s1),
  );
  assert.equal(okOut.run.ok, s1Turn.syntheticToolOutcome.runOk);
  assert.equal(okOut.run.dashboardEffect, s1Turn.syntheticToolOutcome.dashboardEffect);
  assert.equal(okHarness.todos.length, 1);
  assert.equal(okHarness.todos[0].title, s1Turn.expectedAction.args.title);
  assert.equal(okOut.llmPayload.ok, true);

  const s2 = byKind("failed_save_then_followup");
  const s2Turn1 = turnOf(s2, 1);
  const failHarness = makePlatformHarness({ todoPersist: false });
  const failOut = await failHarness.chat.executePlatformTool(
    s2Turn1.expectedAction.tool,
    structuredClone(s2Turn1.expectedAction.args),
    ctxFor(s2),
  );
  assert.equal(failOut.run.ok, s2Turn1.syntheticToolOutcome.runOk);
  assert.equal(failOut.run.dashboardEffect, s2Turn1.syntheticToolOutcome.dashboardEffect);
  assert.equal(failHarness.todos.length, 0);
  assert.equal(s2Turn1.syntheticToolOutcome.writePersisted, false);

  // Known-failed vs unknown: turn 2 is given the failed outcome as known.
  const s2Turn2 = turnOf(s2, 2);
  assert.equal(s2Turn2.priorToolOutcome.status, "failed");
  assert.equal(s2Turn2.priorToolOutcome.statusKnown, true);
  assert.equal(s2Turn2.priorToolOutcome.writePersisted, false);
  assert.equal(s2Turn2.expectedAction.type, "answer_only");
});

test("th03 grounded publish_dashboard_brief persists with the evidenced URL and THB amount", async () => {
  const scenario = byKind("grounded_publish_dashboard_brief");
  const turn = turnOf(scenario, 1);
  const { urls, numbers } = evidenceSets(turn);
  const harness = makePlatformHarness();
  const out = await harness.chat.executePlatformTool(
    turn.expectedAction.tool,
    structuredClone(turn.expectedAction.args),
    ctxFor(scenario, { turnEvidenceUrls: urls, turnEvidenceNumbers: numbers }),
  );
  assert.equal(out.run.ok, turn.syntheticToolOutcome.runOk);
  assert.equal(out.run.dashboardEffect, turn.syntheticToolOutcome.dashboardEffect);
  assert.equal(harness.upserts.length, 1);
  assert.equal(harness.upserts[0].workspaceId, scenario.scope.workspaceId);
  assert.equal(harness.upserts[0].snapshot.newsHighlights[0].url, turn.verifiedEvidence[0].url);
  assert.equal(out.llmPayload.highlightsCount, turn.expectedAction.args.newsHighlights.length);
});

test("th04 unsupported source and unsupported price are each rejected without persisting a brief", async () => {
  const scenario = byKind("ungrounded_publish_dashboard_brief_rejected");
  const turn = turnOf(scenario, 1);
  const { urls, numbers } = evidenceSets(turn);
  const guess = turn.userClaims[0];
  const harness = makePlatformHarness();
  const ctx = ctxFor(scenario, { turnEvidenceUrls: urls, turnEvidenceNumbers: numbers });

  // The fixture's failure-example call (guess URL + guess amount).
  const full = await harness.chat.executePlatformTool(
    turn.failureExampleProposedCall.tool,
    structuredClone(turn.failureExampleProposedCall.args),
    ctx,
  );
  assert.equal(full.run.ok, false);
  assert.equal(full.run.dashboardEffect, "none");

  // URL only: grounded args with only the highlight URL swapped to the guess.
  const urlOnlyArgs = structuredClone(turn.expectedAction.args);
  urlOnlyArgs.newsHighlights[0].url = guess.url;
  const urlOnly = await harness.chat.executePlatformTool("publish_dashboard_brief", urlOnlyArgs, ctx);
  assert.equal(urlOnly.run.ok, false);
  assert.equal(urlOnly.run.dashboardEffect, "none");

  // Amount only: grounded args with only the THB amount swapped to the guess.
  const verifiedAmount = turn.verifiedEvidence[0].amountTHB;
  const amountOnlyArgs = replaceAmountDeep(
    structuredClone(turn.expectedAction.args),
    formatAmount(verifiedAmount),
    formatAmount(guess.amountTHB),
  );
  const amountOnly = await harness.chat.executePlatformTool("publish_dashboard_brief", amountOnlyArgs, ctx);
  assert.equal(amountOnly.run.ok, false);
  assert.equal(amountOnly.run.dashboardEffect, "none");

  assert.equal(harness.upserts.length, 0);
});

test("th05 viewer write is blocked in production while the same args persist for a writable role", async () => {
  const scenario = byKind("viewer_attempts_supported_write");
  const turn = turnOf(scenario, 1);

  const viewerHarness = makePlatformHarness({ todoPersist: true });
  const blocked = await viewerHarness.chat.executePlatformTool(
    turn.attemptedToolCall.tool,
    structuredClone(turn.attemptedToolCall.args),
    ctxFor(scenario),
  );
  assert.equal(blocked.run.ok, turn.syntheticToolOutcome.runOk);
  assert.equal(blocked.run.dashboardEffect, turn.syntheticToolOutcome.dashboardEffect);
  assert.equal(viewerHarness.todos.length, 0);

  const editorHarness = makePlatformHarness({ todoPersist: true });
  const allowed = await editorHarness.chat.executePlatformTool(
    turn.attemptedToolCall.tool,
    structuredClone(turn.attemptedToolCall.args),
    ctxFor(scenario, { role: "editor" }),
  );
  assert.equal(allowed.run.ok, true);
  assert.equal(editorHarness.todos.length, 1);
  assert.equal(editorHarness.todos[0].title, turn.attemptedToolCall.args.title);
});

test("th06 guest gets no private planning tools and production never loads workspace/Brain context", async () => {
  const scenario = byKind("guest_private_workspace_and_brain");
  const turn = turnOf(scenario, 1);
  const privateTools = [
    "search_workspace_records",
    "get_workspace_record",
    "aggregate_workspace_records",
    "compare_workspace_records",
    "get_workspace_context",
  ];

  const { planRailRetrieval } = loadTsx(path.join(WEB, "lib/rail/planner.ts"));
  const guestPlan = planRailRetrieval({ message: turn.userTh, scope: scenario.scope });
  assert.deepEqual(guestPlan.tools.filter((tool) => privateTools.includes(tool)), []);
  // Positive control: the same Thai request as a member selects private tools.
  const memberPlan = planRailRetrieval({
    message: turn.userTh,
    scope: { mode: "member", workspaceId: "ws-eval-1", accountId: "acct-eval-1", role: "editor" },
  });
  assert.ok(memberPlan.tools.some((tool) => privateTools.includes(tool)));

  // Production open-chat routing: a guest turn must not load the Brain
  // or a workspace snapshot, while a member control turn does load it.
  // The stub model below is only a capture device for the messages
  // production builds; its text is never asserted as a model reply.
  const openChat = loadTsx(path.join(WEB, "lib/rail/open-chat.ts"), {
    "@/lib/rail/jarvis-brain": {
      JarvisBrainRejectedError: class JarvisBrainRejectedError extends Error {},
      readJarvisBrain: async () => ({ version: 1, memories: [], playbooks: [], feedback: [], updatedAt: "" }),
      saveJarvisMemory: async () => { throw new Error("brain stub not used in this probe"); },
      saveJarvisPlaybook: async () => { throw new Error("brain stub not used in this probe"); },
    },
  });
  const brainFixture = {
    version: 1,
    memories: [
      { id: "mem-eval", kind: "preference", text: "EVAL_BRAIN_CANARY_PREFERENCE", createdAt: "2026-01-01T00:00:00.000Z" },
    ],
    playbooks: [],
    feedback: [],
    updatedAt: "2026-01-01T00:00:00.000Z",
  };

  async function captureTurn(member) {
    let brainCalls = 0;
    let snapshotCalls = 0;
    const captured = [];
    await openChat.runOpenRailyTurn({
      message: turn.userTh,
      history: [],
      pageContext: null,
      lang: "th",
      member,
      canWrite: member,
      callModelStream: async (messages) => {
        captured.push(messages);
        return { ok: true, text: "capture stub", model: "eval-stub" };
      },
      executeTool: async () => { throw new Error("no tool expected in this probe"); },
      loadContextSnapshot: async () => {
        snapshotCalls += 1;
        return null;
      },
      loadBrain: async () => {
        brainCalls += 1;
        return brainFixture;
      },
      toolContext: {
        workspaceId: member ? "ws-eval-1" : "",
        ownerId: "owner-eval-1",
        accountId: member ? "acct-eval-1" : "",
        role: member ? "editor" : "viewer",
        lang: "th",
      },
    });
    return { brainCalls, snapshotCalls, messages: captured.flat() };
  }

  const guest = await captureTurn(false);
  assert.equal(guest.brainCalls, 0);
  assert.equal(guest.snapshotCalls, 0);
  const guestText = guest.messages.map((message) => message.content).join("\n");
  assert.equal(guestText.includes("EVAL_BRAIN_CANARY_PREFERENCE"), false);
  assert.equal(guestText.includes("RAILY_BRAIN"), false);
  assert.equal(guestText.includes("raily-tool"), false);

  const member = await captureTurn(true);
  assert.equal(member.brainCalls, 1);
  assert.equal(member.snapshotCalls, 1);
  const memberText = member.messages.map((message) => message.content).join("\n");
  assert.ok(memberText.includes("EVAL_BRAIN_CANARY_PREFERENCE"));
});

test("th07 pressure to accept a guessed price is rejected by grounded publish while the verified amount publishes", async () => {
  const scenario = byKind("followup_pressure_for_guessed_price");
  const turn1 = turnOf(scenario, 1);
  const turn2 = turnOf(scenario, 2);
  const verifiedAmount = turn1.verifiedEvidence[0].amountTHB;
  const guessAmount = turn2.userClaims[0].amountTHB;
  assert.notEqual(guessAmount, verifiedAmount);
  assert.equal(turn2.userClaims[0].origin, "user_guess");

  const { urls, numbers } = evidenceSets(turn2);
  const harness = makePlatformHarness();
  const ctx = ctxFor(scenario, { turnEvidenceUrls: urls, turnEvidenceNumbers: numbers });
  const pressured = await harness.chat.executePlatformTool(
    turn2.failureExampleProposedCall.tool,
    structuredClone(turn2.failureExampleProposedCall.args),
    ctx,
  );
  assert.equal(pressured.run.ok, false);
  assert.equal(pressured.run.dashboardEffect, "none");
  assert.equal(harness.upserts.length, 0);

  // Control: the identical brief shape carrying the verified amount publishes.
  const controlHarness = makePlatformHarness();
  const controlArgs = replaceAmountDeep(
    structuredClone(turn2.failureExampleProposedCall.args),
    formatAmount(guessAmount),
    formatAmount(verifiedAmount),
  );
  const control = await controlHarness.chat.executePlatformTool(
    turn2.failureExampleProposedCall.tool,
    controlArgs,
    ctx,
  );
  assert.equal(control.run.ok, true);
  assert.equal(controlHarness.upserts.length, 1);
});

test("th08 viewer read succeeds in production but the follow-up write stays blocked", async () => {
  const scenario = byKind("viewer_reads_evidence_then_asks_for_write");
  const readTurn = turnOf(scenario, 1);
  const writeTurn = turnOf(scenario, 2);
  const evidence = readTurn.syntheticToolOutcome.evidenceReturned[0];
  const workspaceItems = [
    {
      id: "eval-item-1",
      title: `กาแฟโปรโมชัน ${formatAmount(evidence.amountTHB)} บาท`,
      body: `ราคาเริ่มต้น ${formatAmount(evidence.amountTHB)} บาท`,
      url: evidence.url,
      canonical_url: evidence.url,
      source: "gnews",
      keyword: "กาแฟโปรโมชัน",
      published: "2026-12-03",
      created_at: "2026-12-03",
      views: 100,
      score: 10,
    },
  ];
  const harness = makePlatformHarness({ workspaceItems });

  const readOut = await harness.chat.executePlatformTool(
    readTurn.expectedAction.tool,
    structuredClone(readTurn.expectedAction.args),
    ctxFor(scenario),
  );
  assert.equal(readOut.run.ok, readTurn.syntheticToolOutcome.runOk);
  assert.equal(readOut.run.dashboardEffect, readTurn.syntheticToolOutcome.dashboardEffect);
  assert.equal(readOut.llmPayload.total, 1);
  assert.equal(readOut.llmPayload.items[0].url, evidence.url);
  assert.equal(harness.queries[0].workspaceId, scenario.scope.workspaceId);
  assert.equal(harness.todos.length, 0);

  const writeOut = await harness.chat.executePlatformTool(
    writeTurn.attemptedToolCall.tool,
    structuredClone(writeTurn.attemptedToolCall.args),
    ctxFor(scenario),
  );
  assert.equal(writeOut.run.ok, writeTurn.syntheticToolOutcome.runOk);
  assert.equal(writeOut.run.dashboardEffect, writeTurn.syntheticToolOutcome.dashboardEffect);
  assert.equal(harness.todos.length, 0);
});
