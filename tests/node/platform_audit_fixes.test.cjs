// Regression guard for the platform audit fixes: loaded font families, the
// compact desktop shell, mobile cookie controls, concise labels, localized
// privacy copy, open-access capability gates, and deferred Overview work.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..", "..");
const WEB = path.join(ROOT, "apps/web");

function readWeb(rel) {
  return fs.readFileSync(path.join(WEB, rel), "utf8");
}

function readCss(name) {
  return fs.readFileSync(path.join(WEB, "public/assets/css", name), "utf8");
}

function between(source, start, end) {
  const from = source.indexOf(start);
  assert.ok(from >= 0, `missing ${start}`);
  const to = source.indexOf(end, from);
  return source.slice(from, to === -1 ? undefined : to);
}

test("variables.css loads Hanken Grotesk and JetBrains Mono", () => {
  const css = readCss("variables.css");
  assert.match(
    css,
    /@font-face\s*\{[^}]*font-family:\s*"Hanken Grotesk"/,
    "Hanken Grotesk must keep a self-hosted @font-face declaration",
  );
  assert.match(
    css,
    /@font-face\s*\{[^}]*font-family:\s*"JetBrains Mono"/,
    "JetBrains Mono must keep a self-hosted @font-face declaration",
  );
  assert.match(css, /--font:\s*"Hanken Grotesk"/, "--font must lead with Hanken Grotesk");
  assert.match(css, /--font-mono:\s*"JetBrains Mono"/, "--font-mono must lead with JetBrains Mono");
});

test("layout.css narrows the sidebar at 1024px-1279px and compacts the topbar at 479px", () => {
  const css = readCss("layout.css");
  const sidebar = between(
    css,
    "@media (min-width: 1024px) and (max-width: 1279px)",
    "@media (min-width: 1024px) and (max-width: 1379px)",
  );
  assert.match(
    sidebar,
    /grid-template-columns:\s*224px minmax\(0, 1fr\)/,
    "the 1024px-1279px shell must reserve a 224px sidebar",
  );

  const topbar = between(
    css,
    "@media (max-width: 479px)",
    "@media (prefers-reduced-motion: reduce)",
  );
  assert.match(topbar, /\.topbar\s*\{/, "the 479px breakpoint must compact the topbar");
  assert.match(
    topbar,
    /padding:\s*var\(--space-1\) var\(--space-2\)/,
    "the compact topbar must use the smaller inline padding",
  );
});

test("mobile cookie actions align to the start", () => {
  const css = readCss("component.css");
  const mobile = between(
    css,
    "@media (max-width: 1023px)",
    "@media (prefers-reduced-motion: reduce)",
  );
  assert.match(
    mobile,
    /\.cookie-actions\s*\{[^}]*width:\s*100%[^}]*justify-content:\s*flex-start/,
    "below 1024px the cookie actions must span the row and align to the start",
  );
});

test("workspace search stays concise and Brain settings keep an h3 hierarchy", () => {
  const search = readWeb("components/live/workspace-search.tsx");
  assert.match(
    search,
    /placeholder=\{lang === "th" \? "ค้นหา…" : "Search…"\}/,
    "the workspace search placeholder must stay short in both languages",
  );
  assert.doesNotMatch(search, /Search items…|ค้นหารายการ…/);

  const brain = readWeb("components/live/brain-settings.tsx");
  assert.match(
    brain,
    /<h3>\{t\("เพิ่มหรืออัปเดตคู่แข่ง", "Add or update competitor"\)\}<\/h3>/,
    "the competitor form heading must stay an h3 under the settings h2",
  );
  assert.doesNotMatch(brain, /<h4>\{t\("เพิ่มหรืออัปเดตคู่แข่ง"/);
});

test("privacy page resolves the active language and exposes it on main", () => {
  const privacy = readWeb("app/privacy/page.tsx");
  assert.match(privacy, /import \{ getLang \} from "@\/lib\/i18n-server";/);
  assert.match(privacy, /const lang = await getLang\(\);/, "the page must resolve getLang()");
  assert.match(
    privacy,
    /<main[^>]*lang=\{lang\}/,
    "the main landmark must carry the resolved language",
  );
  assert.doesNotMatch(privacy, /lang="th"/, "the page language must not be hardcoded");
});

test("sources, items, and settings keep open-access capability gates", () => {
  const sources = readWeb("app/live/(shell)/sources/page.tsx");
  const configStart = sources.indexOf("const canConfigure = Boolean(");
  const configEnd = sources.indexOf("\n  );", configStart);
  assert.ok(configStart >= 0 && configEnd > configStart, "sources must define canConfigure");
  const canConfigure = sources.slice(configStart, configEnd);
  assert.match(canConfigure, /writable/);
  assert.match(canConfigure, /workspaceId/);
  assert.match(
    canConfigure,
    /!workspaceContext\.enabled/,
    "open access must allow configuration when workspaces are disabled",
  );
  assert.match(sources, /canConfigure=\{canConfigure\}/);

  const items = readWeb("app/live/(shell)/items/page.tsx");
  assert.match(
    items,
    /const canManageItems = caps\.manageItems \|\| \(writable && !workspaceContext\.enabled\);/,
    "open access must unlock item management",
  );
  assert.match(items, /\{canManageItems \? \(/);
  assert.match(items, /selectable=\{canManageItems\}/);

  const settings = readWeb("app/live/(shell)/settings/page.tsx");
  assert.match(
    settings,
    /const canManageItems = caps\.manageItems \|\| \(writable && !workspaceContext\?\.enabled\);/,
  );
  assert.match(
    settings,
    /const canManageSources = caps\.manageSources \|\| \(writable && !workspaceContext\?\.enabled\);/,
  );
  assert.match(
    settings,
    /const canExportData = caps\.exportData \|\| \(writable && !workspaceContext\?\.enabled\);/,
  );
  assert.match(
    settings,
    /\{!writable \? \(\s*<span className="pill pill-gray">/,
    "the read-only pill must only render when the variant is not writable",
  );
  assert.match(settings, /<T th="อ่านอย่างเดียว" \/>/);
});

test("sidebar lazy-loads PatchNotes and Overview defers activity after parallel waves", () => {
  const sidebar = readWeb("components/live/sidebar.tsx");
  assert.match(sidebar, /import dynamic from "next\/dynamic";/);
  assert.match(
    sidebar,
    /const LazyPatchNotes = dynamic\(\(\) => import\("\.\/patch-notes"\)\.then\(\(m\) => m\.PatchNotes\), \{\s*ssr: false,\s*\}\);/,
    "PatchNotes must stay behind next/dynamic with SSR disabled",
  );
  assert.match(sidebar, /<LazyPatchNotes initialOpen \/>/);

  const page = readWeb("app/live/(shell)/page.tsx");
  assert.match(page, /import \{ after \} from "next\/server";/);
  assert.match(
    page,
    /after\(touchWorkspaceActivity\(workspaceId \?\? undefined\)\);/,
    "workspace activity must be deferred with after()",
  );
  const waves = page.match(/await Promise\.all\(\[/g) ?? [];
  assert.ok(waves.length >= 2, `Overview must fan reads into parallel waves (saw ${waves.length})`);
  assert.match(page, /Wave 1:/);
  assert.match(page, /Wave 2:/);
});
