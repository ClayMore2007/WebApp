$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
$logFile = Join-Path $logDir "investment-news-auto-sync.log"
$errFile = Join-Path $logDir "investment-news-auto-sync.err.log"
$launcherLog = Join-Path $logDir "investment-news-auto-sync.launcher.log"
$script = Join-Path $root "scripts\sync_investment_news.py"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$existing = Get-CimInstance Win32_Process -Filter "Name = 'python.exe'" |
    Where-Object { [string]$_.CommandLine -like "*sync_investment_news.py*" }
if ($existing) {
    Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] already running: PID $($existing.ProcessId -join ', ')" -Encoding UTF8
    exit 0
}

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] starting Investment News auto sync" -Encoding UTF8
$python = (Get-Command python.exe -ErrorAction Stop).Source
$process = Start-Process `
    -FilePath $python `
    -ArgumentList @($script, "--interval", "1800") `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $logFile `
    -RedirectStandardError $errFile `
    -PassThru

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] Investment News auto sync started: PID $($process.Id)" -Encoding UTF8
