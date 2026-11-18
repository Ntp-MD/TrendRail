"""Regression check for layout shift on the legacy static UI.

Starts the Python API on a local port, opens each page in headless Chromium, and
fails if cumulative layout shift exceeds the threshold. No external network.
"""

import os
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 8012
THRESHOLD = 0.01
PAGES = ("/live", "/")

OBSERVER = """
window.__cls = 0;
window.__shifts = [];
new PerformanceObserver((list) => {
  for (const event of list.getEntries()) {
    if (event.hadRecentInput) continue;
    window.__cls += event.value;
    window.__shifts.push({
      value: event.value,
      sources: (event.sources || []).map((source) => ({
        node: source.node ? source.node.nodeName + '.' + String(source.node.className || '').slice(0, 60) : null,
        prev: source.previousRect ? [Math.round(source.previousRect.y), Math.round(source.previousRect.height)] : null,
        curr: source.currentRect ? [Math.round(source.currentRect.y), Math.round(source.currentRect.height)] : null,
      })),
    });
  }
}).observe({ type: 'layout-shift', buffered: true });
"""


def main() -> int:
    server = subprocess.Popen(
        [sys.executable, "backend/server.py"],
        cwd=ROOT,
        env=dict(os.environ, PORT=str(PORT)),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    failures = []
    try:
        time.sleep(2)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            for path in PAGES:
                context = browser.new_context(viewport={"width": 1568, "height": 900})
                context.add_init_script(OBSERVER)
                page = context.new_page()
                page.goto(f"http://127.0.0.1:{PORT}{path}", wait_until="networkidle", timeout=30000)
                page.wait_for_timeout(1500)
                cls = page.evaluate("window.__cls")
                status = "ok" if cls < THRESHOLD else "FAIL"
                print(f"{status} {path} cls={cls:.5f}")
                if cls >= THRESHOLD:
                    failures.append(path)
                    for shift in page.evaluate("window.__shifts"):
                        print(f"  shift {shift['value']:.5f}")
                        for source in shift["sources"]:
                            print(f"    {source['node']} {source['prev']} -> {source['curr']}")
                context.close()
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=5)

    if failures:
        print(f"layout shift above {THRESHOLD}: {', '.join(failures)}")
        return 1
    print(f"all pages below cls {THRESHOLD}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
