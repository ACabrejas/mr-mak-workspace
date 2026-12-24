# Build Mr. Mak from this repository and install it over the app: Setup.ps1 -Mode Update, inside
# Visual Studio's C++ build environment, without which Rust does not find Visual Studio 2026's
# linker on some PCs. Run it from a PowerShell window opened from Start, not from a Mr. Mak chat:
# Setup waits for you to quit Mr. Mak from the tray, installs, and starts it again.
#
#   powershell -ExecutionPolicy Bypass -File scripts\update-from-source.ps1
$ErrorActionPreference = 'Stop'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vs) { throw 'Visual Studio with the C++ build tools was not found.' }
$env:Path = (Split-Path $vswhere) + ';' + $env:Path  # Visual Studio's own setup calls vswhere by name
& (Join-Path $vs 'Common7\Tools\Launch-VsDevShell.ps1') -Arch amd64 -HostArch amd64 -SkipAutomaticLocation | Out-Null
if (-not (Get-Command cargo -ErrorAction SilentlyContinue)) { throw 'Rust (cargo) is not on the PATH. Open a new PowerShell window, or install Rust (rustup).' }
& (Join-Path $PSScriptRoot '..\Setup.ps1') -Mode Update
