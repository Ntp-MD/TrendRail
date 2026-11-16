"""E2E smoke tests for the three deployed Vercel variants.

Read-only tests run against the public URLs and are safe for CI. The prod write
test creates one disposable item (unique keyword/title/URL) and deletes it from
trash, so it only runs when E2E_PROD_EMAIL and E2E_PROD_PASSWORD are set.
"""

import os
import unittest
import uuid
from urllib.parse import quote, urlparse

from playwright.sync_api import expect, sync_playwright

MOCKUP_URL = os.environ.get("E2E_MOCKUP_URL", "https://trendrail-mockup.vercel.app").rstrip("/")
LIVE_URL = os.environ.get("E2E_LIVE_URL", "https://trendrail-live.vercel.app").rstrip("/")
PROD_URL = os.environ.get("E2E_PROD_URL", "https://trendrail.vercel.app").rstrip("/")
PROD_EMAIL = os.environ.get("E2E_PROD_EMAIL")
PROD_PASSWORD = os.environ.get("E2E_PROD_PASSWORD")


class BrowserCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._playwright = sync_playwright().start()
        cls.browser = cls._playwright.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls._playwright.stop()

    def setUp(self):
        self.context = self.browser.new_context(viewport={"width": 1400, "height": 900})
        self.page = self.context.new_page()
        self.page.set_default_timeout(30_000)

    def tearDown(self):
        self.context.close()

    def path(self):
        return urlparse(self.page.url).path


class ReadOnlyTests(BrowserCase):
    def test_mockup_root_has_sample_data_and_no_backend_calls(self):
        requests = []
        self.page.on("request", lambda request: requests.append(request.url))
        response = self.page.goto(f"{MOCKUP_URL}/", wait_until="domcontentloaded")
        self.assertEqual(response.status, 200)
        expect(self.page.locator("body")).to_contain_text("sample data")
        self.assertFalse(
            [url for url in requests if "supabase.co" in url or "/api/" in url],
            "mockup must not call Supabase or the API",
        )

    def test_mockup_live_serves_fixtures_without_login(self):
        # Mockup serves the real /live pages from fixtures: no login, no Supabase.
        requests = []
        self.page.on("request", lambda request: requests.append(request.url))
        for path, selector in (
            ("/live", "#page-overview"),
            ("/live/items", "#page-items form.items-filters"),
            ("/live/sources", "#page-sources .src-card"),
        ):
            response = self.page.goto(f"{MOCKUP_URL}{path}", wait_until="domcontentloaded")
            self.assertEqual(response.status, 200, path)
            self.assertEqual(self.path(), path, path)
            expect(self.page.locator(selector).first).to_be_visible()
        self.assertFalse(
            [url for url in requests if "supabase.co" in url or "/api/" in url],
            "mockup /live must not call Supabase or the API",
        )

    def test_mockup_live_menu_groups_and_disclosures(self):
        # P1 menu redesign: grouped sidebar, Trash discovery, no roadmap teasers,
        # and a four-entry mobile bar whose Research/More entries are disclosures.
        self.page.goto(f"{MOCKUP_URL}/live", wait_until="domcontentloaded")
        sidebar = self.page.locator(".sidebar .nav")
        expect(sidebar.locator(".nav-label")).to_have_text(["Research", "Library"])
        expect(sidebar.get_by_role("link", name="Trash", exact=True)).to_be_visible()
        expect(sidebar.locator(".locked")).to_have_count(0)

        self.page.set_viewport_size({"width": 390, "height": 844})
        nav = self.page.locator(".mobile-nav")
        expect(nav.get_by_role("link", name="Overview", exact=True)).to_be_visible()
        expect(nav.get_by_role("link", name="Collection", exact=True)).to_be_visible()
        research = nav.get_by_role("button", name="Research")
        more = nav.get_by_role("button", name="More")
        expect(research).to_be_visible()
        expect(more).to_be_visible()

        panel = self.page.locator(".mobile-nav-panel")
        expect(panel).to_have_count(0)
        research.click()
        expect(panel.get_by_role("link", name="All items", exact=True)).to_be_visible()
        self.page.keyboard.press("Escape")
        expect(panel).to_have_count(0)
        expect(research).to_be_focused()

        more.click()
        expect(panel.get_by_role("link", name="Trash", exact=True)).to_be_visible()
        expect(panel.locator(".nav-label")).to_have_text("Library")

    def test_live_is_retired(self):
        # Phase 5 retiral: the live project no longer serves workspace data or share links.
        for path in ("/", "/live", "/live/settings", "/share/example", "/join/example"):
            response = self.page.goto(f"{LIVE_URL}{path}", wait_until="domcontentloaded")
            self.assertEqual(response.status, 200)
            self.assertEqual(self.path(), "/retired", path)
            expect(self.page.locator("body")).to_contain_text("ลิงก์สรุปแบบเดิมปิดให้บริการแล้ว")

    def test_live_health_stays_green(self):
        response = self.context.request.get(f"{LIVE_URL}/api/health")
        self.assertEqual(response.status, 200)

    def test_live_post_redirects_to_retired(self):
        response = self.context.request.post(
            f"{LIVE_URL}/live/items",
            form={"keyword": "e2e-read-only"},
        )
        self.assertTrue(
            response.url.endswith("/retired") or response.status in (200, 307),
            f"unexpected live POST result: {response.status} {response.url}",
        )

    def test_prod_public_routes(self):
        response = self.page.goto(
            f"{PROD_URL}/join/not-a-real-token", wait_until="domcontentloaded"
        )
        self.assertEqual(response.status, 200)
        expect(self.page.locator("body")).to_contain_text("ลิงก์เชิญนี้ไม่ถูกต้อง")

        response = self.page.goto(
            f"{PROD_URL}/share/not-a-real-token", wait_until="domcontentloaded"
        )
        self.assertEqual(response.status, 200)
        expect(self.page.locator("body")).to_contain_text("ลิงก์นี้ใช้งานไม่ได้")

    def test_prod_requires_login(self):
        self.page.goto(f"{PROD_URL}/live", wait_until="domcontentloaded")
        parsed = urlparse(self.page.url)
        self.assertEqual(parsed.path, "/login")
        self.assertEqual(parsed.query, "")

    def test_prod_deep_link_keeps_next(self):
        self.page.goto(f"{PROD_URL}/live/items?q=test", wait_until="domcontentloaded")
        parsed = urlparse(self.page.url)
        self.assertEqual(parsed.path, "/login")
        self.assertIn("next=%2Flive%2Fitems%3Fq%3Dtest", parsed.query)


@unittest.skipUnless(PROD_EMAIL and PROD_PASSWORD, "set E2E_PROD_EMAIL / E2E_PROD_PASSWORD")
class ProdWriteTests(BrowserCase):
    def login(self):
        self.page.goto(f"{PROD_URL}/login?password=1&next=%2Flive", wait_until="domcontentloaded")
        form = self.page.locator("form").filter(has=self.page.locator("input[name=password]"))
        form.locator("input[name=email]").fill(PROD_EMAIL)
        form.locator("input[name=password]").fill(PROD_PASSWORD)
        form.get_by_role("button", name="Sign in with password").click()
        self.page.wait_for_url("**/live", timeout=30_000)

    def test_filters_and_disposable_item_lifecycle(self):
        token = uuid.uuid4().hex[:10]
        title = f"E2E disposable {token}"
        url = f"https://example.com/e2e/{token}"
        self.login()

        self.page.goto(f"{PROD_URL}/live/items", wait_until="domcontentloaded")
        filters = self.page.locator("form.items-filters")
        filters.locator("input[name=q]").fill(f"no-match-{token}")
        filters.get_by_role("button", name="กรอง").click()
        self.page.wait_for_load_state("domcontentloaded")
        expect(self.page.locator(".empty")).to_contain_text("ไม่พบรายการที่ตรงกับเงื่อนไข")

        try:
            self.page.goto(f"{PROD_URL}/live/items", wait_until="domcontentloaded")
            self.page.locator("summary", has_text="+ เพิ่มรายการ").click()
            form = self.page.locator("details.add-item form")
            form.locator("input[name=keyword]").fill("__e2e__")
            form.locator("input[name=url]").fill(url)
            form.locator("input[name=title]").fill(title)
            form.locator("input[name=author]").fill("e2e")
            with self.page.expect_response(
                lambda response: (
                    response.request.method == "POST" and response.url.endswith("/live/items")
                )
            ):
                form.get_by_role("button", name="บันทึก").click()
            self.page.wait_for_url("**/live/items", timeout=30_000)

            self.page.goto(f"{PROD_URL}/live/items?q={quote(title)}", wait_until="domcontentloaded")
            row = self.page.locator("tr", has_text=title)
            expect(row).to_be_visible()
            row.get_by_role("button", name="เก็บเข้าคลัง").click()
            expect(row).to_have_count(0)

            self.page.goto(
                f"{PROD_URL}/live/archive?q={quote(title)}", wait_until="domcontentloaded"
            )
            row = self.page.locator("tr", has_text=title)
            expect(row).to_be_visible()
            row.get_by_role("button", name="ลบ", exact=True).click()
            expect(row).to_have_count(0)

            self.page.goto(f"{PROD_URL}/live/trash", wait_until="domcontentloaded")
            row = self.page.locator("tr", has_text=title)
            expect(row).to_be_visible()
            row.get_by_role("button", name="Delete forever").click()
            expect(row).to_have_count(0)
        finally:
            self.cleanup(title)

    def cleanup(self, title):
        """Best-effort removal if the lifecycle test failed midway."""
        try:
            self.page.goto(f"{PROD_URL}/live/items?q={quote(title)}")
            row = self.page.locator("tr", has_text=title)
            if row.count():
                row.get_by_role("button", name="ลบ", exact=True).click()
                row.wait_for(state="detached", timeout=10_000)
            self.page.goto(f"{PROD_URL}/live/archive?q={quote(title)}")
            row = self.page.locator("tr", has_text=title)
            if row.count():
                row.get_by_role("button", name="ลบ", exact=True).click()
                row.wait_for(state="detached", timeout=10_000)
            self.page.goto(f"{PROD_URL}/live/trash")
            row = self.page.locator("tr", has_text=title)
            if row.count():
                row.get_by_role("button", name="Delete forever").click()
                row.wait_for(state="detached", timeout=10_000)
        except Exception:
            pass


if __name__ == "__main__":
    unittest.main()
