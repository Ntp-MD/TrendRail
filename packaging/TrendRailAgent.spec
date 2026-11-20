# -*- mode: python ; coding: utf-8 -*-
"""PyInstaller spec for the Windows TrendRail Agent (one-folder application).

Build it with scripts/package_agent.ps1, which creates the isolated build environment,
installs the pinned Playwright Chromium, runs PyInstaller with this spec, copies the
browser bundle beside the executable as ``ms-playwright``, and verifies the artifact.

No-secret rule
--------------
This build must never include ``.env``/``.env.local`` files, server credentials
(Supabase service-role keys, Browserless tokens, Gemini keys, JWT-looking data),
the owner's ``sessions/`` or ``data/`` runtime directories, ``legacy/``, ``docs/``,
``tests/``, ``e2e/``, ``supabase/`` migrations, ``node_modules``, or ``.git``. The
application reads its own configuration from the environment and command-line flags;
credential inheritance from the trusted server is refused by the runtime configuration.

Build output is ignored
-----------------------
``packaging/build``, ``packaging/dist``, ``packaging/output`` and ``packaging/.venv``
are git-ignored. Only sources, the spec, and the build scripts are committed. Never
commit a generated artifact or copy one into the repository tree.

The Chromium bundle is not a PyInstaller data file here: scripts/package_agent.ps1
stages it with ``playwright install chromium`` and copies the staged ``ms-playwright``
directory next to the COLLECT output, where packaging/runtime_hook.py points Playwright.
"""

import json
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_all

# PyInstaller provides SPECPATH; the spec sits in packaging/, so the repository root is
# its parent. Resolving through SPECPATH keeps the build independent of the current
# working directory.
SPEC_DIR = Path(SPECPATH).resolve()
ROOT = SPEC_DIR.parent

PROTOCOL_JSON = ROOT / "backend" / "device_agent" / "protocol.json"
PROTOCOL_VERSION = int(json.loads(PROTOCOL_JSON.read_text(encoding="utf-8"))["protocol_version"])

# Directories that must never appear in the artifact. They are also excluded as Python
# modules below so an accidental import fails instead of shipping owner/server code.
FORBIDDEN_DIRS = ("tests", "docs", "legacy", "supabase", "e2e", "data", "sessions")
EXCLUDED_MODULES = list(FORBIDDEN_DIRS)

# Playwright is the only external runtime package the customer application needs. Its
# driver (Node.js executable plus JavaScript) is collected as package data; the Chromium
# browser itself is staged and copied by the build script, not collected from a global
# browser cache.
PLAYWRIGHT_DATAS, PLAYWRIGHT_BINARIES, PLAYWRIGHT_HIDDENIMPORTS = collect_all("playwright")


def _allowed(entry) -> bool:
    """Keep collected files that do not live under a forbidden repository directory."""
    source = entry[0].replace("\\", "/")
    return not any(part in FORBIDDEN_DIRS for part in source.split("/"))


datas = [(str(PROTOCOL_JSON), "backend/device_agent")]
datas += [entry for entry in PLAYWRIGHT_DATAS if _allowed(entry)]

binaries = [entry for entry in PLAYWRIGHT_BINARIES if _allowed(entry)]

# Hidden imports stay limited to Playwright modules; no owner/server modules are forced
# in. backend.device_agent.app and the protocol package are found through pathex below.
hiddenimports = sorted(set(PLAYWRIGHT_HIDDENIMPORTS) | {"playwright", "playwright.sync_api"})

# Optional application icon. None is committed yet, so the build simply uses the default
# PyInstaller icon; drop a TrendRailAgent.ico next to this spec to use one.
ICON_FILE = SPEC_DIR / "TrendRailAgent.ico"
ICON = str(ICON_FILE) if ICON_FILE.is_file() else None

# Windows version metadata: the protocol version is the compatibility signal the server
# enforces, so expose it in the executable version string as 1.0.<protocol>.0.
if sys.platform == "win32":
    from PyInstaller.utils.win32.versioninfo import (
        FixedFileInfo,
        StringFileInfo,
        StringStruct,
        StringTable,
        VarFileInfo,
        VarStruct,
        VSVersionInfo,
    )

    VERSION_TUPLE = (1, 0, PROTOCOL_VERSION, 0)
    VERSION_STRING = ".".join(str(part) for part in VERSION_TUPLE)
    VERSION_INFO = VSVersionInfo(
        ffi=FixedFileInfo(filevers=VERSION_TUPLE, prodvers=VERSION_TUPLE),
        kids=[
            StringFileInfo(
                [
                    StringTable(
                        "040904B0",
                        [
                            StringStruct("CompanyName", "TrendRail"),
                            StringStruct("FileDescription", "TrendRail Agent"),
                            StringStruct("FileVersion", VERSION_STRING),
                            StringStruct("InternalName", "TrendRailAgent"),
                            StringStruct("OriginalFilename", "TrendRailAgent.exe"),
                            StringStruct("ProductName", "TrendRail Agent"),
                            StringStruct("ProductVersion", VERSION_STRING),
                        ],
                    )
                ]
            ),
            VarFileInfo([VarStruct("Translation", [1033, 1200])]),
        ],
    )
else:  # pragma: no cover - the Windows build is the supported target
    VERSION_INFO = None

analysis = Analysis(
    [str(SPEC_DIR / "agent_entry.py")],
    pathex=[str(ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[str(SPEC_DIR / "runtime_hook.py")],
    excludes=EXCLUDED_MODULES,
    noarchive=False,
    optimize=0,
)

pyz = PYZ(analysis.pure)

exe = EXE(
    pyz,
    analysis.scripts,
    [],
    exclude_binaries=True,
    name="TrendRailAgent",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
    version=VERSION_INFO,
    icon=ICON,
)

coll = COLLECT(
    exe,
    analysis.binaries,
    analysis.datas,
    strip=False,
    upx=False,
    upx_exclude=[],
    name="TrendRailAgent",
)
