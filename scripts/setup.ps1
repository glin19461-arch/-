[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root 'backend\.venv\Scripts\python.exe'

Push-Location $root
try {
    python --version
    node --version
    npm --version

    if (-not (Test-Path $python)) {
        python -m venv (Join-Path $root 'backend\.venv')
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python virtual environment.' }
    }

    & $python -m pip install -r (Join-Path $root 'backend\requirements-dev.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed.' }

    npm install --no-audit --no-fund --prefix (Join-Path $root 'frontend')
    if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }

    $envFile = Join-Path $root '.env'
    if (-not (Test-Path $envFile)) {
        $secret = & $python -c "import secrets; print(secrets.token_urlsafe(48))"
        $lines = @(
            "LEAVE_SYSTEM_SECRET_KEY=$secret",
            'LEAVE_SYSTEM_SECURE_COOKIE=0',
            'VITE_API_PROXY_TARGET=http://127.0.0.1:5000'
        )
        [IO.File]::WriteAllLines($envFile, $lines, [Text.UTF8Encoding]::new($false))
        Write-Host 'Created local .env without overwriting existing configuration.'
    }

    $envText = [IO.File]::ReadAllText($envFile)
    $newLines = @()
    foreach ($name in @('LEAVE_SYSTEM_STUDENT_PASSWORD', 'LEAVE_SYSTEM_ADMIN_PASSWORD')) {
        if ($envText -notmatch "(?m)^$name=") {
            $password = & $python -c "import secrets; print(secrets.token_urlsafe(18))"
            $newLines += "$name=$password"
        }
    }
    if ($newLines.Count -gt 0) {
        $appendText = ($newLines -join [Environment]::NewLine) + [Environment]::NewLine
        [IO.File]::AppendAllText($envFile, $appendText, [Text.UTF8Encoding]::new($false))
        Write-Host 'Generated local demo passwords in .env; no account data was seeded.'
    }

    Write-Host 'Setup complete. Run scripts\start-dev.ps1 to start both services.'
}
finally {
    Pop-Location
}
