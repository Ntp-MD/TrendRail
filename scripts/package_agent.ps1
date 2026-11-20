#Requires -Version 5.1
<#
.SYNOPSIS
    Builds and verifies the Windows TrendRail Agent package.

.DESCRIPTION
    Produces a one-folder PyInstaller application in packaging\dist\TrendRailAgent, stages
    the pinned Playwright Chromium beside the executable as ms-playwright, scans the
    artifact for forbidden files and secret-like content, writes SHA256 checksums to
    packaging\output\checksums.txt, and optionally builds the per-user Inno Setup
    installer with packaging\agent.iss.

    The script reads no credentials and never copies repository .env files, the owner's
    sessions\ or data\ directories, legacy\, docs\, tests\, e2e\ or supabase\ content into
    the artifact. An isolated build virtual environment lives in packaging\.venv. All
    build output is git-ignored.

.PARAMETER Installer
    Also compile packaging\agent.iss with Inno Setup ISCC when ISCC.exe can be found. The
    installer is written to packaging\output. When ISCC is missing, the application is
    still built and the installer step is skipped with a warning.

.PARAMETER Clean
    Delete packaging\build, packaging\dist and packaging\output before building. The
    build virtual environment is kept so repeated builds stay fast.

.PARAMETER Python
    Python launcher used to create the isolated build environment (default: python).

.EXAMPLE
    powershell -NoProfile -File scripts\package_agent.ps1

.EXAMPLE
    powershell -NoProfile -File scripts\package_agent.ps1 -Installer -Clean
#>
[CmdletBinding()]
param(
    [switch]$Installer,
    [switch]$Clean,
    [string]$Python = "python"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"
$LASTEXITCODE = 0

# ---------------------------------------------------------------------------
# Paths. Everything the build writes stays below packaging\ so the repository
# tree only gains ignored build output.
# ---------------------------------------------------------------------------
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$PackagingDir = Join-Path $RepoRoot "packaging"
$VenvDir = Join-Path $PackagingDir ".venv"
$BuildDir = Join-Path $PackagingDir "build"
$WorkDir = Join-Path $BuildDir "work"
$DistDir = Join-Path $PackagingDir "dist"
$OutputDir = Join-Path $PackagingDir "output"
$BrowsersStage = Join-Path $BuildDir "pw-browsers"
$AppDir = Join-Path $DistDir "TrendRailAgent"
$AppExe = Join-Path $AppDir "TrendRailAgent.exe"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$SpecFile = Join-Path $PackagingDir "TrendRailAgent.spec"
$IssFile = Join-Path $PackagingDir "agent.iss"
$EntryPoint = Join-Path $PackagingDir "agent_entry.py"
$RuntimeHook = Join-Path $PackagingDir "runtime_hook.py"
$BuildRequirements = Join-Path $RepoRoot "requirements-agent-build.txt"
$ProtocolJson = Join-Path $RepoRoot "backend\device_agent\protocol.json"
$AgentApp = Join-Path $RepoRoot "backend\device_agent\app.py"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
function Write-Step {
    param([string]$Message)
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Assert-RequiredFile {
    param([string]$Path, [string]$Description)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "$Description is missing: $Path"
    }
}

function Assert-PathUnderPackaging {
    param([string]$Path)
    $resolved = [System.IO.Path]::GetFullPath($Path)
    $packagingRoot = [System.IO.Path]::GetFullPath($PackagingDir)
    if (-not $resolved.StartsWith($packagingRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to modify a path outside packaging: $resolved"
    }
}

function Remove-BuildDirectory {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return }
    Assert-PathUnderPackaging $Path
    Remove-Item -LiteralPath $Path -Recurse -Force
}

function Invoke-Native {
    param([string]$Description, [string]$FilePath, [string[]]$Arguments)
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Description failed (exit code $LASTEXITCODE)."
    }
}

function Get-PinnedVersions {
    param([string]$RequirementsFile)
    $pinned = @{}
    foreach ($line in (Get-Content -LiteralPath $RequirementsFile)) {
        $trimmed = $line.Trim()
        if ($trimmed -match '^(?<name>[A-Za-z0-9_.-]+)==(?<version>[0-9][A-Za-z0-9_.-]*)$') {
            $pinned[$Matches['name'].ToLowerInvariant()] = $Matches['version']
        }
    }
    foreach ($name in @("pyinstaller", "playwright")) {
        if (-not $pinned.ContainsKey($name)) {
            throw "requirements-agent-build.txt must pin $name with ==."
        }
    }
    return $pinned
}

function Get-InstalledVersion {
    param([string]$Distribution)
    $versionLine = & $VenvPython -m pip show $Distribution 2>$null |
        Where-Object { $_ -like "Version:*" } |
        Select-Object -First 1
    if ($null -eq $versionLine) { return $null }
    return ($versionLine -replace '^Version:\s*', '').Trim()
}

function Find-Iscc {
    $command = Get-Command "ISCC.exe" -CommandType Application -ErrorAction SilentlyContinue
    if ($null -ne $command) { return $command.Source }

    $roots = @()
    if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
        $roots += (Join-Path $env:LOCALAPPDATA "Programs")
    }
    if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
        $roots += $env:ProgramFiles
    }
    $programFilesX86 = ${env:ProgramFiles(x86)}
    if (-not [string]::IsNullOrWhiteSpace($programFilesX86)) {
        $roots += $programFilesX86
    }
    foreach ($root in $roots) {
        foreach ($edition in @("Inno Setup 7", "Inno Setup 6")) {
            $candidate = Join-Path $root "$edition\ISCC.exe"
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
        }
    }
    return $null
}

function Find-ArtifactProblems {
    param([string]$Root)

    $problems = New-Object System.Collections.Generic.List[string]
    $forbiddenDirectoryNames = @(
        ".git", "node_modules", "sessions", "data", "tests", "docs", "legacy", "e2e", "supabase"
    )
    # .env*, private key material and certificate bundles must never ship in the artifact.
    $forbiddenFilePatterns = @(".env*", "*.pem", "*.pfx", "*.p12", "*.key")
    # JWT-looking data, PEM private keys and non-empty server-credential assignments.
    $secretPatterns = @(
        'eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{8,}',
        '-----BEGIN [A-Z ]*PRIVATE KEY-----',
        '(?i)(SUPABASE_SERVICE_ROLE_KEY|BROWSERLESS_TOKEN|GEMINI_API_KEY|INTEGRATION_KEY_SECRET|DATABASE_URL)\s*[=:]\s*["'']?[A-Za-z0-9_./+-]{8,}'
    )
    $textExtensions = @(
        ".txt", ".json", ".md", ".ini", ".toml", ".cfg", ".conf", ".yaml", ".yml", ".ps1",
        ".bat", ".cmd", ".iss", ".html", ".css", ".js", ".cjs", ".mjs", ".py", ".log", ".xml"
    )
    $rootFull = [System.IO.Path]::GetFullPath($Root).TrimEnd([System.IO.Path]::DirectorySeparatorChar)

    foreach ($directory in (Get-ChildItem -LiteralPath $rootFull -Recurse -Force -Directory)) {
        if ($forbiddenDirectoryNames -contains $directory.Name) {
            $relative = $directory.FullName.Substring($rootFull.Length).TrimStart([System.IO.Path]::DirectorySeparatorChar)
            $problems.Add("forbidden directory: $relative")
        }
    }

    foreach ($file in (Get-ChildItem -LiteralPath $rootFull -Recurse -Force -File)) {
        $relative = $file.FullName.Substring($rootFull.Length).TrimStart([System.IO.Path]::DirectorySeparatorChar)
        foreach ($pattern in $forbiddenFilePatterns) {
            if ($file.Name -like $pattern) {
                $problems.Add("forbidden file: $relative")
            }
        }
        # Content scans only apply to small text files outside the browser bundle; Chrome's
        # binaries and locale packs are data, not source, and would only slow the build.
        if ($relative -like "ms-playwright\*") { continue }
        if ($file.Length -gt 1MB) { continue }
        if (-not ($textExtensions -contains $file.Extension.ToLowerInvariant())) { continue }
        $content = Get-Content -LiteralPath $file.FullName -Raw -ErrorAction SilentlyContinue
        if ($null -eq $content) { continue }
        foreach ($pattern in $secretPatterns) {
            if ([regex]::IsMatch($content, $pattern)) {
                $problems.Add("secret-like content: $relative")
            }
        }
    }
    return $problems
}

function Write-ArtifactChecksums {
    param([string[]]$Files, [string]$Destination, [string]$ProtocolVersion)

    $checksumLines = New-Object System.Collections.Generic.List[string]
    $checksumLines.Add("# TrendRail Agent SHA256 checksums")
    $checksumLines.Add("# protocol_version: $ProtocolVersion")
    $checksumLines.Add("# generated_utc: $([DateTime]::UtcNow.ToString('o'))")
    $written = @{}

    foreach ($file in $Files) {
        Assert-RequiredFile $file "Artifact file to checksum"
        $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
        $relative = $file.Substring($RepoRoot.Length).TrimStart([System.IO.Path]::DirectorySeparatorChar)
        $checksumLines.Add("$hash  $relative")
        $written[$relative] = $hash
    }

    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Destination) | Out-Null
    Set-Content -LiteralPath $Destination -Value $checksumLines -Encoding ASCII

    # Re-read the file and recompute every hash, so a truncated or edited checksum file
    # fails the build instead of being reported as success.
    foreach ($line in (Get-Content -LiteralPath $Destination)) {
        if ($line.Trim() -eq "" -or $line.StartsWith("#")) { continue }
        $parts = $line -split '  ', 2
        if ($parts.Count -ne 2) { throw "Malformed checksum line in $Destination." }
        $recorded = $parts[0]
        $relative = $parts[1]
        if (-not $written.ContainsKey($relative)) { throw "Unknown checksum entry: $relative" }
        $absolute = Join-Path $RepoRoot $relative
        $actual = (Get-FileHash -LiteralPath $absolute -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $recorded) { throw "Checksum verification failed for $relative." }
    }
    return $written
}

# ---------------------------------------------------------------------------
# Preconditions: Windows, source files, Python, and the pinned build tools.
# ---------------------------------------------------------------------------
if ([System.Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {
    throw "The TrendRail Agent is a Windows application; run this script on Windows."
}

Write-Step "Checking build prerequisites"
foreach ($required in @(
    @($SpecFile, "PyInstaller spec packaging\TrendRailAgent.spec"),
    @($IssFile, "Inno Setup script packaging\agent.iss"),
    @($EntryPoint, "PyInstaller entry script packaging\agent_entry.py"),
    @($RuntimeHook, "PyInstaller runtime hook packaging\runtime_hook.py"),
    @($BuildRequirements, "Pinned build requirements requirements-agent-build.txt"),
    @($ProtocolJson, "Protocol specification backend\device_agent\protocol.json"),
    @($AgentApp, "Agent application module backend\device_agent\app.py")
)) {
    Assert-RequiredFile $required[0] $required[1]
}

$pythonCommand = Get-Command $Python -CommandType Application -ErrorAction SilentlyContinue
if ($null -eq $pythonCommand) {
    throw "Python launcher '$Python' was not found. Install Python 3.10-3.15 and rerun."
}
$pythonExe = $pythonCommand.Source
$pythonVersion = (& $pythonExe -c "import sys; print('.'.join(str(part) for part in sys.version_info[:2]))").Trim()
$versionParts = $pythonVersion.Split(".")
$pythonMajor = [int]$versionParts[0]
$pythonMinor = [int]$versionParts[1]
if ($pythonMajor -ne 3 -or $pythonMinor -lt 10 -or $pythonMinor -gt 15) {
    throw "Python $pythonVersion is not supported by the pinned build tools; use 3.10-3.15."
}
Write-Host "Python $pythonVersion ($pythonExe)"

$protocolSpec = Get-Content -LiteralPath $ProtocolJson -Raw | ConvertFrom-Json
$protocolVersion = [int]$protocolSpec.protocol_version
if ($protocolVersion -lt 1) {
    throw "backend\device_agent\protocol.json must contain a positive protocol_version."
}
$appVersion = "1.0.$protocolVersion.0"
Write-Host "Protocol version $protocolVersion, application version $appVersion"

$pinnedVersions = Get-PinnedVersions $BuildRequirements
Write-Host "Pinned build tools: playwright $($pinnedVersions['playwright']), pyinstaller $($pinnedVersions['pyinstaller'])"

# ---------------------------------------------------------------------------
# Optional clean, then the isolated build environment. The venv keeps build tools out
# of the machine's global Python and is git-ignored.
# ---------------------------------------------------------------------------
if ($Clean) {
    Write-Step "Removing previous build output"
    Remove-BuildDirectory $BuildDir
    Remove-BuildDirectory $DistDir
    Remove-BuildDirectory $OutputDir
}

Write-Step "Preparing the isolated build environment"
if (-not (Test-Path -LiteralPath $VenvPython -PathType Leaf)) {
    Invoke-Native "Creating packaging\.venv" $pythonExe @("-m", "venv", $VenvDir)
}
Assert-RequiredFile $VenvPython "Build virtual environment interpreter"
Invoke-Native "Installing pinned build requirements" $VenvPython @(
    "-m", "pip", "install", "--disable-pip-version-check", "--requirement", $BuildRequirements
)

foreach ($name in @("playwright", "pyinstaller")) {
    $installed = Get-InstalledVersion $name
    if ($installed -ne $pinnedVersions[$name]) {
        throw "$name $installed does not match the pinned $($pinnedVersions[$name])."
    }
}

# Importing the real application entry is the first packaging smoke test: a broken
# module or an accidental import of server storage fails here, not after a long build.
Write-Step "Verifying the agent entry point"
Push-Location $RepoRoot
try {
    Invoke-Native "Importing backend.device_agent.app" $VenvPython @(
        "-c", "from backend.device_agent.app import main; print('agent entry import OK')"
    )
} finally {
    Pop-Location
}

# ---------------------------------------------------------------------------
# Stage the matching Chromium build inside packaging\build. PLAYWRIGHT_BROWSERS_PATH is
# scoped to this process so the owner's %LOCALAPPDATA%\ms-playwright cache is never
# bundled or modified, and the build does not depend on browsers the user already has.
# ---------------------------------------------------------------------------
Write-Step "Installing the pinned Playwright Chromium"
Remove-BuildDirectory $BrowsersStage
New-Item -ItemType Directory -Force -Path $BrowsersStage | Out-Null
$previousBrowsersPath = $env:PLAYWRIGHT_BROWSERS_PATH
try {
    $env:PLAYWRIGHT_BROWSERS_PATH = $BrowsersStage
    Invoke-Native "Installing Playwright Chromium" $VenvPython @("-m", "playwright", "install", "chromium")
} finally {
    if ($null -eq $previousBrowsersPath) {
        Remove-Item Env:\PLAYWRIGHT_BROWSERS_PATH -ErrorAction SilentlyContinue
    } else {
        $env:PLAYWRIGHT_BROWSERS_PATH = $previousBrowsersPath
    }
}
$stagedChromium = @(Get-ChildItem -LiteralPath $BrowsersStage -Directory -Force | Where-Object { $_.Name -like "chromium*" })
if ($stagedChromium.Count -eq 0) {
    throw "No Chromium build was installed into packaging\build\pw-browsers."
}

# ---------------------------------------------------------------------------
# Run PyInstaller. The spec bundles the agent package, backend.device_agent.protocol.json
# and the Playwright driver; the browser bundle is copied afterwards.
# ---------------------------------------------------------------------------
Write-Step "Running PyInstaller"
New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
Invoke-Native "PyInstaller build" $VenvPython @(
    "-m", "PyInstaller", "--clean", "--noconfirm", "--log-level", "WARN",
    "--distpath", $DistDir, "--workpath", $WorkDir, $SpecFile
)
Assert-RequiredFile $AppExe "Built TrendRailAgent.exe"
Assert-RequiredFile (Join-Path $AppDir "_internal\backend\device_agent\protocol.json") "Bundled protocol specification"

Write-Step "Bundling the Playwright Chromium beside the executable"
$browserDestination = Join-Path $AppDir "ms-playwright"
if (Test-Path -LiteralPath $browserDestination) {
    Remove-Item -LiteralPath $browserDestination -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $browserDestination | Out-Null
foreach ($entry in (Get-ChildItem -LiteralPath $BrowsersStage -Force | Where-Object { $_.Name -ne ".links" })) {
    Copy-Item -LiteralPath $entry.FullName -Destination $browserDestination -Recurse -Force
}

# ---------------------------------------------------------------------------
# Fail closed on artifact hygiene before checksums are written.
# ---------------------------------------------------------------------------
Write-Step "Scanning the artifact for forbidden files and secret-like content"
$artifactProblems = @(Find-ArtifactProblems $AppDir)
if ($artifactProblems.Count -gt 0) {
    foreach ($problem in $artifactProblems) { Write-Host "  $problem" -ForegroundColor Red }
    throw "Artifact hygiene check failed: $($artifactProblems.Count) problem(s) found."
}
Write-Host "Artifact hygiene check passed"

# ---------------------------------------------------------------------------
# Optional per-user installer.
# ---------------------------------------------------------------------------
$installerPath = $null
if ($Installer) {
    Write-Step "Building the per-user installer"
    $iscc = Find-Iscc
    if ($null -eq $iscc) {
        Write-Warning "ISCC.exe was not found. Install Inno Setup 7 (or 6.7) and rerun with -Installer."
    } else {
        Write-Host "Using $iscc"
        Invoke-Native "Inno Setup compilation" $iscc @(
            "--define=AppVersion=$appVersion", "--output-dir=$OutputDir", $IssFile
        )
        $installerPath = Join-Path $OutputDir "TrendRailAgent-Setup-$appVersion.exe"
        Assert-RequiredFile $installerPath "Generated installer"
    }
} else {
    Write-Host "Skipping the installer (pass -Installer to build packaging\agent.iss with Inno Setup)."
}

# ---------------------------------------------------------------------------
# Checksums and a short report. The checksum file is re-read and verified above.
# ---------------------------------------------------------------------------
Write-Step "Writing SHA256 checksums"
$checksumTargets = @($AppExe)
if ($null -ne $installerPath) { $checksumTargets += $installerPath }
$checksums = Write-ArtifactChecksums $checksumTargets (Join-Path $OutputDir "checksums.txt") $protocolVersion

Write-Host ""
Write-Host "TrendRail Agent build complete" -ForegroundColor Green
Write-Host "  version    : $appVersion (protocol $protocolVersion)"
Write-Host "  application: $AppDir"
Write-Host "  executable : $AppExe"
$exeRelative = $AppExe.Substring($RepoRoot.Length).TrimStart([System.IO.Path]::DirectorySeparatorChar)
Write-Host "  sha256     : $($checksums[$exeRelative])"
if ($null -ne $installerPath) {
    $installerRelative = $installerPath.Substring($RepoRoot.Length).TrimStart([System.IO.Path]::DirectorySeparatorChar)
    Write-Host "  installer  : $installerPath"
    Write-Host "  sha256     : $($checksums[$installerRelative])"
}
Write-Host "  checksums  : $(Join-Path $OutputDir 'checksums.txt')"
Write-Host ""
Write-Host "Next: verify the executable on a clean Windows user profile; see packaging\README.md."
