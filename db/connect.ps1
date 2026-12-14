<#
  Opens an interactive SQL*Plus session as the app schema user (RENTALCAR) in the PDB,
  with the connection settings and password taken from the repo-root .env file.
  You never have to type the password.

  Usage (from anywhere):
    powershell -NoProfile -ExecutionPolicy Bypass -File D:\database-project\db\connect.ps1

  The session starts in the repo root, so demo scripts can be run with e.g. @db\06_demo_plsql.sql
  Type EXIT to leave.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) { throw ".env not found at $envFile (copy .env.example)" }

$cfg = @{}
foreach ($line in [IO.File]::ReadAllLines($envFile)) {
  if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$') { $cfg[$Matches[1]] = $Matches[2] }
}

$oh = $env:ORACLE_HOME
if (-not $oh) { $oh = 'D:\DataBaseSoftware\oracle19cEnterprise\oracle19cEnterprise' }
$sqlplus = Join-Path $oh 'bin\sqlplus.exe'
if (-not (Test-Path $sqlplus)) { $sqlplus = 'sqlplus' }
$env:NLS_LANG = 'AMERICAN_AMERICA.AL32UTF8'

$conn = "$($cfg.ORACLE_USER)/`"$($cfg.ORACLE_PASSWORD)`"@//$($cfg.ORACLE_HOST):$($cfg.ORACLE_PORT)/$($cfg.ORACLE_SERVICE)"

Write-Host "Connecting to $($cfg.ORACLE_USER)@//$($cfg.ORACLE_HOST):$($cfg.ORACLE_PORT)/$($cfg.ORACLE_SERVICE) ..." -ForegroundColor Cyan
Push-Location $root
try {
  # -L: try the login once and stop on failure (no password re-prompts that could lock the account)
  & $sqlplus -L $conn '@db/tools/session_setup.sql'
} finally {
  Pop-Location
}
