$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
$logFile = Join-Path $logDir "note-worker.log"
$errFile = Join-Path $logDir "note-worker.err.log"
$launcherLog = Join-Path $logDir "note-worker.launcher.log"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null
Set-Location $root

$existing = Get-CimInstance Win32_Process -Filter "Name = 'python.exe'" |
    Where-Object { [string]$_.CommandLine -like "*watch_notes.py*" }
if ($existing) {
    Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] worker already running: PID $($existing.ProcessId -join ', ')" -Encoding UTF8
    exit 0
}

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] starting note worker" -Encoding UTF8
$python = (Get-Command python.exe -ErrorAction Stop).Source
$process = Start-Process `
    -FilePath $python `
    -ArgumentList @("-u", "scripts\watch_notes.py", "--interval", "10", "--limit", "3") `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $logFile `
    -RedirectStandardError $errFile `
    -PassThru

Add-Content -LiteralPath $launcherLog -Value "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] note worker started: PID $($process.Id)" -Encoding UTF8
