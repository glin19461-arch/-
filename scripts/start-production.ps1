[CmdletBinding()]
param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8080
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path (Join-Path $root '.env'))) {
    throw 'Missing .env. Run scripts\setup.ps1 first.'
}

npm run build --prefix (Join-Path $root 'frontend')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$env:LEAVE_SYSTEM_PRODUCTION = '1'
Set-Location (Join-Path $root 'backend')
& '.\.venv\Scripts\python.exe' -c 'import waitress'
if ($LASTEXITCODE -ne 0) {
    throw 'Waitress is missing. Run scripts\setup.ps1 to install locked dependencies.'
}

Write-Host "Production server: http://127.0.0.1:$Port"
Write-Host 'Bound to localhost only. Use HTTPS and LEAVE_SYSTEM_SECURE_COOKIE=1 at a real deployment.'
& '.\.venv\Scripts\python.exe' -m waitress --host=127.0.0.1 --port=$Port --threads=8 wsgi:app
exit $LASTEXITCODE
