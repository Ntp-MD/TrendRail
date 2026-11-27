// Regression coverage for non-worker-search button and action fixes from the audit report.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps", "web");

function readWeb(relPath) {
  return fs.readFileSync(path.join(WEB, relPath), "utf8");
}

function loadTs(relPath) {
  const filename = path.join(WEB, relPath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = module.paths;
  loaded._compile(compiled, filename);
  return loaded.exports;
}

test("archive, trash, and edit pages gate write controls on caps.manageItems", () => {
  const archive = readWeb("app/live/(shell)/archive/page.tsx");
  const trash = readWeb("app/live/(shell)/trash/page.tsx");
  const edit = readWeb("app/live/(shell)/items/[id]/edit/page.tsx");

  for (const src of [archive, trash, edit]) {
    assert.match(src, /workspaceCapabilities\(workspaceContext\.workspace,\s*writable\)/);
    assert.match(src, /caps\.manageItems\s*\|\|\s*\(writable\s*&&\s*!workspaceContext\.enabled\)/);
  }
  assert.match(archive, /actions=\{\s*canManage\s*\|\|\s*preview\s*\?/);
  assert.match(trash, /actions=\{\s*canManage\s*\|\|\s*preview\s*\?/);
  assert.match(edit, /const editable = caps\.manageItems \|\| \(writable && !workspaceContext\.enabled\)/);
});

test("overview and items pages gate exports on canExport and Refresh views on canCollect", () => {
  const overview = readWeb("app/live/(shell)/page.tsx");
  const items = readWeb("app/live/(shell)/items/page.tsx");

  assert.match(overview, /const caps = workspaceCapabilities\(workspaceContext\.workspace,\s*writable\)/);
  assert.match(overview, /const canExport = caps\.exportData \|\| \(writable && !workspaceContext\.enabled\)/);
  assert.match(overview, /\{canExport \|\| preview \? \(\s*<div className="overview-tools">/);

  assert.match(items, /const canExport = caps\.exportData \|\| \(writable && !workspaceContext\.enabled\)/);
  assert.match(items, /\{canCollect \|\| canExport \|\| preview \? \(/);
  assert.match(items, /\{canCollect \|\| preview \? \(\s*<ProcessForm[\s\S]*?enqueueRefresh/);
  assert.doesNotMatch(items, /caps\.manageItems\s*\|\|\s*preview\s*\?\s*\(\s*<ProcessForm[\s\S]*?enqueueRefresh/);
});

test("workbench checks saved analysisId state instead of initialId for Preview in Ideas", () => {
  const workbench = readWeb("components/live/workbench.tsx");
  assert.match(workbench, /fixturePreview && analysisId && revision > 0 && saved \?/);
  assert.match(workbench, /href=\{findingIdeasHref\(analysisId,\s*revision,\s*finding\.id\)\}/);
  assert.doesNotMatch(workbench, /fixturePreview && initialId/);
});

test("items Tools popover uses DismissibleDetails with pointerdown, Escape, and link dismiss", () => {
  const items = readWeb("app/live/(shell)/items/page.tsx");
  const dismissible = readWeb("components/live/dismissible-details.tsx");

  assert.match(items, /<DismissibleDetails className="items-tools" name="items-utilities">/);
  assert.doesNotMatch(items, /<details className="items-tools"/);
  assert.match(dismissible, /^"use client";/);
  assert.match(dismissible, /document\.addEventListener\("pointerdown",\s*onPointerDown,\s*true\)/);
  assert.match(dismissible, /document\.addEventListener\("keydown",\s*onKeyDown\)/);
  assert.match(dismissible, /querySelector<HTMLElement>\(":scope > summary"\)\?\.focus\(\)/);
  assert.match(dismissible, /closest\("a\[href\]"\)/);
});

test("user menu mock hrefs and settings password inputs are fixed", () => {
  const userMenu = readWeb("components/live/user-menu.tsx");
  const settings = readWeb("app/live/(shell)/settings/page.tsx");

  assert.doesNotMatch(userMenu, /\?view=settings/);
  assert.match(userMenu, /settingsHref = "\/live\/settings\?section=workspace"/);
  assert.match(userMenu, /accountHref = "\/live\/settings\?section=account#account"/);

  const passwordFormMatch = settings.match(/action=\{updateOwnPassword\}[\s\S]*?<\/form>/);
  assert.ok(passwordFormMatch, "password form should exist");
  const disabledMatches = passwordFormMatch[0].match(/disabled=\{!writable\}/g) ?? [];
  assert.equal(disabledMatches.length, 3, "password, confirm, and submit should share disabled={!writable}");
});

test("ToastHost translates message, action label, and close label via trToast/tr", () => {
  const toastHost = readWeb("components/live/toast-host.tsx");
  assert.match(toastHost, /trToast\(lang,\s*current\.message\)/);
  assert.match(toastHost, /trToast\(lang,\s*current\.action\.label\)/);
  assert.match(toastHost, /aria-label=\{tr\(lang,\s*"ปิด"\)\}/);
});

test("trToast translates static Thai toasts, dynamic Thai quota/validation templates, and English toasts", () => {
  const i18n = loadTs("lib/i18n.ts");

  assert.equal(
    i18n.trToast("en", "โหลด SWOT ตัวอย่างแล้ว (โหมดตัวอย่าง ไม่คิดโควตา)"),
    "Sample SWOT loaded (preview mode, no quota used)",
  );
  assert.equal(i18n.trToast("en", "บันทึกเสาหลักแล้ว"), "Pillars saved");
  assert.equal(i18n.trToast("en", "บันทึกข้อมูลธุรกิจแล้ว"), "Business profile saved");
  assert.equal(
    i18n.trToast("en", "AI ไม่พร้อม — แสดงสรุปจากข้อมูลดิบแทน (ไม่คิดโควตา)"),
    "AI unavailable — showing summary from collected items instead (no quota used)",
  );

  // Dynamic Thai templates -> EN
  assert.equal(
    i18n.trToast("en", "โควตา AI หมดแล้ว (20 ครั้ง/วัน) — ลองใหม่พรุ่งนี้"),
    "Daily AI quota reached (20/day) — try again tomorrow.",
  );
  assert.equal(
    i18n.trToast(
      "en",
      "โควตา AI รายเดือนหมดแล้ว (20 ครั้ง/เดือน) — ลองใหม่เดือนหน้าหรือใช้ API ของคุณเองใน Settings → Brain",
    ),
    "Monthly AI trial quota reached (20/month) — try again next month or use your own API key in Settings → Brain.",
  );
  assert.equal(
    i18n.trToast("en", "สร้างสรุป AI แล้ว (เหลือโควตา 19/20)"),
    "AI summary generated (19/20 quota remaining)",
  );
  assert.equal(
    i18n.trToast("en", "อัปเดตสรุป AI แล้ว (เหลือโควตา 18/20)"),
    "AI summary updated (18/20 quota remaining)",
  );
  assert.equal(
    i18n.trToast("en", "สร้างคอนเทนต์แล้ว (เหลือโควตา 17/20)"),
    "Content draft generated (17/20 quota remaining)",
  );
  assert.equal(
    i18n.trToast("en", "สร้างกลยุทธ์แล้ว (เหลือโควตา 16/20)"),
    "Strategy generated (16/20 quota remaining)",
  );
  assert.equal(
    i18n.trToast("en", "สร้างเสาหลักแล้ว (เหลือโควตา 15/20)"),
    "Pillars generated (15/20 quota remaining)",
  );
  assert.equal(
    i18n.trToast("en", "สร้างปฏิทินแล้ว (เหลือโควตา 14/20)"),
    "Calendar generated (14/20 quota remaining)",
  );
  assert.equal(
    i18n.trToast("en", "วิเคราะห์ SWOT แล้ว (เหลือโควตา 13/20)"),
    "SWOT analysis generated (13/20 quota remaining)",
  );
  assert.equal(
    i18n.trToast("en", "ชื่อธุรกิจยาวเกินไป (ไม่เกิน 200 ตัวอักษร)"),
    "Business name is too long (max 200 characters)",
  );
  assert.equal(
    i18n.trToast("en", "สินค้า/บริการยาวเกินไป (ไม่เกิน 500 ตัวอักษร)"),
    "Products/services is too long (max 500 characters)",
  );

  // Legacy English flashToast keys -> TH & Undo
  assert.equal(i18n.trToast("th", "Item moved to trash"), "ย้ายรายการไปถังขยะแล้ว");
  assert.equal(i18n.trToast("th", "Undo"), "เลิกทำ");
  assert.equal(i18n.trToast("en", "Undo"), "Undo");
  assert.equal(i18n.trToast("th", "บันทึกเสาหลักแล้ว"), "บันทึกเสาหลักแล้ว");
});
