const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const web = path.resolve(__dirname, "../../apps/web");
const read = (relative) => fs.readFileSync(path.join(web, relative), "utf8");

test("retired pages resolve to Raily and are absent from both menus", async () => {
  const { outputText } = ts.transpileModule(read("next.config.ts"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  new Function("exports", outputText)(exports);
  const redirects = await exports.default.redirects();
  for (const route of ["analysis", "ideas", "plan"]) {
    const source = `/live/${route}`;
    assert.deepEqual(redirects.find((rule) => rule.source === source), {
      source,
      destination: "/live#raily",
      permanent: false,
    });
    assert.equal(fs.existsSync(path.join(web, "app/live/(shell)", route, "page.tsx")), false);
    for (const menu of ["sidebar", "mobile-nav"]) {
      assert.ok(!read(`components/live/${menu}.tsx`).includes(source));
    }
  }
  assert.match(read("components/live/lead-studio.tsx"), /id="raily"/);
});

test("4+1 sidebar: top-level entries, market disclosure, badges, and scope query", () => {
  const sidebar = read("components/live/sidebar.tsx");
  for (const [label, href] of [
    ["ภาพรวมวันนี้", "/live"],
    ["คุยกับ Raily", "/live/chat"],
    ["สัญญาณและคำยอดนิยม", "/live/items"],
    ["ติดตามราคา", "/live/monitor"],
    ["โฆษณา", "/live/ads"],
    ["สมองแบรนด์", "/live/knowledge"],
    ["ตั้งค่า", "/live/settings"],
  ]) {
    assert.ok(sidebar.includes(label), `sidebar must label ${href} as ${label}`);
    assert.ok(sidebar.includes(`href: "${href}"`), `sidebar must link to ${href}`);
  }
  // Collapsible market disclosure on desktop.
  assert.ok(sidebar.includes("ตลาดและคู่แข่ง"));
  assert.match(sidebar, /aria-expanded=\{marketOpen\}/);
  assert.match(sidebar, /aria-controls="sidebar-market-links"/);
  assert.match(sidebar, /id="sidebar-market-links"/);
  // Items keeps the items badge and the research scope query.
  assert.match(sidebar, /badge=\{countsValue\?\.items\}/);
  assert.match(sidebar, /query=\{scopeQuery\}/);
  assert.match(sidebar, /badge=\{countsValue\?\.ads\}/);
  // Monitor only appears when showMonitor or writable.
  assert.ok(sidebar.includes("showMonitor || writable"), "monitor must gate on showMonitor || writable");
  // Settings disclosure still collapsible.
  assert.match(sidebar, /aria-expanded=\{settingsOpen\}/);
});

test("4+1 settings links: full destination list with queue gating and badges", () => {
  const links = read("components/live/settings-links.tsx");
  for (const [label, needle] of [
    ["ทั้งหมด", 'tr(lang, "ทั้งหมด")'],
    ["โปรไฟล์คำค้น", "โปรไฟล์คำค้น"],
    ["การเชื่อมต่อข้อมูล", "/live/sources"],
    ["คิวงาน", "คิวงาน"],
    ["แชร์ให้ลูกค้า", "แชร์ให้ลูกค้า"],
    ["คลังเก็บ", "/live/archive"],
    ["ถังขยะ", "/live/trash"],
    ["บัญชี", "บัญชี"],
    ["พื้นที่ทำงาน", "พื้นที่ทำงาน"],
    ["ข้อมูล", "ข้อมูล"],
  ]) {
    assert.ok(links.includes(label) || links.includes(needle), `settings links must include ${label}`);
  }
  assert.ok(links.includes("/live/sources"), "sources destination missing");
  assert.ok(links.includes("/live/archive"), "archive destination missing");
  assert.match(links, /showQueue/, "queue link must be gated by showQueue");
  assert.match(links, /<QueueBadge \/>/, "queue link must render QueueBadge");
  assert.match(links, /sourcesBadge/, "sources link must accept a badge count");
  assert.match(links, /archiveBadge/, "archive link must accept a badge count");
});

test("4+1 mobile nav: market destinations in a nested panel, settings in a nested panel", () => {
  const mobile = read("components/live/mobile-nav.tsx");
  for (const label of ["ภาพรวมวันนี้", "คุยกับ Raily", "ตลาดและคู่แข่ง", "สัญญาณและคำยอดนิยม", "สมองแบรนด์", "ตั้งค่า"]) {
    assert.ok(mobile.includes(label), `mobile nav must include ${label}`);
  }
  assert.match(mobile, /id="mobile-market-links"/);
  assert.match(mobile, /id="mobile-settings-links"/);
  assert.match(mobile, /aria-expanded=\{marketOpen\}/);
  assert.ok(mobile.includes("showMonitor || writable"), "mobile monitor must gate on showMonitor || writable");
});

test("showAdmin gates the subtle /admin Owner Console link in both navs", () => {
  for (const file of ["components/live/sidebar.tsx", "components/live/mobile-nav.tsx"]) {
    const src = read(file);
    assert.match(src, /showAdmin = false/, `${file} must default showAdmin to false`);
    assert.match(src, /showAdmin\?: boolean/, `${file} must type the optional showAdmin prop`);
    assert.ok(src.includes("showAdmin === true"), `${file} must render admin only when showAdmin === true`);
    assert.ok(src.includes('href="/admin"'), `${file} must link to /admin`);
    assert.ok(src.includes("Owner Console"), `${file} must label the link Owner Console`);
  }
});

test("PageTitle knows the chat, Brand Brain, and unified market routes", () => {
  const titles = read("components/live/page-title.tsx");
  assert.ok(titles.includes('["/live/chat", "คุยกับ Raily"]'));
  assert.ok(titles.includes('["/live/knowledge", "สมองแบรนด์"]'));
  assert.ok(titles.includes('["/live/items", "สัญญาณและคำยอดนิยม"]'));
});
