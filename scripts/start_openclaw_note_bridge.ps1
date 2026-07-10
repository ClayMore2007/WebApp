$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
$logFile = Join-Path $logDir "openclaw-note-bridge.log"
$errFile = Join-Path $logDir "openclaw-note-bridge.err.log"
$launcherLog = Join-Path $logDir "openclaw-note-bridge.launcher.log"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null
Set-Location $root

$existing = Get-CimInstance Win32_Process -Filter "Name = 'python.exe'" |
    Where-Object { [string]$_.CommandLine -like "*watch_openclaw_notes.py*" }
if ($existing) {
    Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] bridge already running: PID $($existing.ProcessId -join ', ')" -Encoding UTF8
    exit 0
}

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] starting OpenClaw note bridge" -Encoding UTF8
$python = (Get-Command python.exe -ErrorAction Stop).Source
$process = Start-Process `
    -FilePath $python `
    -ArgumentList @("-u", "scripts\watch_openclaw_notes.py", "--interval", "3", "--limit", "20", "--no-process") `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $logFile `
    -RedirectStandardError $errFile `
    -PassThru

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] OpenClaw note bridge started: PID $($process.Id)" -Encoding UTF8
