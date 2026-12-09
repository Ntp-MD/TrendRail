// Platform 3-tier action state & ProcessDialog standard checks (offline, no Supabase).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function readWeb(relative) {
  return fs.readFileSync(path.join(WEB, relative), "utf8");
}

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

const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const dialogMocks = {
  "@/components/i18n/language-provider": { useT: () => (thai) => thai },
  "@/components/submit-button": {
    Spinner: () => React.createElement("span", { className: "btn-spin" }),
  },
};

const { ProcessDialog, executeProcessAction, isNextRedirectError } = loadTsx(
  path.join(WEB, "components/live/process-dialog.tsx"),
  dialogMocks,
);

test("isNextRedirectError matches redirect and not-found digests only", () => {
  assert.equal(isNextRedirectError({ digest: "NEXT_REDIRECT;replace;/live;307" }), true);
  assert.equal(isNextRedirectError({ digest: "NEXT_NOT_FOUND" }), true);
  assert.equal(isNextRedirectError(new Error("boom")), false);
  assert.equal(isNextRedirectError(null), false);
});

test("executeProcessAction reports done, failure, thrown error, and redirects accurately", async () => {
  const emptyForm = new FormData();

  assert.equal(
    await executeProcessAction(async () => {}, emptyForm),
    "done",
  );

  assert.deepEqual(
    await executeProcessAction(async () => ({ ok: false, error: "bad input" }), emptyForm),
    { ok: false, error: "bad input" },
  );

  assert.deepEqual(
    await executeProcessAction(async () => {
      throw new Error("db failed");
    }, emptyForm),
    { ok: false, error: "db failed" },
  );

  await assert.rejects(
    () =>
      executeProcessAction(async () => {
        throw Object.assign(new Error("NEXT_REDIRECT"), {
          digest: "NEXT_REDIRECT;replace;/live/settings?workspaceError=workspace;303",
        });
      }, emptyForm),
    /NEXT_REDIRECT/,
  );

  const savedWindow = globalThis.window;
  globalThis.window = { location: { href: "http://127.0.0.1/live/settings" } };
  try {
    const result = await executeProcessAction(async () => {
      globalThis.window.location.href = "http://127.0.0.1/live/settings?workspaceError=workspace";
    }, emptyForm);
    assert.equal(result, "redirected");
  } finally {
    globalThis.window = savedWindow;
  }
});

test("ProcessDialog renders each phase with accessible semantics", () => {
  const noop = () => {};

  assert.equal(
    renderToStaticMarkup(
      React.createElement(ProcessDialog, {
        open: false,
        phase: "confirm",
        title: "ลบรายการ",
        onClose: noop,
      }),
    ),
    "",
  );

  const confirmHtml = renderToStaticMarkup(
    React.createElement(ProcessDialog, {
      open: true,
      phase: "confirm",
      title: "ลบรายการ",
      subtitle: "ย้ายไปถังขยะ",
      onClose: noop,
      actions: React.createElement("button", { type: "button" }, "ยืนยัน"),
    }),
  );
  assert.match(confirmHtml, /<dialog[^>]*data-phase="confirm"/);
  assert.match(confirmHtml, /ลบรายการ/);
  assert.match(confirmHtml, /ย้ายไปถังขยะ/);
  assert.match(confirmHtml, /ยืนยัน/);

  const workingHtml = renderToStaticMarkup(
    React.createElement(ProcessDialog, {
      open: true,
      phase: "working",
      title: "กำลังวิเคราะห์…",
      workingSubtitle: "รอสักครู่",
      onClose: noop,
    }),
  );
  assert.match(workingHtml, /data-phase="working"/);
  assert.match(workingHtml, /aria-busy="true"/);
  assert.match(workingHtml, /<progress\b/);
  assert.match(workingHtml, /รอสักครู่/);

  const doneHtml = renderToStaticMarkup(
    React.createElement(ProcessDialog, {
      open: true,
      phase: "done",
      title: "ลบรายการ",
      onClose: noop,
    }),
  );
  assert.match(doneHtml, /data-phase="done"/);
  assert.match(doneHtml, /confirm-success-card/);
  assert.match(doneHtml, /เสร็จแล้ว/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(ProcessDialog, {
      open: true,
      phase: "error",
      title: "ลบรายการ",
      errorText: "เกิดข้อผิดพลาดจากเซิร์ฟเวอร์",
      onClose: noop,
      onRetry: noop,
    }),
  );
  assert.match(errorHtml, /data-phase="error"/);
  assert.match(errorHtml, /role="alert"/);
  assert.match(errorHtml, /ดำเนินการไม่สำเร็จ/);
  assert.match(errorHtml, /เกิดข้อผิดพลาดจากเซิร์ฟเวอร์/);
  assert.match(errorHtml, /ลองอีกครั้ง/);

  assert.doesNotMatch(workingHtml, /ซ่อนไว้เบื้องหลัง/);
  const hideableWorkingHtml = renderToStaticMarkup(
    React.createElement(ProcessDialog, {
      open: true,
      phase: "working",
      allowHideWhileWorking: true,
      title: "กำลังเข้าสู่ระบบผ่าน browser…",
      onClose: noop,
    }),
  );
  assert.match(hideableWorkingHtml, /ซ่อนไว้เบื้องหลัง/);
});

test("ConfirmForm, ConfirmButton, and ProcessForm share ProcessDialog without duplicated traps", () => {
  const confirmForm = readWeb("components/live/confirm-form.tsx");
  const confirmButton = readWeb("components/live/confirm-button.tsx");
  const processForm = readWeb("components/live/process-form.tsx");

  for (const [label, src] of [
    ["ConfirmForm", confirmForm],
    ["ConfirmButton", confirmButton],
    ["ProcessForm", processForm],
  ]) {
    assert.match(src, /from "\.\/process-dialog"/, `${label} must import process-dialog`);
    assert.match(src, /<ProcessDialog\b/, `${label} must render ProcessDialog`);
    assert.doesNotMatch(src, /createPortal/, `${label} must not duplicate portals`);
    assert.doesNotMatch(src, /trapFocus/, `${label} must not duplicate focus traps`);
  }

  assert.doesNotMatch(
    confirmButton,
    /useFormStatus\s*\(/,
    "ConfirmButton must not infer completion from the shared form status",
  );
});

test("Tier 3 slow flows wire ProcessForm across Items and Settings", () => {
  const items = readWeb("app/live/(shell)/items/page.tsx");
  const settings = readWeb("app/live/(shell)/settings/page.tsx");

  assert.match(items, /<ProcessForm[\s\S]*?refreshViews/);
  assert.match(settings, /<ProfileCollect\b/);
  assert.match(readWeb("components/live/profile-collect.tsx"), /<ProcessForm[\s\S]*?action=\{collect\}/);
  assert.match(settings, /<ProcessForm[\s\S]*?importItems/);
  assert.match(readWeb("components/live/sources-health-test.tsx"), /<ProcessForm\b/);
});

test("Tier 2 missing confirmations and Tier 1 SubmitButton upgrades are wired", () => {
  const workspaceAdmin = readWeb("components/live/workspace-admin.tsx");
  const agentDevices = readWeb("components/live/agent-devices.tsx");
  const queueJobs = readWeb("components/live/queue-jobs.tsx");
  const userMenu = readWeb("components/live/user-menu.tsx");
  const workspaceSwitcher = readWeb("components/live/workspace-switcher.tsx");
  const itemsPage = readWeb("app/live/(shell)/items/page.tsx");
  const settingsPage = readWeb("app/live/(shell)/settings/page.tsx");

  assert.match(workspaceAdmin, /<ConfirmForm[\s\S]*?action=\{archiveOwnedWorkspace\}/);
  assert.match(workspaceAdmin, /action=\{restoreOwnedWorkspace\}[\s\S]*?<SubmitButton/);
  assert.match(agentDevices, /<ConfirmForm[\s\S]*?action=\{revokeAgentDevice\}/);
  assert.match(agentDevices, /action=\{setAgentDevicePaused\}[\s\S]*?<SubmitButton/);
  assert.equal((queueJobs.match(/<SubmitButton\b/g) ?? []).length, 2);
  assert.match(userMenu, /action=\{signOut\}[\s\S]*?<SubmitButton/);
  assert.match(workspaceSwitcher, /action=\{selectWorkspace\}[\s\S]*?<SubmitButton/);
  assert.match(itemsPage, /<SubmitButton[\s\S]*?archiveItem\.bind/);
  assert.match(settingsPage, /createProfile[\s\S]*?<SubmitButton/);
  assert.match(settingsPage, /saveBusinessProfileAction[\s\S]*?<SubmitButton/);
});

test("Phase 2 platform process flows use ProcessDialog, ProcessForm, and inline spinners", () => {
  const integrationSetup = readWeb("components/live/integration-setup.tsx");
  const itemsPage = readWeb("app/live/(shell)/items/page.tsx");
  const loginPage = readWeb("app/login/page.tsx");
  const joinDevicePage = readWeb("app/join/device/page.tsx");
  const completeInvitePage = readWeb("app/join/[token]/complete/page.tsx");
  const queueRefresh = readWeb("components/live/queue-refresh.tsx");
  const toastHost = readWeb("components/live/toast-host.tsx");

  assert.match(integrationSetup, /<ProcessDialog\b[\s\S]*?allowHideWhileWorking/);
  assert.match(integrationSetup, /<Spinner\s*\/>/);
  assert.match(itemsPage, /<ProcessForm[\s\S]*?refreshViews/);
  assert.match(loginPage, /action=\{signOut\}[\s\S]*?<SubmitButton/);
  assert.match(joinDevicePage, /<ProcessForm[\s\S]*?approvePairingAction/);
  assert.match(completeInvitePage, /<ProcessForm[\s\S]*?completeAccountInvite/);
  assert.match(queueRefresh, /<Spinner\s*\/>/);
  assert.match(toastHost, /<Spinner\s*\/>/);
});

test("QueueRefresh announces pending refresh while keeping one stable button action", () => {
  const state = { pending: false, refreshes: 0 };
  const { QueueRefresh } = loadTsx(path.join(WEB, "components/live/queue-refresh.tsx"), {
    "next/navigation": {
      useRouter: () => ({ refresh: () => { state.refreshes += 1; } }),
    },
    "@/components/i18n/language-provider": {
      useLang: () => "en",
      useT: () => (thai) => thai,
    },
    "@/components/submit-button": dialogMocks["@/components/submit-button"],
    react: { ...React, useTransition: () => [state.pending, (callback) => callback()] },
  });
  const render = (pending) => {
    state.pending = pending;
    return renderToStaticMarkup(
      React.createElement(QueueRefresh, { checkedAt: "2026-01-01T00:00:00.000Z" }),
    );
  };
  const statusText = (html) =>
    html.match(/<[^>]*\brole="status"[^>]*>([^<]*)<\/[^>]+>/)?.[1];

  const idle = render(false);
  assert.equal(statusText(idle), "");
  assert.match(idle, /<[^>]*\brole="status"(?=[^>]*\baria-live="polite")[^>]*>/);
  assert.match(idle, /<button\b[^>]*\baria-label="รีเฟรชคิว"/);
  assert.doesNotMatch(idle, /<button\b[^>]*\bdisabled\b/);

  const pending = render(true);
  assert.equal(statusText(pending), "กำลังโหลด…");
  assert.match(pending, /<button\b[^>]*\baria-label="รีเฟรชคิว"/);
  assert.match(pending, /<button\b[^>]*\bdisabled\b/);

  const settled = render(false);
  assert.equal(statusText(settled), "");
  assert.match(settled, /<button\b[^>]*\baria-label="รีเฟรชคิว"/);
  assert.doesNotMatch(settled, /<button\b[^>]*\bdisabled\b/);

  const button = QueueRefresh({ checkedAt: null }).props.children.find(
    (child) => child?.type === "button",
  );
  button.props.onClick();
  assert.equal(state.refreshes, 1);
});

test("all new Thai dialog and process strings have non-empty English translations", () => {
  const i18n = loadTsx(path.join(WEB, "lib/i18n.ts"));
  const keys = [
    "ยืนยัน",
    "ดำเนินการไม่สำเร็จ",
    "ดำเนินการไม่สำเร็จ กรุณาลองใหม่",
    "ลองอีกครั้ง",
    "กรุณารอสักครู่ อย่าปิดหน้าต่างนี้",
    "กำลังออกจากระบบ…",
    "กำลังสลับ…",
    "กำลังนำเข้า…",
    "ลบรายการ",
    "รายการจะถูกย้ายไปถังขยะ และกู้คืนได้ภายใน 7 วัน",
    "ลบถาวร",
    "รายการนี้จะถูกลบออกจากฐานข้อมูลอย่างถาวรและกู้คืนไม่ได้",
    "ลบโปรไฟล์",
    "การลบโปรไฟล์นี้จะลบคีย์เวิร์ดที่บันทึกไว้ทั้งหมดอย่างถาวรและกู้คืนไม่ได้",
    "ลบรายการเก่า",
    "เก็บถาวร workspace",
    "ออกจาก workspace",
    "ออก",
    "ลบสมาชิก",
    "นำออก",
    "ยกเลิกคำเชิญ",
    "ยกเลิกลิงก์แชร์",
    "ลบ role",
    "เพิกถอนอุปกรณ์",
    "เพิกถอนอุปกรณ์แล้ว",
    "อัปเดตสถานะอุปกรณ์แล้ว",
    "กำลังสร้างสรุป AI…",
    "กำลังรวบรวมรายการและสรุปประเด็นหลักด้วย AI",
    "กำลังวิเคราะห์…",
    "กำลังวิเคราะห์จุดแข็ง จุดอ่อน โอกาส และอุปสรรคจากข้อมูลที่เก็บไว้",
    "กำลังสร้างคอนเทนต์…",
    "กำลังร่างคอนเทนต์ตามสไตล์และรูปแบบที่เลือก",
    "กำลังสร้างแผน AI…",
    "กำลังร่างแผนคอนเทนต์จากบรีฟที่ระบุ",
    "กำลังเพิ่มงานเก็บข้อมูลเข้าคิว…",
    "กำลังสร้างงานเก็บข้อมูลสำหรับคีย์เวิร์ดในโปรไฟล์นี้",
    "กำลังนำเข้าข้อมูล…",
    "กำลังตรวจสอบและบันทึกรายการจากไฟล์ JSON",
    "ซ่อนไว้เบื้องหลัง",
    "กำลังเข้าสู่ระบบผ่าน browser…",
    "กำลังเปิด browser — เข้าสู่ระบบให้เสร็จแล้วปิดหน้าต่าง",
    "กำลังทดสอบ…",
    "กำลังนำเข้าการวิเคราะห์…",
    "กำลังตรวจสอบและสร้างสำเนาการวิเคราะห์ในพื้นที่ทำงาน",
    "กำลังส่งออก…",
    "กำลังเพิ่มงานรีเฟรชยอดวิวเข้าคิว…",
    "กำลังสร้างงานอัปเดตยอดวิวสำหรับรายการที่เลือก",
    "กำลังจับคู่อุปกรณ์…",
    "กำลังยืนยันสิทธิ์และเชื่อมคอมพิวเตอร์กับพื้นที่ทำงานนี้",
    "กำลังตรวจสอบ…",
    "กำลังตั้งค่าบัญชีและพื้นที่ทำงาน…",
    "กำลังสร้าง workspace และเข้าสู่ระบบ",
  ];
  for (const key of keys) {
    assert.ok(Object.hasOwn(i18n.EN, key), `missing EN mapping for: ${key}`);
    const value = i18n.tr("en", key);
    assert.ok(value.trim().length > 0 && value !== key, `invalid EN translation for: ${key}`);
  }
});
