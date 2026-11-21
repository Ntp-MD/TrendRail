; Inno Setup script for the per-user TrendRail Agent installer.
;
; Build it with scripts\package_agent.ps1 -Installer, which passes an AppVersion such as
; 1.0.1.0 (1.0.<protocol_version>.0) and points ISCC at packaging\output. Inno Setup 7.1.1
; is the current recommended compiler (Inno Setup 6.7.4 also works); see
; https://jrsoftware.org/isdl.php for downloads. The compiler is never installed by this
; repository and nothing here is signed: signing is an explicit release step described in
; packaging\README.md.
;
; Design constraints:
;   - Per-user install, no administrator rights, no machine-wide services.
;   - The application directory is {localappdata}\Programs\TrendRailAgent.
;   - Pairing state and browser profiles stay in {localappdata}\TrendRailAgent.
;   - Start at Windows sign-in is optional and unchecked by default.
;   - Uninstall asks whether to keep the local data directory; keeping it is the default.
;   - No credentials, tokens, owner profiles or environment files are referenced here.

#define AppName "TrendRail Agent"
#define AppPublisher "TrendRail"
#define AppExeName "TrendRailAgent.exe"

; The build script overrides AppVersion with /DAppVersion=...; this default keeps the
; script compilable on its own.
#ifndef AppVersion
  #define AppVersion "1.0.1.0"
#endif

[Setup]
; Stable identity across upgrades. Remove the app with the uninstall entry it creates.
AppId={{6F4A1C2E-8B7D-4E39-9A54-3C1D2B7E5F10}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher={#AppPublisher}
VersionInfoVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\TrendRailAgent
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
; Lowest privileges: the installer writes only inside the signed-in user's profile.
PrivilegesRequired=lowest
; The packaged executable is built for 64-bit Windows.
ArchitecturesAllowed=x64compatible
CloseApplications=yes
RestartApplications=no
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
OutputDir=output
OutputBaseFilename=TrendRailAgent-Setup-{#AppVersion}
UninstallDisplayIcon={app}\{#AppExeName}
UninstallDisplayName={#AppName}
; SetupIconFile is intentionally unset because no icon asset is committed. SignTool is
; configured by the release pipeline, not by this script; an unsigned build is a test
; artifact only.
SetupLogging=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
; Desktop shortcut is optional; no shortcut is created unless the user asks for one.
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"; Flags: unchecked
; Sign-in startup is an explicit installation preference, never a silent service.
Name: "startup"; Description: "Start TrendRail Agent at Windows sign-in (optional)"; GroupDescription: "Startup:"; Flags: unchecked

[Files]
; Everything the PyInstaller build produced, including the ms-playwright Chromium bundle.
; The build script verifies this tree contains no .env files, sessions, data, docs, tests,
; legacy, supabase, e2e, owner profiles or secret-like content before the installer runs.
Source: "dist\TrendRailAgent\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\TrendRail Agent"; Filename: "{app}\{#AppExeName}"
Name: "{group}\Uninstall TrendRail Agent"; Filename: "{uninstallexe}"
Name: "{userdesktop}\TrendRail Agent"; Filename: "{app}\{#AppExeName}"; Tasks: desktopicon
Name: "{userstartup}\TrendRail Agent"; Filename: "{app}\{#AppExeName}"; Tasks: startup

[Run]
; Launch after install unless this is a silent install.
Filename: "{app}\{#AppExeName}"; Description: "Launch TrendRail Agent"; Flags: nowait postinstall skipifsilent

[Code]
// Called after the uninstaller removed the application files. Keeping local data is the
// default so a reinstall can pair and reuse the private browser profiles without signing
// in again. Removing it forgets the pairing and deletes the dedicated profiles.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep <> usPostUninstall then
    exit;
  // Never block a silent uninstall with a prompt.
  if UninstallSilent then
    exit;

  DataDir := ExpandConstant('{localappdata}\TrendRailAgent');
  if not DirExists(DataDir) then
    exit;

  if MsgBox('Remove the local TrendRail Agent data for this Windows account?' + Chr(13) + Chr(10) +
            Chr(13) + Chr(10) + DataDir + Chr(13) + Chr(10) + Chr(13) + Chr(10) +
            'This folder contains the pairing credential and the private browser profiles ' +
            'used for connected sources. Choose No to keep it, so reinstalling the agent ' +
            'can reuse the pairing and source sign-ins.',
            mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
  begin
    DelTree(DataDir, True, True, True);
  end;
end;
