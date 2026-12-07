"""Dry-run collector CLI: fetch, gate, report. Never writes to Postgres."""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections.abc import Callable
from datetime import datetime, timezone
from pathlib import Path

from .adapters import gdelt, gnews, thai_trends
from .contract import QUALITY_RULES_VERSION, CancelledRun, GateOutcome, utc_now
from .quality import gate
from .registry import get_connector

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_REPORT_DIR = ROOT / "data" / "reports"

# Registered adapters. A source gets an adapter only after its access/rights/quality
# review. GDELT is the approved new source; GNews is the existing source moved onto the
# same pipeline with its current behavior and rights unchanged.
ADAPTERS: dict[str, object] = {
    "gdelt_doc": gdelt,
    "gnews_search": gnews,
    "google_trends_th": thai_trends,
    "wikipedia_top_th": thai_trends,
}


def _url_hash(url: str) -> str:
    return hashlib.sha256(url.encode()).hexdigest()


def write_report(path: Path, outcome) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines: list[dict] = []
    for record in outcome.accepted:
        lines.append(
            {
                "status": "accepted",
                "url_sha256": _url_hash(record.url),
                "source_item_id": record.source_item_id,
                "language": record.language,
                "flags": record.quality_flags,
            }
        )
    for rejection in outcome.rejected:
        lines.append(
            {
                "status": "rejected",
                "reason": rejection.reason,
                "url_sha256": _url_hash(rejection.raw.url),
                "source_item_id": rejection.raw.source_item_id,
            }
        )
    for quarantine in outcome.quarantined:
        lines.append(
            {
                "status": "quarantined",
                "reason": quarantine.reason,
                "url_sha256": _url_hash(quarantine.raw.url),
                "source_item_id": quarantine.raw.source_item_id,
            }
        )
    # Append: same-day runs must not overwrite earlier evidence.
    with path.open("a", encoding="utf-8") as handle:
        handle.write("\n".join(json.dumps(line, ensure_ascii=False) for line in lines) + "\n")
    print(f"report: {path} ({len(lines)} records)")


def run(
    connector_id: str,
    keyword: str,
    limit: int,
    report_dir: Path,
    show_sample: int,
    *,
    write: bool = False,
    item_keyword: str | None = None,
    cancel_check: Callable[[], bool] | None = None,
    progress: Callable[[int], None] | None = None,
) -> dict:
    _utf8_stdio()
    connector = get_connector(connector_id)
    if not connector.enabled:
        raise RuntimeError(f"connector disabled: {connector_id}")
    adapter = ADAPTERS.get(connector.connector_id)
    if adapter is None:
        raise RuntimeError(f"no adapter for connector: {connector_id}")
    if not connector.dry_run:
        raise RuntimeError(f"connector is not in dry-run mode: {connector_id}")

    save_accepted = None
    if write:
        from .store import save_accepted as save
        from .store import writes_enabled

        if not writes_enabled():
            raise RuntimeError("collector writes disabled (set COLLECTOR_WRITE_ENABLED=1)")
        save_accepted = save

    projection_keyword = item_keyword or keyword
    summary = {
        "connector_id": connector.connector_id,
        "source": connector.source,
        "keyword": keyword,
        "item_keyword": projection_keyword,
        "dry_run": not write,
        "quality_rules_version": QUALITY_RULES_VERSION,
        "at": utc_now().isoformat(),
        "counters": GateOutcome([], [], [], 0).counters(0),
        "cancelled": False,
    }

    def mark(step: int) -> None:
        if progress is not None:
            progress(step)

    mark(0)
    if cancel_check is not None and cancel_check():
        summary["cancelled"] = True
        print(json.dumps(summary, ensure_ascii=False))
        return summary

    fetched = adapter.fetch(keyword, limit, connector)
    mark(1)
    outcome = gate(fetched, connector)
    counters = outcome.counters(len(fetched))
    mark(2)
    if cancel_check is not None and cancel_check():
        summary["cancelled"] = True
    elif save_accepted is not None:
        mark(3)
        try:
            counters = save_accepted(
                connector,
                projection_keyword,
                outcome.accepted,
                counters,
                cancel_check=cancel_check,
            )
        except CancelledRun as exc:
            counters = exc.counters or counters
            summary["cancelled"] = True
    if not summary["cancelled"]:
        mark(4)
    summary["counters"] = counters

    day = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    write_report(report_dir / f"collector-{connector_id}-{day}.jsonl", outcome)
    print(json.dumps(summary, ensure_ascii=False))

    for record in outcome.accepted[:show_sample]:
        print(
            f"sample: {record.source_item_id} | {record.language} | {record.title} | {record.canonical_url}"
        )
    return summary


def _utf8_stdio() -> None:
    """Windows consoles and redirected logs default to a legacy code page.

    GDELT returns titles and keywords in any script; printing a Thai keyword or a
    Serbian title must not abort a run after its writes have already happened.
    """
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Run one collector; dry-run by default, --write persists accepted records."
    )
    parser.add_argument("--connector", required=True)
    parser.add_argument("--keyword", required=True)
    parser.add_argument("--item-keyword", help="items.keyword projection (defaults to --keyword)")
    parser.add_argument("--limit", type=int, default=50)
    parser.add_argument("--report-dir", type=Path, default=DEFAULT_REPORT_DIR)
    parser.add_argument("--show-sample", type=int, default=0)
    parser.add_argument("--write", action="store_true", help="persist accepted records")
    args = parser.parse_args(argv)
    try:
        run(
            args.connector,
            args.keyword,
            args.limit,
            args.report_dir,
            args.show_sample,
            write=args.write,
            item_keyword=args.item_keyword,
        )
    except (RuntimeError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
