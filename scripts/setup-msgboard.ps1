# Local Windows install only. Re-run after changing the source pin or Windows fixes.
$ErrorActionPreference = 'Stop'
$runtime = Join-Path (Split-Path $PSScriptRoot -Parent) '.cache\msgboard'
$venv = Join-Path $runtime 'venv'
$python = Join-Path $venv 'Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    py -3.11 -I -m venv $venv
    if ($LASTEXITCODE) { throw 'Creating the msgboard Python 3.11 environment failed.' }
}
$git = (Get-Command git.exe -ErrorAction SilentlyContinue).Source
if (-not $git) {
    $git = (Get-ChildItem "$env:LOCALAPPDATA\GitHubDesktop\app-*\resources\app\git\cmd\git.exe" |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}
if (-not $git) { throw 'Git for Windows or GitHub Desktop is required to fetch msgboard.' }
& $python -I "$PSScriptRoot\msgboard-install.py" $git
if ($LASTEXITCODE) { throw 'Installing msgboard failed.' }
