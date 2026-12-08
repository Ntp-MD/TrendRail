"""Read-only PUC runtime audit for overflow, mobile ergonomics, and hidden panels."""

import argparse
import json
import re
import urllib.parse
from dataclasses import asdict, dataclass

TRIGGER_SELECTOR = '[aria-haspopup], [aria-expanded], [aria-controls], [popovertarget], details > summary, [role="tab"]'
PANEL_SELECTOR = (
    '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], '
    '[role="tooltip"], [role="tabpanel"], [popover], dialog[open], details[open]'
)
DESTRUCTIVE = re.compile(
    r"\b(?:delete|remove|erase|purge|destroy|reset|logout|log[\s-]*out|sign[\s-]*out|"
    r"revoke|deactivate|unlink|trash|discard)\b"
    r"|\u0e25\u0e1a|\u0e25\u0e49\u0e32\u0e07|\u0e23\u0e35\u0e40\u0e0b\u0e47\u0e15"
    r"|\u0e2d\u0e2d\u0e01\u0e08\u0e32\u0e01\u0e23\u0e30\u0e1a\u0e1a|\u0e2a\u0e25\u0e31\u0e1a",
    re.IGNORECASE,
)
DEFAULT_VIEWPORTS, DEFAULT_THEMES = "1440x900,390x844", "light,dark"


@dataclass(frozen=True)
class Finding:
    check: str
    message: str
    severity: str = "error"


def parse_viewports(raw: str) -> list[tuple[int, int]]:
    values = []
    for part in raw.split(","):
        match = re.fullmatch(r"\s*(\d{1,5})\s*[xX]\s*(\d{1,5})\s*", part)
        if not match or min(int(match[1]), int(match[2])) < 1:
            raise ValueError(f"invalid viewport {part!r}; expected WIDTHxHEIGHT")
        values.append((int(match[1]), int(match[2])))
    return values


def is_safe_trigger(label: str) -> bool:
    text = " ".join(str(label or "").split())
    return bool(text) and DESTRUCTIVE.search(text) is None


def classify_findings(findings: list[dict]) -> dict:
    errors = [item for item in findings if item.get("severity", "error") == "error"]
    warnings = [item for item in findings if item.get("severity", "error") != "error"]
    return {"errors": errors, "warnings": warnings}


def format_report(report: dict) -> str:
    lines = [f"PUC runtime audit - {report.get('url', '')}"]
    for run in report.get("runs", []):
        findings = run.get("findings", [])
        lines.append(
            f"[{run.get('theme')}] {run.get('viewport')}: "
            f"{'PASS' if not findings else 'ISSUES'}; "
            f"triggers={run.get('triggers_opened', 0)} nested-depth2={run.get('nested_depth2', 0)}"
        )
        grouped = classify_findings(findings)
        for finding in grouped["errors"] + grouped["warnings"]:
            lines.append(f"  - [{finding['check']}] {finding['message']}")
    summary = report.get("summary", {})
    lines.append(
        f"Summary: {summary.get('errors', 0)} error(s), "
        f"{summary.get('warnings', 0)} warning(s) across "
        f"{len(report.get('runs', []))} run(s)"
    )
    return "\n".join(lines)


_JS_PAGE = r"""(config) => {
  const vis = (el) => { const s = getComputedStyle(el), r = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0' && r.width > 0 && r.height > 0; };
  const name = (el) => (el.getAttribute('aria-label') || el.innerText || el.textContent || el.title || '').trim().replace(/\s+/g, ' ');
  const issues = [], scroll = document.documentElement.scrollWidth, inner = window.innerWidth;
  if (scroll > inner) issues.push(['overflow', `Horizontal overflow: scrollWidth ${scroll} > innerWidth ${inner}.`]);
  if (config.mobile) {
    const prose = (el) => el.tagName === 'A' && Boolean(el.closest('p, dd, blockquote, figcaption, [class*="prose"]') && getComputedStyle(el).display === 'inline');
    const controls = 'a[href], button, summary, input, select, textarea, [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [tabindex]:not([tabindex="-1"])';
    const skipped = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);
    for (const el of document.querySelectorAll(controls)) {
      if (el.disabled || el.getAttribute('aria-disabled') === 'true' || prose(el) || !vis(el)) continue;
      const box = el.getBoundingClientRect(); if (box.width < 44 || box.height < 44) issues.push(['touch-target', `${name(el)}: ${Math.round(box.width)}x${Math.round(box.height)}px; minimum is 44x44px.`]);
      if (el.matches('select, textarea') || (el.tagName === 'INPUT' && !skipped.has((el.getAttribute('type') || 'text').toLowerCase()))) {
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size < 16) issues.push(['input-font-size', `${name(el)}: ${size}px; minimum is 16px.`]);
      }
    }
  }
  window.__pucAudit = {visible: vis, name, triggers: config.triggers, panels: config.panels, uid: 0};
  return issues;
}"""
_JS_HARVEST = r"""(scope) => {
  const api = window.__pucAudit, root = scope ? document.querySelector(scope) : document.body;
  if (!root) return [];
  document.querySelectorAll('[data-puc-trigger], [data-puc-before]').forEach((el) => { el.removeAttribute('data-puc-trigger'); el.removeAttribute('data-puc-before'); }); [...document.querySelectorAll(api.panels)].filter(api.visible).forEach((el) => el.setAttribute('data-puc-before', '1'));
  return [...root.querySelectorAll(api.triggers)].filter((el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true' && api.visible(el)).map((el) => {
    const id = el.dataset.pucId || (el.dataset.pucId = `puc-${++api.uid}`);
    el.setAttribute('data-puc-trigger', id);
    const target = (el.getAttribute('aria-controls') || el.getAttribute('popovertarget') || '').trim().split(/\s+/)[0];
    const details = el.tagName === 'SUMMARY' ? el.parentElement : null, popover = target ? document.getElementById(target) : null;
    const open = details ? Boolean(details.open) : el.hasAttribute('popovertarget') ? Boolean(popover && popover.matches(':popover-open')) : el.getAttribute('aria-expanded') === 'true' || el.getAttribute('aria-selected') === 'true';
    return {id, label: api.name(el), target, already_open: open};
  });
}"""
_JS_PANEL = r"""([marker, target, label]) => {
  const api = window.__pucAudit;
  let panel = target ? document.getElementById(target) : null;
  if (panel && !api.visible(panel)) panel = null;
  if (!panel) { const fresh = [...document.querySelectorAll(api.panels)].filter((el) => api.visible(el) && !el.hasAttribute('data-puc-before')); panel = fresh[fresh.length - 1] || null; }
  document.querySelectorAll('[data-puc-before]').forEach((el) => el.removeAttribute('data-puc-before')); if (!panel) return null;
  panel.setAttribute('data-puc-panel', marker);
  const box = panel.getBoundingClientRect(), viewport = {width: innerWidth, height: innerHeight};
  const overlay = panel.matches('dialog, [popover], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"]') || ['absolute', 'fixed'].includes(getComputedStyle(panel).position);
  const issues = [];
  if (box.left < -1 || box.right > viewport.width + 1 || (overlay && (box.top < -1 || box.bottom > viewport.height + 1))) {
    issues.push(['panel-clamp', `"${label}" panel extends outside ${viewport.width}x${viewport.height}: left=${Math.round(box.left)}, top=${Math.round(box.top)}, right=${Math.round(box.right)}, bottom=${Math.round(box.bottom)}.`]);
  }
  const points = [], add = (point, x, y) => { if (x >= 0 && x < viewport.width && y >= 0 && y < viewport.height) points.push({point, x, y}); }; add('center', box.left + box.width / 2, box.top + box.height / 2);
  [...panel.querySelectorAll('button, [role="button"], a[href], input, select, textarea, summary, [role="tab"]')].filter(api.visible).slice(0, 3).forEach((el) => {
    const control = el.getBoundingClientRect(); add('control', control.left + control.width / 2, control.top + control.height / 2);
  });
  const missed = points.map((point) => { const hit = document.elementFromPoint(point.x, point.y); return {point: point.point, ok: Boolean(hit && panel.contains(hit)), hit: hit ? hit.tagName.toLowerCase() : 'none'}; }).filter((point) => !point.ok);
  if (missed.length) issues.push(['panel-hit-test', `"${label}" is obscured at ` + missed.map((point) => `${point.point}->${point.hit}`).join(', ') + '.']);
  return {overlay, issues};
}"""


def _scan(page, args, findings, state, scope=None, depth=1):
    while state["opened"] < args.max_triggers:
        for trigger in page.evaluate(_JS_HARVEST, scope):
            if (
                trigger["id"] not in state["seen"]
                and not trigger["already_open"]
                and is_safe_trigger(trigger["label"])
            ):
                break
        else:
            return
        state["seen"].add(trigger["id"])
        locator = page.locator(f'[data-puc-trigger="{trigger["id"]}"]')
        try:
            locator.click(timeout=args.timeout_ms)
            page.wait_for_timeout(300)
            panel = page.evaluate(_JS_PANEL, [trigger["id"], trigger["target"], trigger["label"]])
        except Exception as exc:  # noqa: BLE001 - report and keep sweeping
            findings.append(Finding("panel-open", f"{trigger['label']}: {exc}"[:300], "warning"))
            continue
        if panel is None:
            continue
        state["opened"] += 1
        state["depth2"] += int(depth >= 2)
        for check, message in panel["issues"]:
            findings.append(Finding(check, message))
        if depth < 3:
            _scan(page, args, findings, state, f'[data-puc-panel="{trigger["id"]}"]', depth + 1)
        if panel["overlay"]:
            panel_locator = page.locator(f'[data-puc-panel="{trigger["id"]}"]')
            if panel_locator.is_visible():
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)
                if panel_locator.is_visible():
                    findings.append(
                        Finding(
                            "panel-escape", f'"{trigger["label"]}" did not close on one Escape.'
                        )
                    )
                    state["stuck"] = True
        if state["stuck"]:
            return


def _audit_run(browser, args, width, height, theme):
    findings, console_errors, page_errors = [], [], []
    context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme)
    origin = f"{urllib.parse.urlparse(args.url).scheme}://{urllib.parse.urlparse(args.url).netloc}"
    context.add_cookies([{"name": "trendrail-theme", "value": theme, "url": origin}])
    page = context.new_page()

    def on_console(message):
        if message.type == "error":
            console_errors.append(message.text)

    page.on("console", on_console)
    page.on("pageerror", lambda error: page_errors.append(str(error)))
    state = {"opened": 0, "depth2": 0, "seen": set(), "stuck": False}
    try:
        page.goto(args.url, wait_until="domcontentloaded", timeout=args.timeout_ms)
        page.wait_for_timeout(300)
        issues = page.evaluate(
            _JS_PAGE,
            {"mobile": width < 1024, "triggers": TRIGGER_SELECTOR, "panels": PANEL_SELECTOR},
        )
        findings.extend(Finding(*issue) for issue in issues)
        if args.max_triggers:
            _scan(page, args, findings, state)
    except Exception as exc:  # noqa: BLE001 - keep other viewport/theme runs useful
        findings.append(Finding("runtime", str(exc).splitlines()[0][:300]))
    finally:
        for check, messages in (("console", console_errors), ("pageerror", page_errors)):
            for message in list(dict.fromkeys(messages))[:20]:
                findings.append(Finding(check, message[:300]))
        context.close()
    return {
        "viewport": f"{width}x{height}",
        "theme": theme,
        "triggers_opened": state["opened"],
        "nested_depth2": state["depth2"],
        "findings": [asdict(finding) for finding in findings],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True, help="absolute http(s) URL to audit")
    parser.add_argument("--viewports", type=parse_viewports, default=DEFAULT_VIEWPORTS)
    parser.add_argument("--themes", default=DEFAULT_THEMES)
    parser.add_argument("--max-triggers", type=int, default=16)
    parser.add_argument("--timeout-ms", type=int, default=15000)
    parser.add_argument("--out", help="optional JSON report path")
    parser.add_argument("--fail-on-issues", action="store_true")
    args = parser.parse_args(argv)
    parsed = urllib.parse.urlparse(args.url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        parser.error("--url must be an absolute http(s) URL")
    themes = [item.strip().lower() for item in args.themes.split(",") if item.strip()]
    if not themes or set(themes) - {"light", "dark"}:
        parser.error("--themes must be light and/or dark")
    if args.max_triggers < 0 or args.timeout_ms < 1:
        parser.error("--max-triggers must be >= 0 and --timeout-ms must be > 0")

    from playwright.sync_api import sync_playwright

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        try:
            runs = [
                _audit_run(browser, args, *vp, theme) for vp in args.viewports for theme in themes
            ]
        finally:
            browser.close()
    grouped = classify_findings([finding for run in runs for finding in run["findings"]])
    report = {
        "url": args.url,
        "runs": runs,
        "summary": {"errors": len(grouped["errors"]), "warnings": len(grouped["warnings"])},
    }
    print(format_report(report))
    if args.out:
        with open(args.out, "w", encoding="utf-8") as handle:
            json.dump(report, handle, indent=2)
            handle.write("\n")
        print(f"JSON report: {args.out}")
    return int(args.fail_on_issues and bool(grouped["errors"] or grouped["warnings"]))


if __name__ == "__main__":
    raise SystemExit(main())
