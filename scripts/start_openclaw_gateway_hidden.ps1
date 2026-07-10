$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
$logFile = Join-Path $logDir "openclaw-gateway.log"
$errFile = Join-Path $logDir "openclaw-gateway.err.log"
$launcherLog = Join-Path $logDir "openclaw-gateway.launcher.log"
$gateway = Join-Path $env:USERPROFILE ".openclaw\gateway.cmd"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

if (-not (Test-Path -LiteralPath $gateway)) {
    throw "OpenClaw gateway command not found: $gateway"
}

$existing = Get-CimInstance Win32_Process -Filter "Name = 'cmd.exe'" |
    Where-Object { [string]$_.CommandLine -like "*$gateway*" }
if ($existing) {
    Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] gateway already running: PID $($existing.ProcessId -join ', ')" -Encoding UTF8
    exit 0
}

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] starting OpenClaw gateway hidden" -Encoding UTF8
$process = Start-Process `
    -FilePath "cmd.exe" `
    -ArgumentList @("/d", "/c", "`"$gateway`"") `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $logFile `
    -RedirectStandardError $errFile `
    -PassThru

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] OpenClaw gateway started: PID $($process.Id)" -Encoding UTF8
