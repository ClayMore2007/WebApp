$ErrorActionPreference = "Stop"

$taskName = "AI Research Investment News Auto Sync"
$root = Split-Path -Parent $PSScriptRoot
$logDir = Join-Path $root "logs"
$python = (Get-Command python.exe -ErrorAction Stop).Source
$pythonw = Join-Path (Split-Path -Parent $python) "pythonw.exe"
$runner = Join-Path $PSScriptRoot "run_background.py"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$arguments = "`"$runner`" investment-sync"
$action = New-ScheduledTaskAction `
    -Execute $pythonw `
    -Argument $arguments `
    -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes 30)
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Principal $principal `
    -Settings $settings `
    -Force | Out-Null

Write-Output "Installed scheduled task: $taskName"
