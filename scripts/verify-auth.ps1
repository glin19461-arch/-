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

function Login([string]$Account, [string]$Password, $Session) {
    $body = @{ account = $Account; password = $Password } | ConvertTo-Json
    return Invoke-WebRequest -Uri "$BaseUrl/api/auth/login" -Method Post `
        -Body $body -ContentType 'application/json' -WebSession $Session -UseBasicParsing `
        -Headers (Get-CsrfHeaders $Session)
}

$studentSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$anonymous = Invoke-RestMethod -Uri "$BaseUrl/api/auth/me" -WebSession $studentSession
Assert-True ($anonymous.ok -and $null -eq $anonymous.data.user) 'Anonymous /me must return null.'

$studentLogin = Login 'student_demo' $config['LEAVE_SYSTEM_STUDENT_PASSWORD'] $studentSession
Assert-True ($studentLogin.StatusCode -eq 200) 'Student login failed.'
Assert-True ($studentLogin.Headers['Set-Cookie'] -match 'HttpOnly') 'Session cookie must be HttpOnly.'
Assert-True ($studentLogin.Headers['Set-Cookie'] -match 'SameSite=Lax') 'Session cookie must use SameSite=Lax.'
$student = ($studentLogin.Content | ConvertFrom-Json).data.user
Assert-True ($student.role -eq 'student') 'Student role was not returned.'
Assert-True ($student.PSObject.Properties.Name -notcontains 'password_hash') 'Password hash leaked in login response.'
Assert-True ($student.PSObject.Properties.Name -notcontains 'password') 'Password leaked in login response.'

$studentMe = Invoke-RestMethod -Uri "$BaseUrl/api/auth/me" -WebSession $studentSession
Assert-True ($studentMe.data.user.account -eq 'student_demo') 'Student session was not restored.'
Invoke-RestMethod -Uri "$BaseUrl/api/auth/logout" -Method Post -WebSession $studentSession -Headers (Get-CsrfHeaders $studentSession) | Out-Null
$loggedOut = Invoke-RestMethod -Uri "$BaseUrl/api/auth/me" -WebSession $studentSession
Assert-True ($null -eq $loggedOut.data.user) 'Student session survived logout.'

$adminSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$adminLogin = Login 'admin' $config['LEAVE_SYSTEM_ADMIN_PASSWORD'] $adminSession
$admin = ($adminLogin.Content | ConvertFrom-Json).data.user
Assert-True ($admin.role -eq 'admin') 'Admin role was not returned.'
$adminMe = Invoke-RestMethod -Uri "$BaseUrl/api/auth/me" -WebSession $adminSession
Assert-True ($adminMe.data.user.role -eq 'admin') 'Admin session was not restored.'
Invoke-RestMethod -Uri "$BaseUrl/api/auth/logout" -Method Post -WebSession $adminSession -Headers (Get-CsrfHeaders $adminSession) | Out-Null

$wrongStatus = 0
try {
    Login 'student_demo' 'definitely-wrong-password' (New-Object Microsoft.PowerShell.Commands.WebRequestSession) | Out-Null
}
catch {
    $wrongStatus = [int]$_.Exception.Response.StatusCode
}
Assert-True ($wrongStatus -eq 401) 'Wrong password must return HTTP 401.'

Write-Host 'PASS anonymous identity, student/admin login, cookie flags, /me, logout, and wrong-password 401.'
