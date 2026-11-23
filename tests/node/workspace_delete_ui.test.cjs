// Permanent delete UI contract: the owner gets a confirmed "Delete forever" action,
// the success banner is threaded from Settings search params, and every string is localized.
// Source-contract test only; no network, no Supabase.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const TITLE = "ลบ workspace ถาวร";
const WARNING =
  "การลบ workspace นี้จะลบรายการ สมาชิก คำเชิญ และลิงก์แชร์ทั้งหมดอย่างถาวรและกู้คืนไม่ได้";
const CONFIRM = "ลบตลอดไป";
const SUCCESS = "ลบ workspace แล้ว";

test("workspace-admin renders a confirmed delete action for owners only", () => {
  const src = read("apps/web/components/live/workspace-admin.tsx");
  assert.match(
    src,
    /deleteWorkspace[\s\S]*?from "@\/app\/live\/\(shell\)\/workspace-admin-actions"/,
    "expected deleteWorkspace to be imported from the action module",
  );
  assert.match(src, /import \{ ConfirmForm \} from "@\/components\/live\/confirm-form"/);
  assert.match(src, /<ConfirmForm[\s\S]*?action=\{deleteWorkspace\}/);
  for (const [label, key] of [
    ["confirm title", TITLE],
    ["warning message", WARNING],
    ["confirm label", CONFIRM],
  ]) {
    assert.match(src, new RegExp(`tr\\(\\s*lang,\\s*"${key}"`), `${label} must be localized`);
  }
  assert.ok(src.includes(`<T th="${SUCCESS}" />`), "success banner must use the T component");
});

test("settings threads the workspaceDeleted flag into WorkspaceAdmin", () => {
  const src = read("apps/web/app/live/(shell)/settings/page.tsx");
  assert.ok(src.includes("workspaceDeleted?: string"), "searchParams type needs the flag");
  assert.ok(
    src.includes("workspaceDeleted={sp.workspaceDeleted}"),
    "WorkspaceAdmin must receive the flag",
  );
});

test("i18n maps each delete string with a permanent-loss warning in English", () => {
  const src = read("apps/web/lib/i18n.ts");
  const lines = src.split("\n");
  const english = (key) => {
    const index = lines.findIndex(
      (entry) => entry.includes(`"${key}":`) || entry.includes(`${key}:`),
    );
    assert.ok(index >= 0, `missing i18n entry for ${key}`);
    return `${lines[index]} ${lines[index + 1] ?? ""}`;
  };
  assert.match(english(SUCCESS), /"Workspace deleted"/);
  assert.match(english(TITLE), /Delete workspace permanently/);
  assert.match(english(CONFIRM), /Delete forever/);
  const warningLine = english(WARNING);
  assert.match(warningLine, /permanently/i);
  assert.match(warningLine, /cannot be restored/i);
});
