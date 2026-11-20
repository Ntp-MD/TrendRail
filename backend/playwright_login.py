#!/usr/bin/env python3
"""One-time headed login for TikTok / Facebook Playwright sessions.

Usage: python backend/playwright_login.py tiktok | facebook [--worker]
A browser window opens — log in once, then close the window (worker mode) or press
Enter (interactive mode). Session persists under sessions/<platform>/ (gitignored,
machine-local only). When BROWSERLESS_TOKEN is set, the same login is captured into a
named Browserless authenticated profile instead; a live URL is printed so a human can
complete CAPTCHA/2FA without sharing credentials with the script. A completion sentinel
is written only after a clean finish; the worker keys success off that file.
"""

import os
import sys
import threading
import urllib.parse

from runtime import PW_SESSIONS, UA

# Must match worker.LOGIN_SENTINEL / worker.LOGIN_WORKER_FLAG.
LOGIN_SENTINEL = ".login-complete"
WORKER_FLAG = "--worker"


def _wait_for_window_close(page) -> None:
    """Non-interactive completion: the owner closes the browser window."""
    while True:
        try:
            if page.is_closed():
                return
            page.wait_for_timeout(500)
        except Exception:  # context/browser already torn down
            return


def _remote_login(playwright, kind: str, home: str, worker_mode: bool) -> bool:
    """Log in on a remote Browserless profile and save the authenticated state."""
    from services.sources import _bless_api, _pw_remote_profile

    origin, token, quoted = _pw_remote_profile(kind)
    profile = urllib.parse.unquote(quoted)
    session = _bless_api("POST", origin, "/profile", token, {"name": profile})
    browser = playwright.chromium.connect_over_cdp(session["connect"], timeout=60_000)
    completed = False
    try:
        ctx = browser.contexts[0]
        page = ctx.new_page()
        page.goto(home, timeout=60_000)
        cdp = ctx.new_cdp_session(page)
        try:
            live = cdp.send("Browserless.liveURL", {"timeout": 600_000, "interactable": True})
            print(f"Open this link to log in to {kind}: {live['liveURL']}")
        except Exception as exc:  # noqa: BLE001 - live URL is a convenience, not required
            print(
                f"live URL unavailable ({exc}); drive the remote browser via CDP", file=sys.stderr
            )
        if worker_mode:
            done = threading.Event()
            cdp.on("Browserless.liveComplete", lambda *_: done.set())
            print("Waiting for the live session to finish (up to 10 minutes)...")
            done.wait(timeout=600)
            completed = True
        else:
            try:
                input()
            except EOFError:
                print("No terminal input available; nothing was saved.", file=sys.stderr)
            else:
                page.wait_for_timeout(1500)
                completed = True
        if completed:
            result = cdp.send("Browserless.saveProfile", {"name": profile})
            completed = bool(result.get("ok"))
    finally:
        browser.close()
    return completed


def main(argv: list[str] | None = None) -> None:
    args = list(sys.argv[1:] if argv is None else argv)
    worker_mode = WORKER_FLAG in args
    args = [arg for arg in args if arg != WORKER_FLAG]
    kind = (args[0] if args else "").strip().lower()
    if kind not in ("tiktok", "facebook"):
        print(__doc__)
        sys.exit(2)
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print(
            "playwright not installed — run: python -m pip install playwright && python -m playwright install chromium"
        )
        sys.exit(1)
    home = {"tiktok": "https://www.tiktok.com/foryou", "facebook": "https://www.facebook.com/"}[
        kind
    ]
    session_dir = PW_SESSIONS / kind
    sentinel = session_dir / LOGIN_SENTINEL
    # A stale sentinel from an earlier successful run must never count as this run's result.
    sentinel.unlink(missing_ok=True)

    completed = False
    with sync_playwright() as p:
        if os.environ.get("BROWSERLESS_TOKEN", "").strip():
            completed = _remote_login(p, kind, home, worker_mode)
        else:
            ctx = p.chromium.launch_persistent_context(
                str(session_dir),
                headless=False,
                args=["--no-sandbox", "--disable-blink-features=AutomationControlled"],
                user_agent=UA,
                locale="th-TH",
                timezone_id="Asia/Bangkok",
            )
            try:
                page = ctx.new_page()
                page.goto(home, timeout=60000)
                if worker_mode:
                    print(
                        f"Log in to {kind} in the opened browser window, then close the window to save."
                    )
                    _wait_for_window_close(page)
                    completed = True
                else:
                    print(
                        f"Log in to {kind} in the opened browser window, then press Enter here to save + close."
                    )
                    try:
                        input()
                    except EOFError:
                        print("No terminal input available; nothing was saved.", file=sys.stderr)
                    else:
                        try:
                            page.wait_for_timeout(1500)
                        except Exception:
                            pass
                        completed = True
            finally:
                try:
                    ctx.close()
                except Exception:
                    pass

    if not completed:
        print(f"no completed login for {kind}; nothing saved", file=sys.stderr)
        sys.exit(1)
    sentinel.parent.mkdir(parents=True, exist_ok=True)
    sentinel.write_text("ok\n", encoding="utf-8")
    if os.environ.get("BROWSERLESS_TOKEN", "").strip():
        print(f"saved Browserless profile for {kind} — now Fetch with {kind} in the dashboard.")
    else:
        print(f"saved sessions/{kind}/ — now Fetch with {kind} in the dashboard.")


if __name__ == "__main__":
    main()
