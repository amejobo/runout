# Builds windows\out\Runout-Setup.exe. Needs Windows with Python 3, NuGet and Inno Setup 6. Run: powershell -File windows\build.ps1
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$PY = '3.13.7'; $WV = '1.0.3856.49'
Set-Location $PSScriptRoot; $out = "$PSScriptRoot\out"; $pk = "$out\pkg"; $t = "$out\tmp"
Remove-Item $out -Recurse -Force -ErrorAction Ignore; New-Item -ItemType Directory $pk, $t, "$pk\python", "$pk\app\web", "$pk\app\vendor", "$pk\tools", "$pk\licenses" | Out-Null
function Check($what) { if ($LASTEXITCODE) { throw "$what failed" } }
function Signed($f, $by) { $s = Get-AuthenticodeSignature $f; if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch $by) { throw "$f isn't signed by $by" } }

# the page and the server behind it: the same files the Mac and Linux get
$d = '..\desktop'; $a = '..\assets'
Copy-Item "$d\runout.py", "$d\lookup.py", "$d\instrumental.py", "$d\presence.py", "$d\update.py", "$d\bar.py", "$d\topbar.py", '..\LICENSE' "$pk\app"
Copy-Item "$a\fonts" "$pk\app\web" -Recurse
Copy-Item "$a\app.js", "$a\lang.js", "$a\theme.js", "$a\play.js", "$a\forms.js", "$a\tone.js", "$a\viz.js", "$a\alarm.js", "$a\update.js", "$a\languages.json", "$a\bergamot.js", "$a\bergamot.wasm", "$a\more.js", "$a\look.js", "$a\fix.js", "$a\app.css", "$d\desktop.js", "$d\instrumental.js", "$d\discord.js", "$d\space.js", "$d\pitch.js", "$d\mini.js", "$d\desktop.css", "$d\runout.webmanifest", "$d\icon.png" "$pk\app\web"
$env:PYTHONUTF8 = 1; Push-Location $d; python index.html.py "$pk\app\web\index.html"; Check 'page'; Pop-Location
python -m pip install -q --no-deps --target "$pk\app\vendor" mutagen==1.47.0; Check 'mutagen'
Remove-Item "$pk\app\vendor\bin", "$pk\app\vendor\share" -Recurse -Force -ErrorAction Ignore

# Python itself, from python.org
Invoke-WebRequest "https://www.python.org/ftp/python/$PY/python-$PY-embed-amd64.zip" -OutFile "$t\py.zip"
Expand-Archive "$t\py.zip" "$pk\python"; Signed "$pk\python\pythonw.exe" 'Python Software Foundation'
$pth = (Get-ChildItem "$pk\python\python3*._pth").FullName; Set-Content $pth ((Get-Content $pth) + '..\app' + '..\app\vendor')

# FFmpeg, for Apple Lossless and AIFF, and for measuring songs
python -m pip download -q --no-deps --platform win_amd64 --only-binary=:all: -d $t imageio-ffmpeg==0.6.0; Check 'ffmpeg'
Get-ChildItem "$t\imageio_ffmpeg*.whl" | ForEach-Object { Copy-Item $_ "$t\ff.zip" }; Expand-Archive "$t\ff.zip" "$t\ff"
Copy-Item (Get-ChildItem "$t\ff\imageio_ffmpeg\binaries\ffmpeg*.exe").FullName "$pk\tools\ffmpeg.exe"

# the window
nuget install Microsoft.Web.WebView2 -Version $WV -OutputDirectory $t -Source https://api.nuget.org/v3/index.json | Out-Null; Check 'WebView2'
$w = "$t\Microsoft.Web.WebView2.$WV"
Copy-Item "$w\lib\net462\Microsoft.Web.WebView2.Core.dll", "$w\lib\net462\Microsoft.Web.WebView2.WinForms.dll", "$w\runtimes\win-x64\native\WebView2Loader.dll", 'Runout.exe.config' $pk
Copy-Item "$w\LICENSE.txt" "$pk\licenses\WebView2.txt"; Copy-Item 'NOTICES.txt' "$pk\licenses"
$ver = [regex]::Match((Get-Content "$d\runout.py" -Raw), 'VERSION = "([^"]+)"').Groups[1].Value
Set-Content "$t\Version.cs" "static class Build { public const string Version = `"$ver`"; }"
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /win32icon:icon.ico /win32manifest:app.manifest "/out:$pk\Runout.exe" /r:System.Drawing.dll /r:System.Windows.Forms.dll "/r:$pk\Microsoft.Web.WebView2.Core.dll" "/r:$pk\Microsoft.Web.WebView2.WinForms.dll" Runout.cs "$t\Version.cs"; Check 'compiler'

# the installer, with Microsoft's own WebView2 installer for the few computers that lack it
Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile "$t\WebView2Setup.exe"; Signed "$t\WebView2Setup.exe" 'Microsoft Corporation'
$iscc = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
& $iscc /Q "/DRunoutVersion=$ver" setup.iss; Check 'installer'
Get-Item "$out\Runout-Setup.exe" | Format-List Name, Length
