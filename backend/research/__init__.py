"""Research pilot for TrendRail market intelligence.

Deterministic four-query planning, bounded Google News discovery, a stdlib HTML extractor,
entity/geography attribution and a coverage report. Pure functions with injected
transports: no database, no Supabase and no writes live in this package.
"""

from __future__ import annotations

from . import attribution, cases, discovery, extraction, pilot, planner

__all__ = ["attribution", "cases", "discovery", "extraction", "pilot", "planner"]
