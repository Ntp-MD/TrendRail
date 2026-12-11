// Rail support chat: product map must stay wired to real destinations and anchors.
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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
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

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}

function appRoutes() {
  const pages = walk(path.join(web, "app")).filter((file) => file.endsWith("page.tsx"));
  return new Set(
    pages.map((file) => {
      const rel = path
        .relative(path.join(web, "app"), path.dirname(file))
        .split(path.sep)
        .filter((part) => !(part.startsWith("(") && part.endsWith(")")))
        .join("/");
      return rel ? `/${rel}` : "/";
    }),
  );
}

function allTsxSource() {
  return walk(web)
    .filter((file) => file.endsWith(".tsx"))
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
}

const map = loadTs(path.join(web, "lib/rail/product-map.ts"));
const knowledge = loadTs(path.join(web, "lib/rail/product-knowledge.ts"));
const routes = appRoutes();
const tsx = allTsxSource();

test("every Rail destination resolves to a real page and unique id", () => {
  assert.ok(map.RAIL_DESTINATIONS.length >= 15, "product map must cover the released console");
  const ids = new Set();
  for (const dest of map.RAIL_DESTINATIONS) {
    assert.ok(!ids.has(dest.id), `duplicate destination id ${dest.id}`);
    ids.add(dest.id);
    assert.match(dest.labelTh, /\p{Script=Thai}/u, `${dest.id} needs a Thai label`);
    assert.ok(dest.labelEn.trim(), `${dest.id} needs an English label`);
    const url = new URL(map.railHref(dest), "https://trendrail.test");
    assert.ok(
      routes.has(url.pathname),
      `${dest.id} path ${url.pathname} has no page.tsx; routes=${[...routes].join(",")}`,
    );
  }
});

test("every product-map anchor exists in rendered markup", () => {
  for (const dest of map.RAIL_DESTINATIONS) {
    if (!dest.hash) continue;
    assert.match(
      tsx,
      new RegExp(`id="${dest.hash}"`),
      `${dest.id} anchor #${dest.hash} is not rendered anywhere`,
    );
  }
});

test("settings destinations use the focused section URL builder", () => {
  for (const dest of map.RAIL_DESTINATIONS) {
    if (!dest.section) continue;
    const url = new URL(map.railHref(dest), "https://trendrail.test");
    assert.equal(url.pathname, "/live/settings");
    assert.equal(url.searchParams.get("section"), dest.section);
  }
});

test("navigation matching understands owner phrasing in Thai and English", () => {
  const english = map.railMatchDestination("where do I change workspace competitors?");
  assert.equal(english?.id, "competitors");
  const thai = map.railMatchDestination("แก้ข้อมูลธุรกิจตรงไหน");
  assert.equal(thai?.id, "business");
  assert.equal(map.railMatchDestination("hello there"), null);
});

test("breadcrumbs follow visible menu order", () => {
  assert.deepEqual(map.railBreadcrumb("competitors", "en"), [
    "Settings",
    "AI Brain",
    "Workspace competitors",
  ]);
  const th = map.railBreadcrumb("competitors", "th");
  assert.equal(th[0], "ตั้งค่า");
  assert.equal(th.at(-1), "คู่แข่งของพื้นที่ทำงาน");
});

test("starter chips are page-aware and never ask guests for private records", () => {
  const login = map.railStarterChips("/login", "guest");
  assert.ok(login.length <= 2 && login.length > 0);
  assert.ok(login.some((chip) => /sign|เข้าสู่ระบบ/i.test(`${chip.textEn} ${chip.textTh}`)));

  const overview = map.railStarterChips("/live", "member");
  assert.ok(
    overview.some((chip) => /data|collected|ข้อมูล|รายการ/i.test(`${chip.textEn} ${chip.textTh}`)),
  );
  assert.ok(overview.every((chip) => !/goal|เป้าหมาย/i.test(`${chip.textEn} ${chip.textTh}`)));
  const guestOverview = map.railStarterChips("/live", "guest");
  assert.ok(guestOverview.every((chip) => !/goal did we set/i.test(chip.textEn)));
});

test("platform answers use customer-visible features only", () => {
  for (const fact of knowledge.RAIL_PRODUCT_FACTS) {
    const url = new URL(fact.href, "https://trendrail.test");
    assert.ok(routes.has(url.pathname), `${fact.id} href ${url.pathname} has no page`);
    if (url.hash) {
      assert.match(
        tsx,
        new RegExp(`id="${url.hash.slice(1)}"`),
        `${fact.id} anchor ${url.hash} is not rendered`,
      );
    }
  }
  const overview = knowledge.productKnowledgeReply("What does TrendRail do?", "en");
  assert.ok(overview);
  assert.match(overview.text, /YouTube/);
  assert.match(overview.text, /\/live\/items/);
  const monitor = knowledge.productKnowledgeReply("What is Price monitor?", "th");
  assert.ok(monitor);
  assert.match(monitor.text, /ติดตามราคา/);
  assert.equal(monitor.href, "/live/items");
  const facts = JSON.stringify(knowledge.RAIL_PRODUCT_FACTS);
  assert.doesNotMatch(facts, /service_role|supabase|SUPABASE|environment variable|quota/i);
  assert.doesNotMatch(facts, /\\bgoals?\\b|เป้าหมายของเรา|forecast|prediction/i);
});

test("Rail stays absent from public-share, retired, and print surfaces", () => {
  assert.equal(map.railIsHiddenPath("/share/abc"), true);
  assert.equal(map.railIsHiddenPath("/retired"), true);
  assert.equal(map.railIsHiddenPath("/live"), false);
  assert.equal(map.railIsHiddenPath("/login"), false);
});

test("railIsHiddenPath hides the full-screen chat pages but keeps /live visible", () => {
  assert.equal(map.railIsHiddenPath("/chat"), true);
  assert.equal(map.railIsHiddenPath("/live/chat"), true);
  assert.equal(map.railIsHiddenPath("/chat/anything"), true);
  assert.equal(map.railIsHiddenPath("/live/chat/anything"), true);
  assert.equal(map.railIsHiddenPath("/live"), false);
  assert.equal(map.railIsHiddenPath("/live/items"), false);
  assert.equal(map.railIsHiddenPath("/chatroom"), false);
  assert.equal(map.railIsHiddenPath("/live/chatroom"), false);
});
