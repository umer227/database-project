<#
  Runs the Car Rental SQL scripts against the local Oracle database with SQL*Plus.
  Connection settings come from the repo-root .env file.

  Usage (from the repo root):
    powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -CreateUser   # 01 as SYSDBA, then 02-05
    powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -Reset        # drop objects, then 02-05
    powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1 -Upgrade      # 07: upgrade in place, keeps data
    powershell -NoProfile -ExecutionPolicy Bypass -File db\run_all.ps1               # 02-05 on an empty schema
#>
param(
  [switch]$CreateUser,
  [switch]$Reset,
  [switch]$SeedOnly,
  [switch]$Upgrade,    # only db/07_upgrade_v2.sql (existing schema, keeps all data)
  [string]$Port,       # optional override of ORACLE_PORT from .env
  [string]$Service     # optional override of ORACLE_SERVICE from .env
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
if (-not (Test-Path $envFile)) { throw ".env not found at $envFile (copy .env.example)" }

$cfg = @{}
foreach ($line in [IO.File]::ReadAllLines($envFile)) {
  if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*)\s*$') { $cfg[$Matches[1]] = $Matches[2] }
}

if ($Port) { $cfg.ORACLE_PORT = $Port }
if ($Service) { $cfg.ORACLE_SERVICE = $Service }

$oh = $env:ORACLE_HOME
if (-not $oh) { $oh = 'D:\DataBaseSoftware\oracle19cEnterprise\oracle19cEnterprise' }
$sqlplus = Join-Path $oh 'bin\sqlplus.exe'
if (-not (Test-Path $sqlplus)) { $sqlplus = 'sqlplus' }
$env:NLS_LANG = 'AMERICAN_AMERICA.AL32UTF8'

$appConn = "$($cfg.ORACLE_USER)/$($cfg.ORACLE_PASSWORD)@//$($cfg.ORACLE_HOST):$($cfg.ORACLE_PORT)/$($cfg.ORACLE_SERVICE)"

function Invoke-SqlScript([string]$conn, [string]$script, [string[]]$scriptArgs = @()) {
  Write-Host "`n=== $script ===" -ForegroundColor Cyan
  Push-Location $root
  try {
    # small wrapper (UTF-8 without BOM) runs the script and then EXIT, so SQL*Plus never waits
    # for keyboard input; arguments are passed through as &1 &2 ... (not written to disk)
    $wrapper = Join-Path $env:TEMP "rc_run_$PID.sql"
    $argRefs = (1..$scriptArgs.Count | Where-Object { $scriptArgs.Count -gt 0 } | ForEach-Object { "&$_" }) -join ' '
    [IO.File]::WriteAllText($wrapper, "SET VERIFY OFF`n@`"$script`" $argRefs`nEXIT`n", (New-Object System.Text.UTF8Encoding $false))
    & $sqlplus -S -L $conn "@$wrapper" @scriptArgs
    if ($LASTEXITCODE -ne 0) { throw "$script failed with exit code $LASTEXITCODE" }
  } finally {
    if ($wrapper -and (Test-Path $wrapper)) { Remove-Item $wrapper -Force }
    Pop-Location
  }
}

if ($CreateUser) {
  $env:ORACLE_SID = 'orcl'
  Invoke-SqlScript '/ as sysdba' 'db/01_create_user.sql' @($cfg.ORACLE_PDB, $cfg.ORACLE_USER, $cfg.ORACLE_PASSWORD)
}
if ($Upgrade) {
  Invoke-SqlScript $appConn 'db/07_upgrade_v2.sql'
  Write-Host "`nUpgrade completed successfully." -ForegroundColor Green
  return
}
if ($Reset) { Invoke-SqlScript $appConn 'db/00_reset_schema.sql' }
if (-not $SeedOnly) {
  Invoke-SqlScript $appConn 'db/02_tables.sql'
  Invoke-SqlScript $appConn 'db/03_views.sql'
  Invoke-SqlScript $appConn 'db/04_plsql.sql'
}
Invoke-SqlScript $appConn 'db/05_seed.sql'
Write-Host "`nAll scripts completed successfully." -ForegroundColor Green
