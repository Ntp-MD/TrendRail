#!/usr/bin/env python3
"""Run the bounded research pilot.

Default mode is a fully offline fixture experiment: it writes the report Markdown and JSON
under ``data/reports/research/`` and prints the coverage verdict. The ``--live --inputs`` mode is an
explicit Google News discovery-only probe for owner-confirmed inputs; it never crawls pages
and never calls a paid provider.

Usage:
    python scripts/run_research_pilot.py --case fixtures
    python scripts/run_research_pilot.py --live --inputs owner-inputs.json [--out path]
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from collectors.adapters import gnews  # noqa: E402
from research.cases import (  # noqa: E402
    FIXTURE_CASE_ID,
    fixture_case,
    fixture_discovery_fetch,
    fixture_page_fetch,
    load_inputs,
)
from research.discovery import run_discovery  # noqa: E402
from research.pilot import render_markdown, run_pilot  # noqa: E402
from research.planner import PlanningError, plan_queries  # noqa: E402

REPORT_DIR = ROOT / "data" / "reports" / "research"
FIXTURE_OUTPUT = REPORT_DIR / "coverage-pilot-fixtures.md"
LIVE_OUTPUT = REPORT_DIR / "live-discovery-probe.json"
LIVE_LIMIT_MAX = 10
LIVE_REQUIREMENTS = (
    "Owner-confirmed inputs are required: restaurant, confirmed competitors if any with "
    "stable names, aliases and URLs, market, focus topic and question.",
    "Permitted-source review is required before any publisher page is fetched or quoted.",
    "This probe performs Google News RSS discovery only. It does not crawl arbitrary pages "
    "and does not call paid providers.",
)


def _fixture_paths(out: str | None) -> tuple[Path, Path]:
    if not out:
        markdown = FIXTURE_OUTPUT
    else:
        candidate = Path(out)
        if candidate.suffix.lower() == ".md":
            markdown = candidate
        elif candidate.suffix.lower() == ".json":
            markdown = candidate.with_suffix(".md")
        else:
            markdown = candidate / FIXTURE_OUTPUT.name
    return markdown, markdown.with_suffix(".json")


def run_fixture(out: str | None) -> int:
    """Run the offline fixture case and write the Markdown and JSON reports."""
    case = fixture_case()
    report = run_pilot(case, fixture_discovery_fetch(), fixture_page_fetch)
    markdown_path, json_path = _fixture_paths(out)
    markdown_path.parent.mkdir(parents=True, exist_ok=True)
    markdown_path.write_text(render_markdown(report), encoding="utf-8")
    json_path.write_text(
        json.dumps(report.as_dict(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    print(f"case={report.case_id} overall={report.overall} market_signal={report.market_signal}")
    for competitor, status in report.coverage.items():
        print(f"  {competitor}: {status}")
    for statement in report.missing_coverage:
        print(f"  missing: {statement}")
    print(f"report={markdown_path}")
    print(f"json={json_path}")
    return 0


def _live_path(out: str | None) -> Path:
    if not out:
        return LIVE_OUTPUT
    candidate = Path(out)
    if candidate.suffix.lower() == ".json":
        return candidate
    return candidate / LIVE_OUTPUT.name


def run_live(inputs_path: str, out: str | None, limit: int) -> int:
    """Probe Google News discovery only, with a small limit and the adapter's timeout."""
    context, question = load_inputs(inputs_path)
    try:
        queries = plan_queries(context, question)
    except PlanningError as exc:
        print(json.dumps(exc.as_dict(), indent=2, ensure_ascii=False), file=sys.stderr)
        return 2

    bounded = max(1, min(limit, LIVE_LIMIT_MAX))
    probe_queries = tuple(replace(query, max_results=bounded) for query in queries)
    discovery = run_discovery(probe_queries)
    payload = {
        "mode": "live-discovery-only",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "inputs": str(inputs_path),
        "queries": [query.as_dict() for query in probe_queries],
        "limits": {
            "results_per_query": bounded,
            "results_page": 1,
            "timeout_seconds": gnews.TIMEOUT_SECONDS,
            "max_response_bytes": gnews.MAX_BYTES,
            "page_crawl": "none",
            "paid_provider_calls": 0,
        },
        "discovery": discovery.as_dict(),
        "requirements": list(LIVE_REQUIREMENTS),
        "next_step": (
            "Review these discovery rows, then run a permitted page-extraction pass with "
            "owner-confirmed inputs before claiming any evidence."
        ),
    }
    path = _live_path(out)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(
        f"mode=live-discovery-only limit={bounded} page=1 "
        f"timeout={gnews.TIMEOUT_SECONDS}s provider=google-news-rss"
    )
    for row in payload["discovery"]["rows"]:
        if row["ok"]:
            print(f"  ok   {row['query']} -> {len(row['results'])} result(s)")
        else:
            print(f"  fail {row['query']} -> {row['provider_error']}")
    print("Owner-confirmed inputs and permitted-source review are required before use.")
    print(f"probe={path}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--case",
        default=FIXTURE_CASE_ID,
        choices=[FIXTURE_CASE_ID],
        help="fixture case to run offline (default: fixtures)",
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="explicitly probe live Google News discovery; requires --inputs",
    )
    parser.add_argument(
        "--inputs",
        help="owner-confirmed inputs JSON (only with the explicit --live probe)",
    )
    parser.add_argument(
        "--out",
        help="output path: a Markdown file or directory for fixtures, a JSON file or "
        "directory for --live",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=5,
        help=f"results per query for --live, capped at {LIVE_LIMIT_MAX} (default: 5)",
    )
    args = parser.parse_args(argv)

    if args.live:
        if not args.inputs:
            parser.error("--live requires --inputs with owner-confirmed inputs JSON")
        return run_live(args.inputs, args.out, args.limit)
    if args.inputs:
        parser.error("--inputs is only valid with the explicit --live probe")
    return run_fixture(args.out)


if __name__ == "__main__":
    raise SystemExit(main())
