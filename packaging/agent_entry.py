"""PyInstaller entry point for the TrendRail Agent Windows build.

The application itself lives in ``backend.device_agent.app``. This launcher stays tiny on
purpose: it gives the packaged executable one stable entry script, keeps the real
application importable from a normal checkout, and never imports server storage,
Supabase, Browserless, or any other trusted-server module.
"""

from backend.device_agent.app import main

raise SystemExit(main())
