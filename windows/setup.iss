[Setup]
AppId=app.runout.windows
AppName=Runout
AppVersion={#RunoutVersion}
AppVerName=Runout {#RunoutVersion}
AppPublisher=amejobo
AppPublisherURL=https://github.com/amejobo/runout
VersionInfoVersion={#RunoutVersion}
; only for the person installing it, so no administrator password
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\Runout
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
MinVersion=10.0.17763
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=out
OutputBaseFilename=Runout-Setup
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\Runout.exe
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=no

[Tasks]
Name: desktop; Description: "Put Runout on the desktop"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\python"

[Files]
Source: "out\pkg\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
Source: "out\tmp\WebView2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsWebView2

[Icons]
Name: "{userprograms}\Runout"; Filename: "{app}\Runout.exe"; AppUserModelID: "app.runout.windows"
Name: "{userdesktop}\Runout"; Filename: "{app}\Runout.exe"; AppUserModelID: "app.runout.windows"; Tasks: desktop

[Run]
Filename: "{tmp}\WebView2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Installing Microsoft WebView2..."; Check: NeedsWebView2
Filename: "{app}\Runout.exe"; Description: "Open Runout"; Flags: postinstall nowait skipifsilent
Filename: "{app}\Runout.exe"; Flags: nowait; Check: Relaunch

[UninstallRun]
Filename: "{app}\Runout.exe"; Parameters: "--quit"; RunOnceId: "Quit"

[UninstallDelete]
Type: filesandordirs; Name: "{app}"

[Code]
function Has(Root: Integer; Key: String): Boolean;
var V: String;
begin
  Result := RegQueryStringValue(Root, Key + '\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

function Relaunch: Boolean;  // Runout updated itself: open it again
begin
  Result := ExpandConstant('{param:relaunch|0}') = '1';
end;

function NeedsWebView2: Boolean;
begin
  Result := not (Has(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients') or Has(HKCU, 'Software\Microsoft\EdgeUpdate\Clients'));
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  Result := '';
  if FileExists(ExpandConstant('{app}\Runout.exe')) then  { an older version that's still open }
    Exec(ExpandConstant('{app}\Runout.exe'), '--quit', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;
