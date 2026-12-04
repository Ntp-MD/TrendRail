// All Items sort default, NEW pill token styling, and the Archive delete form regression.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");
const ITEMS_PAGE = path.join(WEB, "app/live/(shell)/items/page.tsx");
const ARCHIVE_PAGE = path.join(WEB, "app/live/(shell)/archive/page.tsx");
const CONFIRM_FORM = path.join(WEB, "components/live/confirm-form.tsx");
const COMPONENT_CSS = path.join(WEB, "public/assets/css/component.css");

test("All Items defaults to published desc and omits the default from links and exports", () => {
  const page = fs.readFileSync(ITEMS_PAGE, "utf8");
  assert.match(page, /SORTS\.find\(\(s\) => s\.key === sp\.sort\)\?\.key \?\? "published"/);
  // Both the in-page links and the export params omit the default sort.
  assert.equal((page.match(/key === "sort" && value === "published"/g) ?? []).length, 2);
  assert.equal((page.match(/key === "sort" && value === "score"/g) ?? []).length, 0);
  // Score stays selectable through the existing SORTS list.
  assert.match(page, /\{ key: "score", label: "Reach" \}/);
  assert.match(page, /\{ key: "published", label: "วันที่" \}/);
});

test("pill-new is styled from existing tokens in the shared component stylesheet", () => {
  const css = fs.readFileSync(COMPONENT_CSS, "utf8");
  assert.match(css, /\.pill-new\s*\{[\s\S]{0,200}var\(--brand-soft\)[\s\S]{0,200}var\(--brand-ink\)/);
});

test("Archive Delete submits through its own form, not a bare confirmation button", () => {
  const archive = fs.readFileSync(ARCHIVE_PAGE, "utf8");
  assert.match(archive, /import \{ ConfirmForm \} from "@\/components\/live\/confirm-form"/);
  assert.doesNotMatch(archive, /ConfirmButton/, "the archive delete must not rely on formAction");
  const deleteForm = archive.slice(archive.indexOf("<ConfirmForm"), archive.indexOf("</ConfirmForm>"));
  assert.match(deleteForm, /action=\{deleteItem\.bind\(null, item\.id!\)\}/);
  assert.match(deleteForm, /<button className="mini-btn danger" type="submit">/);
  // Restore keeps its own separate form.
  assert.match(archive, /<form action=\{preview \? undefined : restoreItem\.bind\(null, item\.id!\)\}>/);
});

test("confirmation gates the submit and cancellation never submits", () => {
  const source = fs.readFileSync(CONFIRM_FORM, "utf8").replace(/\r\n/g, "\n");
  // First submit is intercepted; only the dialog's confirm action submits the real form.
  assert.match(source, /if \(confirmedRef\.current\) \{[\s\S]{0,120}event\.preventDefault\(\);/);
  assert.match(source, /formRef\.current\?\.requestSubmit\(\)/);
  assert.match(
    source,
    /<button[\s\S]{0,160}className="btn btn-ghost"[\s\S]{0,160}onClick=\{close\}[\s\S]{0,160}disabled=\{pending\}/,
  );
});
