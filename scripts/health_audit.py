"""One-shot functional health crawl: mockup + prod-backed dev + Python API.

Collects HTTP status, console/page errors, failed requests, response timings,
layout overflow, broken images, and API probe latency. Read-only: never submits
a write form or a machine-API mutation with credentials.
"""

import json
import os
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

MOCKUP = "http://127.0.0.1:3000"
PROD = "http://127.0.0.1:3001"
PYAPI = "http://127.0.0.1:8010"

MOCKUP_ROUTES = [
    "/",
    "/live",
    "/live/items",
    "/live/ads",
    "/live/terms",
    "/live/ideas",
    "/live/plan",
    "/live/sources",
    "/live/settings",
    "/live/archive",
    "/live/trash",
    "/privacy",
    "/retired",
    "/join/device",
    "/login",
]

PROD_ROUTES = [
    "/",
    "/live",
    "/live/items",
    "/live/ads",
    "/live/terms",
    "/live/ideas",
    "/live/plan",
    "/live/sources",
    "/live/settings",
    "/live/archive",
    "/live/trash",
    "/privacy",
    "/retired",
    "/join/device?error=permission_denied",
]

IGNORE_FAILED = ("favicon", "hot-update", "__nextjs", "webpack", "chrome-extension")


def observe(page):
    """Attach collectors before navigation; returns the event buckets."""
    events = {"console": [], "pageerror": [], "failed": [], "http": []}

    def on_console(msg):
        if msg.type == "error":
            events["console"].append(msg.text[:300])

    def on_pageerror(err):
        events["pageerror"].append(str(err)[:300])

    def on_failed(req):
        url = req.url
        if any(token in url for token in IGNORE_FAILED):
            return
        events["failed"].append(f"{req.method} {url[:160]} :: {req.failure}")

    def on_response(resp):
        if resp.status >= 400 and resp.url.startswith(
            ("http://127.0.0.1:3000", "http://127.0.0.1:3001")
        ):
            if any(token in resp.url for token in IGNORE_FAILED):
                return
            events["http"].append(f"{resp.status} {resp.url[:160]}")

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("requestfailed", on_failed)
    page.on("response", on_response)
    return events


def audit_routes(browser, base, routes, storage_state=None):
    results = []
    for route in routes:
        ctx = browser.new_context(
            viewport={"width": 1440, "height": 900}, storage_state=storage_state
        )
        page = ctx.new_page()
        events = observe(page)
        started = time.perf_counter()
        response = None
        error = None
        try:
            response = page.goto(base + route, wait_until="domcontentloaded", timeout=45000)
            page.wait_for_timeout(1200)
        except Exception as exc:  # noqa: BLE001
            error = str(exc)[:300]
        elapsed = round(time.perf_counter() - started, 2)
        metrics = {}
        try:
            metrics = page.evaluate("""() => {
              const nav = performance.getEntriesByType('navigation')[0] || {};
              const imgs = [...document.querySelectorAll('img[src]')];
              return {
                ttfb: Math.round(nav.responseStart ?? 0),
                dcl: Math.round(nav.domContentLoadedEventEnd ?? 0),
                load: Math.round(nav.loadEventEnd ?? 0),
                scrollWidth: document.documentElement.scrollWidth,
                innerWidth: window.innerWidth,
                bodyHeight: document.body ? document.body.scrollHeight : 0,
                brokenImages: imgs.filter(i => i.complete && i.naturalWidth === 0).length,
                topTitle: (document.querySelector('h2, h1')?.textContent || '').trim().slice(0, 60),
              };
            }""")
        except Exception:  # noqa: BLE001
            pass
        final_url = page.url
        results.append(
            {
                "route": route,
                "status": response.status if response else None,
                "final": final_url.replace(base, ""),
                "elapsed_s": elapsed,
                "metrics": metrics,
                "console_errors": events["console"],
                "page_errors": events["pageerror"],
                "failed_requests": events["failed"],
                "http_errors": events["http"],
                "error": error,
            }
        )
        page.close()
        ctx.close()
    return results


def api_probes(page, base, token):
    probes = []
    req = page.context.request
    urls = [
        ("GET", "/api/health", None),
        ("GET", "/api/jobs/active", None),
        ("GET", "/api/export/items", None),
        ("GET", "/api/export/analysis", None),
        ("GET", "/api/jobs/1", None),
        ("GET", "/api/share/not-a-real-token/export", None),
    ]
    for method, path, body in urls:
        started = time.perf_counter()
        try:
            resp = req.fetch(
                base + path, method=method, data=body, timeout=60000, fail_on_status_code=False
            )
            elapsed = round(time.perf_counter() - started, 2)
            probes.append(
                {
                    "method": method,
                    "path": path,
                    "status": resp.status,
                    "elapsed_s": elapsed,
                    "content_type": resp.headers.get("content-type", "")[:80],
                    "bytes": len(resp.body()),
                }
            )
        except Exception as exc:  # noqa: BLE001
            probes.append({"method": method, "path": path, "error": str(exc)[:200]})
    return probes


def machine_probes(page, base):
    probes = []
    req = page.context.request
    for path in ("/api/agent/v1/claim", "/api/agent/v1/heartbeat", "/api/agent/v1/token"):
        started = time.perf_counter()
        try:
            resp = req.fetch(
                base + path,
                method="POST",
                data="{}",
                headers={"content-type": "application/json"},
                timeout=30000,
                fail_on_status_code=False,
            )
            probes.append(
                {
                    "path": path,
                    "status": resp.status,
                    "elapsed_s": round(time.perf_counter() - started, 2),
                    "body": resp.text()[:160],
                }
            )
        except Exception as exc:  # noqa: BLE001
            probes.append({"path": path, "error": str(exc)[:200]})
    return probes


def magic_token(base):
    body = {
        "type": "magiclink",
        "email": os.environ["E2E_PROD_EMAIL"],
        "options": {"redirect_to": base + "/auth/callback"},
    }
    req = urllib.request.Request(
        os.environ["SUPABASE_URL"].rstrip("/") + "/auth/v1/admin/generate_link",
        data=json.dumps(body).encode(),
        method="POST",
    )
    req.add_header("apikey", os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    req.add_header("Authorization", "Bearer " + os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode())["hashed_token"]


def pyapi_probes():
    probes = []
    endpoints = [
        "/api/summary",
        "/api/status",
        "/api/progress",
        "/api/profiles",
        "/api/archive",
        "/api/trash",
        "/api/keywords",
        "/api/items",
        "/app/dashboard.html",
        "/assets/css/component.css",
    ]
    for path in endpoints:
        started = time.perf_counter()
        try:
            with urllib.request.urlopen(PYAPI + path, timeout=60) as resp:
                payload = resp.read()
            probes.append(
                {
                    "path": path,
                    "status": 200,
                    "elapsed_s": round(time.perf_counter() - started, 2),
                    "bytes": len(payload),
                }
            )
        except urllib.error.HTTPError as exc:
            payload = exc.read()
            probes.append(
                {
                    "path": path,
                    "status": exc.code,
                    "elapsed_s": round(time.perf_counter() - started, 2),
                    "bytes": len(payload),
                }
            )
        except Exception as exc:  # noqa: BLE001
            probes.append({"path": path, "error": str(exc)[:200]})
    return probes


def main():
    token = magic_token(PROD)
    report = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        report["mockup"] = audit_routes(browser, MOCKUP, MOCKUP_ROUTES)

        # Anonymous prod redirect behavior.
        anon = browser.new_context(viewport={"width": 1280, "height": 900})
        anon_page = anon.new_page()
        resp = anon_page.goto(PROD + "/live", wait_until="domcontentloaded")
        redirect = anon_page.url
        anon.close()

        login_ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        login_page = login_ctx.new_page()
        login_page.goto(
            f"{PROD}/auth/callback?token_hash={token}&type=magiclink&next=%2Flive",
            wait_until="domcontentloaded",
        )
        login_page.wait_for_timeout(1800)
        storage = login_ctx.storage_state()
        login_page.close()
        login_ctx.close()

        report["anon_redirect"] = {
            "status": resp.status if resp else None,
            "final": redirect.replace(PROD, ""),
        }
        report["prod"] = audit_routes(browser, PROD, PROD_ROUTES, storage_state=storage)

        # Authed API probe context.
        api_ctx = browser.new_context(
            viewport={"width": 1280, "height": 900}, storage_state=storage
        )
        api_page = api_ctx.new_page()
        api_page.goto(PROD + "/live", wait_until="domcontentloaded")
        api_page.wait_for_timeout(600)
        report["prod_api"] = api_probes(api_page, PROD, token)
        report["prod_machine"] = machine_probes(api_page, PROD)
        report["prod_edit_page"] = []
        for item in (
            api_page.evaluate(
                "() => [...document.querySelectorAll('a[href*=\"/edit\"]')].slice(0,2).map(a=>a.getAttribute('href'))"
            )
            or []
        ):
            target = PROD + item
            resp2 = api_page.goto(target, wait_until="domcontentloaded")
            api_page.wait_for_timeout(500)
            report["prod_edit_page"].append(
                {
                    "route": item,
                    "status": resp2.status if resp2 else None,
                    "title": api_page.title(),
                }
            )
        api_ctx.close()

        # Machine endpoints must stay closed on the read-only mockup.
        mock_ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        mock_page = mock_ctx.new_page()
        mock_page.goto(MOCKUP + "/live", wait_until="domcontentloaded")
        report["mockup_machine"] = machine_probes(mock_page, MOCKUP)
        mock_ctx.close()
        browser.close()

    report["pyapi"] = pyapi_probes()
    out = Path("screenshots/health-audit.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=1), encoding="utf-8")

    def summarize(label, rows):
        print(f"\n== {label} ==")
        for row in rows:
            flags = []
            if row.get("status") not in (200,):
                flags.append(f"status={row.get('status')}")
            if row.get("error"):
                flags.append("error")
            for key in ("console_errors", "page_errors", "failed_requests", "http_errors"):
                if row.get(key):
                    flags.append(f"{key}={len(row[key])}")
            metrics = row.get("metrics") or {}
            overflow = metrics.get("scrollWidth", 0) - metrics.get("innerWidth", 0)
            if overflow > 2:
                flags.append(f"overflow={overflow}")
            if metrics.get("brokenImages"):
                flags.append(f"brokenImg={metrics['brokenImages']}")
            print(
                f"{row.get('route', row.get('path'))}: status={row.get('status')} "
                f"{row.get('elapsed_s')}s" + (f" [{', '.join(flags)}]" if flags else " ok")
            )

    summarize("mockup", report["mockup"])
    print("anon /live:", report["anon_redirect"])
    summarize("prod", report["prod"])
    summarize("prod api", report["prod_api"])
    summarize("prod machine", report["prod_machine"])
    for row in report["prod_edit_page"]:
        print("prod edit:", row)
    summarize("mockup machine", report["mockup_machine"])
    summarize("pyapi", report["pyapi"])
    print("\nreport:", out)


if __name__ == "__main__":
    main()
