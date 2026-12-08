"""Offline tests for the PUC runtime audit's pure helpers."""

import pathlib
import re
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from scripts.puc_runtime_audit import (  # noqa: E402
    _JS_HARVEST,
    _JS_PAGE,
    _JS_PANEL,
    classify_findings,
    format_report,
    is_safe_trigger,
    parse_viewports,
)


class ViewportTests(unittest.TestCase):
    def test_parses_default_and_case_insensitive_pairs(self):
        self.assertEqual(parse_viewports("1440x900,390x844"), [(1440, 900), (390, 844)])
        self.assertEqual(parse_viewports(" 1024 X 768 , 320x480 "), [(1024, 768), (320, 480)])

    def test_rejects_bad_pairs(self):
        for raw in ("", "1440", "1440x", "x900", "1440*900", "1440x0", "0x", "1440x900,"):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                parse_viewports(raw)


class TriggerSafetyTests(unittest.TestCase):
    def test_allows_benign_disclosure_labels(self):
        for label in ("Open filters", "Notifications", "Account", "Show archived items"):
            with self.subTest(label=label):
                self.assertTrue(is_safe_trigger(label))
        self.assertTrue(is_safe_trigger("\u0e15\u0e31\u0e49\u0e07\u0e04\u0e48\u0e32"))

    def test_rejects_empty_labels(self):
        for label in ("", "   ", None):
            with self.subTest(label=label):
                self.assertFalse(is_safe_trigger(label))

    def test_rejects_destructive_english_labels(self):
        for label in ("Delete rail", "Remove item", "Reset filters", "Log out", "Sign out"):
            with self.subTest(label=label):
                self.assertFalse(is_safe_trigger(label))

    def test_rejects_destructive_thai_labels(self):
        # Delete, log out, and reset, written with escapes to survive source encodings.
        for label in (
            "\u0e25\u0e1a\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23",
            "\u0e2d\u0e2d\u0e01\u0e08\u0e32\u0e01\u0e23\u0e30\u0e1a\u0e1a",
            "\u0e23\u0e35\u0e40\u0e0b\u0e47\u0e15\u0e23\u0e2b\u0e31\u0e2a\u0e1c\u0e48\u0e32\u0e19",
        ):
            with self.subTest(label=label):
                self.assertFalse(is_safe_trigger(label))


class ClassifyTests(unittest.TestCase):
    def test_groups_by_severity_and_preserves_order(self):
        error = {"check": "overflow", "message": "too wide", "severity": "error"}
        warning = {"check": "panel-open", "message": "click timed out", "severity": "warning"}
        defaulted = {"check": "console", "message": "boom"}
        other = {"check": "pageerror", "message": "crash", "severity": "error"}
        grouped = classify_findings([warning, error, defaulted, other])
        self.assertEqual(grouped["errors"], [error, defaulted, other])
        self.assertEqual(grouped["warnings"], [warning])

    def test_empty(self):
        self.assertEqual(classify_findings([]), {"errors": [], "warnings": []})


class JavaScriptContractTests(unittest.TestCase):
    def test_all_api_properties_used_by_js_snippets_are_exposed(self):
        match = re.search(r"window\.__pucAudit\s*=\s*\{([^}]*)\}", _JS_PAGE)
        self.assertIsNotNone(match)
        exposed = {part.split(":", 1)[0].strip() for part in match.group(1).split(",")}
        used = set(re.findall(r"\bapi\.([A-Za-z_$][\w$]*)", _JS_HARVEST + _JS_PANEL))
        self.assertTrue(used, "the panel snippets should reference the shared API")
        missing = used - exposed
        self.assertEqual(missing, set(), f"undefined API properties: {sorted(missing)}")


class ReportTests(unittest.TestCase):
    def test_formats_runs_findings_and_summary(self):
        report = {
            "url": "http://127.0.0.1:3000/live",
            "runs": [
                {
                    "viewport": "390x844",
                    "theme": "light",
                    "triggers_opened": 2,
                    "nested_depth2": 1,
                    "findings": [
                        {
                            "check": "touch-target",
                            "message": "Menu: 36x36px; minimum is 44x44px.",
                            "severity": "error",
                        },
                        {
                            "check": "panel-open",
                            "message": "Account: click timed out",
                            "severity": "warning",
                        },
                    ],
                }
            ],
            "summary": {"errors": 1, "warnings": 1},
        }
        rendered = format_report(report)
        self.assertTrue(rendered.startswith("PUC runtime audit - http://127.0.0.1:3000/live"))
        self.assertIn("[light] 390x844: ISSUES; triggers=2 nested-depth2=1", rendered)
        self.assertIn("- [touch-target] Menu: 36x36px", rendered)
        self.assertIn("- [panel-open] Account: click timed out", rendered)
        self.assertIn("Summary: 1 error(s), 1 warning(s) across 1 run(s)", rendered)

    def test_formats_a_clean_run_as_pass(self):
        report = {
            "url": "https://example.test/",
            "runs": [
                {
                    "viewport": "1440x900",
                    "theme": "dark",
                    "triggers_opened": 0,
                    "nested_depth2": 0,
                    "findings": [],
                }
            ],
            "summary": {"errors": 0, "warnings": 0},
        }
        rendered = format_report(report)
        self.assertIn("[dark] 1440x900: PASS; triggers=0 nested-depth2=0", rendered)
        self.assertIn("Summary: 0 error(s), 0 warning(s) across 1 run(s)", rendered)


if __name__ == "__main__":
    unittest.main()
