"""Read-only mockup smoke: screenshot every /live page and assert fixtures render.

Usage: python scripts/smoke_mockup.py [--base http://127.0.0.1:3000] [--out screenshots/mockup-sync]
Asserts the mockup serves /live/* from fixtures with no login and no Supabase/API calls,
and that the regenerated prod-mirroring counts appear. Never writes. Exits nonzero when
any route, fixture selector, or isolation check fails.

Playwright is imported inside run() so the test suite can load the exit rule without the
browser dependency installed (the CI test job installs dev tools only).
"""

import argparse
import re
from pathlib import Path
from urllib.parse import urlsplit

PAGES = [
    ("/live", "#page-overview", "153"),
    ("/live/items", "#page-items", None),
    ("/live/monitor", "#page-monitor", "THB 89"),
    ("/live/ads", "#page-ads", None),
    ("/live/sources", "#page-sources", "Google News"),
    ("/live/terms", "#page-terms", None),
    ("/live/archive", "#page-archive", None),
    ("/live/trash", "#page-trash", None),
    ("/live/settings", "#page-settings", None),
    ("/live/settings?section=brain", "#brain-settings", "Raily"),
]


def run(base: str, out: Path) -> list[str]:
    from playwright.sync_api import sync_playwright

    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        origin = urlsplit(base)

        def allow_fixture_request(route):
            request = route.request
            target = urlsplit(request.url)
            if (
                (target.scheme, target.netloc) != (origin.scheme, origin.netloc)
                or target.path.startswith("/api/")
                or request.method not in {"GET", "HEAD"}
            ):
                errors.append(f"blocked mockup request: {request.method} {target.path}")
                route.abort()
                return
            route.continue_()

        ctx.route("**/*", allow_fixture_request)
        page = ctx.new_page()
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
                name = re.sub(r"[^a-zA-Z0-9_-]+", "-", path.strip("/")).strip("-") or "root"
                page.screenshot(caret="initial", path=str(out / f"{name}.png"), full_page=True)
                page.set_viewport_size({"width": 320, "height": 568})
                main = page.locator("main")
                if main.evaluate("el => el.scrollWidth > el.clientWidth + 1"):
                    errors.append(f"{path}: dashboard overflows at 320px")
                page.set_viewport_size({"width": 1440, "height": 900})
                print(f"ok {path}")
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{path}: {exc}")

        try:
            page.goto(base + "/live", wait_until="domcontentloaded")
            page.locator(".rail-launcher").wait_for(state="visible", timeout=10_000)
            for width, height in [(320, 568), (390, 844), (1024, 600), (1280, 720), (1440, 900)]:
                page.set_viewport_size({"width": width, "height": height})
                page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
                assert page.evaluate("window.scrollY > 0"), f"page did not scroll at {width}px"
                for selector in (".cookie-more", ".cookie-accept"):
                    assert page.locator(selector).evaluate("""el => {
                        const {x, y, width, height} = el.getBoundingClientRect();
                        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
                    }"""), f"cookie notice control {selector} is obstructed at {width}px"
                if width >= 1024:
                    sidebar = page.locator(".sidebar").bounding_box()
                    assert sidebar and abs(sidebar["y"]) <= 1 and sidebar["height"] <= height + 1
                    footer = page.locator(".sidebar-footer").bounding_box()
                    assert footer and footer["y"] + footer["height"] <= height + 1
                    left = page.locator(".topbar-left")
                    assert left.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
                page.evaluate("window.scrollTo(0, 550)")
                launcher = page.locator(".rail-launcher")
                launcher.click()
                panel = page.locator("#raily:popover-open")
                panel.wait_for()
                bounds = panel.bounding_box()
                assert bounds and 0 <= bounds["x"] and bounds["x"] + bounds["width"] <= width
                assert 0 <= bounds["y"] and bounds["y"] + bounds["height"] <= height
                assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
                assert page.locator(".main").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
                if width in (390, 1440):
                    page.screenshot(caret="initial", path=str(out / f"raily-{width}.png"))
                page.keyboard.press("Escape")
                panel.wait_for(state="hidden")
            launcher.click()
            panel.get_by_role("button", name="Product help").click()
            page.locator(".rail-panel .rail-chip").first.wait_for()
            page.locator(".rail-panel .rail-chip").first.click()
            page.wait_for_timeout(1200)
            if "Raily" not in page.content():
                errors.append("rail: panel content missing")
            page.screenshot(caret="initial", path=str(out / "rail-chat.png"), full_page=False)
            page.locator("#rail-panel").get_by_role("button", name="Minimize chat").click()
            print("ok rail panel")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"rail: {exc}")

        try:
            page.locator(".lead-studio").wait_for(state="visible", timeout=10_000)
            page.locator(".lead-hero").wait_for(state="visible", timeout=10_000)
            if page.locator(".lead-todo-list").count() == 0:
                errors.append("lead-studio: todo list missing")
            if page.locator(".lead-qlink-card").count() == 0:
                errors.append("lead-studio: quick link cards missing")
            page.locator(".rail-launcher").click()
            before_ai = page.locator(".lead-msg-ai").count()
            page.locator(".lead-prompts .chip").last.click()
            page.locator(".lead-msg-ai").nth(before_ai).wait_for(state="visible")
            toggle_btn = page.locator(".lead-chat-pane .card-head button").first
            toggle_btn.click()
            page.locator(".lead-onboard-box").wait_for(state="visible", timeout=5_000)
            toggle_btn.click()
            page.keyboard.press("Escape")
            first_todo_btn = page.locator(".lead-todo-item button").first
            if first_todo_btn.count():
                first_todo_btn.click()
                page.wait_for_timeout(200)
            print("ok lead studio")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"lead-studio: {exc}")

        try:
            page.goto(base + "/live", wait_until="domcontentloaded")
            drawer = page.locator(".overview-evidence-drawer")
            if drawer.count() and not drawer.first.evaluate("el => el.open"):
                drawer.locator("summary").first.click()
            wt = page.locator("#overview-walkthrough")
            wt.wait_for(state="visible", timeout=10_000)
            wt.locator('[data-walkthrough="mode-description"]').click()
            wt.locator('[data-walkthrough="mode-link"]').click()
            wt.locator('[data-walkthrough="start-continue"]').click()
            wt.locator('[data-walkthrough="discovery-evidence"] summary').click()
            if "Silom Bento Kitchen" not in wt.inner_text():
                errors.append("walkthrough: suggested competitor missing")
            wt.locator('[data-walkthrough="confirm-url"]').click()
            if "THB 99" not in wt.locator('[data-walkthrough="last-known-price"]').inner_text():
                errors.append("walkthrough: THB 99 baseline missing")
            wt.locator('[data-walkthrough="check-now"]').click()
            if "THB 119" not in wt.locator('[data-walkthrough="last-known-price"]').inner_text():
                errors.append("walkthrough: THB 119 finding missing")
            wt.locator('[data-walkthrough="evidence-disclosure"] summary').click()
            ev_text = wt.locator('[data-walkthrough="evidence-disclosure"]').inner_text()
            if "24 Nov 2026" not in ev_text or "27 Nov 2026" not in ev_text:
                errors.append("walkthrough: dated observations missing from disclosure")
            wt.locator('[data-walkthrough="check-now"]').click()
            if "No new finding" not in wt.locator('[data-walkthrough="check-status"]').inner_text():
                errors.append("walkthrough: unchanged check status missing")
            wt.locator('[data-walkthrough="simulate-failure"]').click()
            if (
                "Incomplete check"
                not in wt.locator('[data-walkthrough="check-status"]').inner_text()
            ):
                errors.append("walkthrough: incomplete check label missing")
            if "THB 119" not in wt.locator('[data-walkthrough="last-known-price"]').inner_text():
                errors.append("walkthrough: THB 119 not preserved on failed check")
            print("ok overview walkthrough")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"walkthrough: {exc}")

        try:
            page.set_viewport_size({"width": 390, "height": 844})
            for retired in ("analysis", "ideas", "plan"):
                page.goto(base + "/live/" + retired, wait_until="domcontentloaded")
                if urlsplit(page.url).path != "/live" or urlsplit(page.url).fragment != "raily":
                    errors.append(f"{retired}: did not redirect to Raily")
                page.locator("#raily:popover-open").wait_for(state="visible", timeout=10_000)
            page.goto(base + "/live?days=7", wait_until="domcontentloaded")
            page.get_by_role("button", name="Ask Raily", exact=True).first.click()
            page.locator("#raily:popover-open").wait_for()
            page.keyboard.press("Escape")
            page.locator(".mobile-menu-trigger").click()
            page.locator('.mobile-nav a[href*="#raily"]').click()
            page.wait_for_url(re.compile(r"/live\?days=7#raily$"), timeout=10_000)
            page.locator("#raily:popover-open").wait_for()
            page.locator("#raily").get_by_role("button", name="Minimize chat").click()
            page.locator(".mobile-menu-trigger").click()
            page.locator('.mobile-nav a[href*="#raily"]').click()
            page.locator("#raily:popover-open").wait_for()
            for prompt in ("Analyze the evidence", "Suggest content ideas", "Draft next week"):
                chip = page.locator("#raily .lead-prompts .chip").filter(has_text=prompt)
                before = page.locator("#raily .lead-msg-ai").count()
                chip.click()
                page.locator("#raily .lead-msg-ai").nth(before).wait_for(state="visible")
            print("ok Raily redirects and chat prompts")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"raily chat capabilities: {exc}")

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
