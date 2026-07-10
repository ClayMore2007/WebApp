$ErrorActionPreference = "Stop"

$taskName = "AI Research Investment News Auto Sync"
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
$runner = Join-Path $root "scripts\run_investment_news_auto_sync_once.cmd"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$action = "`"$runner`""

schtasks.exe /Create /TN $taskName /SC MINUTE /MO 30 /TR $action /F | Out-Null

Write-Output "Installed scheduled task: $taskName"
