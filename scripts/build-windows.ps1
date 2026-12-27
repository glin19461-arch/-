[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root '.run\pack-env\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    python -m venv (Join-Path $root '.run\pack-env')
    if ($LASTEXITCODE -ne 0) { throw 'Cannot create the Windows packaging environment.' }
}
& $python -m pip install --only-binary=:all: -r (Join-Path $root 'backend\requirements-windows.txt')
if ($LASTEXITCODE -ne 0) { throw 'Cannot install the pinned Windows build tools.' }
if (-not (Test-Path -LiteralPath (Join-Path $root 'frontend\node_modules\vite\bin\vite.js'))) {
    npm.cmd ci --prefix (Join-Path $root 'frontend')
    if ($LASTEXITCODE -ne 0) { throw 'Cannot install the web build tools.' }
}
& $python (Join-Path $root 'scripts\build_windows.py')
exit $LASTEXITCODE
