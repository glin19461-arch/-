[CmdletBinding()]
param(
    [int]$ApiPort = 5000,
    [int]$WebPort = 5173
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$runDir = Join-Path $root '.run'
$python = Join-Path $root 'backend\.venv\Scripts\python.exe'
$vite = Join-Path $root 'frontend\node_modules\vite\bin\vite.js'

if (-not (Test-Path (Join-Path $root '.env'))) {
    throw 'Missing .env. Run scripts\setup.ps1 first.'
}
if (-not (Test-Path $python) -or -not (Test-Path $vite)) {
    throw 'Dependencies are missing. Run scripts\setup.ps1 first.'
}
if (Test-Path (Join-Path $runDir 'backend.pid')) {
    throw 'Existing run state found. Run scripts\stop-dev.ps1 before restarting.'
}

New-Item -ItemType Directory -Force -Path $runDir | Out-Null
$node = (Get-Command node).Source
$backend = Start-Process -FilePath $python `
    -ArgumentList @('-m', 'flask', '--app', 'wsgi', 'run', '--host', '127.0.0.1', '--port', "$ApiPort") `
    -WorkingDirectory (Join-Path $root 'backend') `
    -RedirectStandardOutput (Join-Path $runDir 'backend.log') `
    -RedirectStandardError (Join-Path $runDir 'backend-error.log') `
    -WindowStyle Hidden -PassThru
$frontend = Start-Process -FilePath $node `
    -ArgumentList @($vite, '--host', '127.0.0.1', '--port', "$WebPort", '--strictPort') `
    -WorkingDirectory (Join-Path $root 'frontend') `
    -RedirectStandardOutput (Join-Path $runDir 'frontend.log') `
    -RedirectStandardError (Join-Path $runDir 'frontend-error.log') `
    -WindowStyle Hidden -PassThru

[IO.File]::WriteAllText((Join-Path $runDir 'backend.pid'), "$($backend.Id)")
[IO.File]::WriteAllText((Join-Path $runDir 'frontend.pid'), "$($frontend.Id)")
Write-Host "Frontend: http://127.0.0.1:$WebPort"
Write-Host "Backend health: http://127.0.0.1:$ApiPort/api/health"
Write-Host 'Logs are in .run. Run scripts\stop-dev.ps1 to stop both services.'
