"""Read-only mockup smoke: screenshot every /live page and assert fixtures render.

Usage: python scripts/smoke_mockup.py [--base http://127.0.0.1:3000] [--out screenshots/mockup-sync]
Asserts the mockup serves /live/* from fixtures with no login and no Supabase/API calls,
and that the regenerated prod-mirroring counts appear. Never writes. Exits nonzero when
any route, fixture selector, or isolation check fails.

Playwright is imported inside run() so the test suite can load the exit rule without the
browser dependency installed (the CI test job installs dev tools only).
"""

import argparse
from pathlib import Path

PAGES = [
    ("/live", "#page-overview", "153"),
    ("/live/items", "#page-items", None),
    ("/live/analysis", "#page-analysis", None),
    ("/live/ads", "#page-ads", None),
    ("/live/plan", "#page-plan", None),
    ("/live/sources", "#page-sources", "Google News"),
    ("/live/terms", "#page-terms", None),
    ("/live/ideas", "#page-ideas", None),
    ("/live/archive", "#page-archive", None),
    ("/live/trash", "#page-trash", None),
    ("/live/settings", "#page-settings", None),
]


def run(base: str, out: Path) -> list[str]:
    from playwright.sync_api import sync_playwright

    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        requests = []
        page.on("request", lambda r: requests.append(r.url))
        for path, selector, expect_text in PAGES:
            try:
                # Dev server compiles each route on first visit; retry the goto so a
                # mid-compile ERR_ABORTED doesn't fail the smoke.
                resp = None
                for _ in range(4):
                    try:
                        resp = page.goto(base + path, wait_until="domcontentloaded")
                        break
                    except Exception:  # noqa: BLE001
                        page.wait_for_timeout(2500)
                if resp is None or resp.status != 200:
                    errors.append(f"{path}: no 200 response")
                    continue
                page.wait_for_timeout(1500)
                loc = page.locator(selector).first
                loc.wait_for(state="attached", timeout=10_000)
                if expect_text and expect_text not in page.content():
                    errors.append(f"{path}: expected '{expect_text}' in page")
                name = path.strip("/").replace("/", "-") or "root"
                page.screenshot(path=str(out / f"{name}.png"), full_page=True)
                print(f"ok {path}")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{path}: {exc}")
        backend = [u for u in requests if "supabase.co" in u or "/api/" in u]
        if backend:
            errors.append(f"mockup called backend: {backend[:3]}")
        ctx.close()
        browser.close()

    print(f"screenshots={len(list(out.glob('*.png')))} dir={out}")
    print(f"errors={errors}")
    return errors


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:3000")
    ap.add_argument("--out", default="screenshots/mockup-sync")
    args = ap.parse_args(argv)

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    # Evidence must come from this run only: never leave a previous pass's screenshots behind.
    stale = list(out.glob("*.png"))
    for old in stale:
        old.unlink()
    if stale:
        print(f"cleared {len(stale)} previous screenshots in {out}")
    errors = run(args.base, out)
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
