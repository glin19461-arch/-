[CmdletBinding()]
param(
    [string]$BaseUrl = 'http://127.0.0.1:5173'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$config = @{}
foreach ($line in [IO.File]::ReadAllLines((Join-Path $root '.env'))) {
    if ($line -match '^([^=]+)=(.*)$') { $config[$Matches[1]] = $Matches[2] }
}

function Assert-True([bool]$Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}

function Get-CsrfHeaders($Session) {
    $identity = Invoke-RestMethod -Uri "$BaseUrl/api/auth/me" -WebSession $Session
    return @{ 'X-CSRF-Token' = $identity.data.csrf_token }
}

$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$loginBody = @{ account = 'student_demo'; password = $config['LEAVE_SYSTEM_STUDENT_PASSWORD'] } | ConvertTo-Json
$login = Invoke-WebRequest -Uri "$BaseUrl/api/auth/login" -Method Post -Body $loginBody `
    -ContentType 'application/json' -WebSession $session -UseBasicParsing `
    -Headers (Get-CsrfHeaders $session)
$student = ($login.Content | ConvertFrom-Json).data.user

$reason = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('6Zi25q615LiJ5o6l5Y+j6aqM5pS277ya6aqM6K+B5a2m55Sf5Yib5bu644CB5YiX6KGo5LiO5pys5Lq66K+m5oOF44CC'))
$start = (Get-Date).Date.AddDays(3).AddHours(9)
$end = $start.AddHours(9)
$payload = @{
    reason = $reason
    start_at = $start.ToString('yyyy-MM-ddTHH:mm')
    end_at = $end.ToString('yyyy-MM-ddTHH:mm')
    status = 'approved'
} | ConvertTo-Json
$created = Invoke-RestMethod -Uri "$BaseUrl/api/student/requests" -Method Post `
    -Body ([Text.Encoding]::UTF8.GetBytes($payload)) -ContentType 'application/json; charset=utf-8' -WebSession $session `
    -Headers (Get-CsrfHeaders $session)
$createdRequest = $created.data.request
Assert-True ($created.ok -and $createdRequest.status -eq 'pending') 'Create must force pending status.'
Assert-True ($createdRequest.student_id -eq $student.id) 'Server assigned the wrong student.'

$list = Invoke-RestMethod -Uri "$BaseUrl/api/student/requests?status=pending&page=1&page_size=100" -WebSession $session
Assert-True ($list.data.items.Count -ge 1) 'Created request is absent from the list.'
Assert-True (@($list.data.items | Where-Object { $_.student_id -ne $student.id }).Count -eq 0) 'List leaked another student request.'

$detail = Invoke-RestMethod -Uri "$BaseUrl/api/student/requests/$($createdRequest.id)" -WebSession $session
Assert-True ($detail.data.request.reason -eq $reason) 'Detail does not match the created request.'

$invalidStatus = 0
try {
    $invalid = @{
        reason = $reason
        start_at = $end.ToString('yyyy-MM-ddTHH:mm')
        end_at = $start.ToString('yyyy-MM-ddTHH:mm')
    } | ConvertTo-Json
    Invoke-RestMethod -Uri "$BaseUrl/api/student/requests" -Method Post `
        -Body ([Text.Encoding]::UTF8.GetBytes($invalid)) -ContentType 'application/json; charset=utf-8' -WebSession $session `
        -Headers (Get-CsrfHeaders $session) | Out-Null
}
catch {
    $invalidStatus = [int]$_.Exception.Response.StatusCode
}
Assert-True ($invalidStatus -eq 400) 'Reversed time must return HTTP 400.'

Invoke-RestMethod -Uri "$BaseUrl/api/auth/logout" -Method Post -WebSession $session -Headers (Get-CsrfHeaders $session) | Out-Null
$anonymousStatus = 0
try {
    Invoke-RestMethod -Uri "$BaseUrl/api/student/requests" -WebSession $session | Out-Null
}
catch {
    $anonymousStatus = [int]$_.Exception.Response.StatusCode
}
Assert-True ($anonymousStatus -eq 401) 'Anonymous list must return HTTP 401.'

Write-Host "PASS created request $($createdRequest.id), owned list/detail, validation 400, and anonymous 401."
