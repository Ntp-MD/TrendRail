# TrendRail Agent Windows packaging

This directory holds the reproducible Windows packaging inputs for the customer device
agent: the PyInstaller entry point, runtime hook, spec, Inno Setup installer script, and
this guide. The build script is `scripts/package_agent.ps1`; its pinned build tools are in
`requirements-agent-build.txt`.

Nothing here builds on its own on a machine without the toolchain, and no artifact is
committed. Build output is written below this directory and ignored by git:
`packaging/build/`, `packaging/dist/`, `packaging/output/`, and `packaging/.venv/`.

## What the build produces

The PyInstaller build is a one-folder Windows application named `TrendRailAgent` with no
console window. The artifact layout after a successful run is:

- `packaging/dist/TrendRailAgent/TrendRailAgent.exe` — the windowed application, version
  metadata `1.0.<protocol_version>.0`, protocol version read from
  `backend/device_agent/protocol.json`.
- `packaging/dist/TrendRailAgent/_internal/` — the Python runtime, the
  `backend.device_agent` package, the bundled `protocol.json`, and the Playwright driver
  (including its Node.js executable).
- `packaging/dist/TrendRailAgent/ms-playwright/` — the pinned Chromium build used by the
  agent. The PyInstaller runtime hook points `PLAYWRIGHT_BROWSERS_PATH` at this directory
  when the customer has not set it, so the application never uses the user's normal Chrome
  or Edge profile and never downloads a browser at run time.
- `packaging/output/checksums.txt` — SHA256 checksums of the executable and, when built,
  the installer.
- `packaging/output/TrendRailAgent-Setup-<version>.exe` — the per-user installer when the
  build runs with `-Installer`.

Build output is deliberately ignored by git. Never commit a generated artifact, a build
virtual environment, or a staged browser bundle.

## What is bundled and what is kept out

The artifact contains only the agent application code, the shared protocol specification,
the Playwright Python package and driver, and the matching Chromium build. It is built so
that it can run without Python, Node, a terminal, or a browser extension on the customer's
computer.

The no-secret rule is enforced by the build script after PyInstaller runs. The artifact
must not contain repository `.env`/`.env.local` files, Supabase service-role keys,
Browserless tokens, Gemini keys, JWT-looking data, private keys, `sessions/` or `data/`
runtime directories, `legacy/`, `docs/`, `tests/`, `e2e/`, `supabase/` migrations,
`node_modules`, or `.git`. The script never copies repository environment files; the
application reads its own configuration from environment variables and command-line flags,
and `backend/device_agent/config.py` refuses to start when trusted-server credentials are
inherited. A forbidden file name, directory, or secret-like content makes the build fail
before checksums are written.

The build does not touch the owner's `%LOCALAPPDATA%\ms-playwright` cache: Chromium is
installed into `packaging/build/pw-browsers` for the duration of the build, then copied
beside the executable.

## Prerequisites

Run the build on 64-bit Windows 10 or Windows 11. The repository targets Python 3.12 via
`.python-version`; the pinned tools support Python 3.10 through 3.15. Python must be able to
download packages from PyPI, and the Playwright install step needs network access to the
Playwright browser CDN.

Inno Setup is only required for the installer step. Inno Setup 7.1.1 is the current
recommended compiler (Inno Setup 6.7.4 also works and is compatible with this script). The
repository never installs Inno Setup itself; install it from
`https://jrsoftware.org/isdl.php` if you need the installer.

Pinned build versions, checked against vendor sources on 2026-11-20:

- PyInstaller 6.22.3 — current stable release on PyPI at `https://pypi.org/pypi/pyinstaller/json`.
- Playwright 1.64.1 — matches the runtime pin in `requirements.txt` so the bundled Chromium
  matches the browser API the collectors use. PyPI currently offers 1.65.2; update both
  files together when the runtime Playwright version changes. Packaging guidance was read
  at `https://playwright.dev/python/docs/library#pyinstaller` and browser cache behavior at
  `https://playwright.dev/python/docs/browsers`.
- Inno Setup 7.1.1 — current recommended release on the Inno Setup downloads page.

## Build command

From the repository root:

```
powershell -NoProfile -File scripts\package_agent.ps1
```

Use `-Installer` to also compile the per-user installer, and `-Clean` to remove previous
build output first:

```
powershell -NoProfile -File scripts\package_agent.ps1 -Installer -Clean
```

The script fails closed: it checks that it is running on Windows, that Python is in the
supported range, that the pinned versions installed in `packaging/.venv` match
`requirements-agent-build.txt`, that the real agent entry point imports, and that
`packaging/dist/TrendRailAgent/TrendRailAgent.exe` and the bundled `protocol.json` exist.
A failed step stops the build; the final output prints the application path, the installer
path when built, both SHA256 hashes, and the checksum file location.

The optional `-Python` parameter selects the launcher used to create the isolated venv
(default `python`).

## Per-user installer

`packaging/agent.iss` installs without administrator rights. The default directory is
`%LOCALAPPDATA%\Programs\TrendRailAgent`, the Start Menu group is created for the current
user, and the uninstall entry is registered per user. The wizard offers an optional desktop
shortcut and an optional task named "Start TrendRail Agent at Windows sign-in"; both are
unchecked by default. The final page offers to launch the agent after installation.

Pairing state and private browser profiles live outside the install directory, in
`%LOCALAPPDATA%\TrendRailAgent` on the same Windows account. Upgrading or uninstalling the
application never moves them to another account.

## Signing and distribution

The installer produced by this repository is unsigned until a release pipeline signs it. An
unsigned build is a test artifact only; do not describe it as a customer release.

For a customer release, sign `TrendRailAgent.exe` and then the installer with an
Authenticode code-signing certificate over SHA256, with an RFC 3161 timestamp, before
publishing. Signing the executable before building the installer means the embedded
binaries are already signed when the installer itself is signed. SmartScreen reputation is
earned over time; expect warnings for new publishers even with a valid signature.

Distribute the installer over HTTPS together with a published SHA256 value or signed
checksum file, and keep the signing key out of the repository and out of every build
artifact. Do not request or store customer credentials during distribution, and do not
install the agent with administrator rights or as a Windows service.

## Verifying checksums

After a build, compare the published hash with the file that was actually delivered. For
example, in PowerShell:

```
Get-FileHash -Algorithm SHA256 packaging\output\TrendRailAgent-Setup-1.0.1.0.exe
Get-FileHash -Algorithm SHA256 packaging\dist\TrendRailAgent\TrendRailAgent.exe
```

Both hashes must match the entries in `packaging/output/checksums.txt` exactly. For a
signed release also check the signature publisher and timestamp with
`Get-AuthenticodeSignature`. Treat a mismatch, an unsigned file, or an unexpected publisher
as a failed download and do not install it.

## Update restrictions

The first release has no automatic updater. Installed files must not be edited in place and
the install directory must not be updated by copying files over it; upgrades are performed
by running a newer installer that keeps the same `AppId`, so the uninstall entry and the
per-user data directory are preserved.

The server enforces the minimum compatible agent protocol version. A customer may be
required to install a newer build before claiming work, and an old build can be refused
after a protocol version increase. Do not downgrade the server minimum or redistribute a
build whose protocol version is below the server minimum, and do not reassign a customer's
queued work to another execution path during an upgrade.

## Local profile retention, uninstall, and rollback

The agent stores state under `%LOCALAPPDATA%\TrendRailAgent` for the signed-in user:
pairing metadata and a DPAPI-protected credential, one dedicated browser profile per
pairing and source, and bounded local logs. Those profiles belong to the customer; the
agent must never attach to, copy, or modify the user's normal Chrome or Edge profile.

On uninstall, the application files are removed first. A prompt then asks whether to remove
the local data directory. Keeping it is the default: a reinstall can reuse the pairing and
source sign-ins. Choosing to remove it deletes the pairing state and the dedicated browser
profiles for that Windows account, and a future install must pair again. Silent uninstalls
always keep the data directory so unattended maintenance never destroys the customer's
setup.

Rollback follows the same rule. Uninstall the newer build while keeping local data, then
install an older build that is still compatible with the server's minimum protocol version.
Completed collected items and completion receipts exist only on the server and are never
deleted by an uninstall. If the server has already raised its minimum protocol version, keep
the newer build installed instead of downgrading.

## Verification status

Verified on the owner's Windows machine with a manual copy of `packaging/dist/TrendRailAgent`
into `%LOCALAPPDATA%\Programs\TrendRailAgent` (the unsigned installer is blocked by Windows
SmartScreen): launch and local status, pairing against the production platform, heartbeat,
claim and completion, cancellation acknowledgement, crash recovery on the next claim,
pause/resume from the web settings, and a packaged TikTok Ads attempt that ended terminal with
a stored receipt (zero items). The frozen windowed build required the supervisor re-exec with
`--collect-worker`; that path is now exercised by the live attempt.

The following acceptance checks remain outstanding and must be completed before calling the
packaging done:

- a clean Windows user profile install from a signed installer, after comparing the published
  checksum, including the per-user location, shortcuts, sign-in startup, and the uninstall
  entry;
- signed-artifact, publisher and timestamp verification, plus SmartScreen behavior on a
  machine that has never seen the publisher;
- hidden headless collection with non-zero real-provider results for TikTok, Facebook Ads and
  TikTok Ads, including headed-to-headless session reuse;
- restart of the agent and of Windows, stopping the current job, upgrade with the same `AppId`,
  rollback to a compatible build, and uninstall in both variants (keep or remove the local
  data);
- revoking the device from settings and confirming the installed agent stops claiming, plus
  re-pairing after revocation or after the thirty-day device credential expires.

A successful local build, a passing packaging test, or an unsigned installer does not prove
any of the signed-release checks above. Record the actual outcomes, including provider and
login limitations observed during a pilot, rather than treating the build as a release.
