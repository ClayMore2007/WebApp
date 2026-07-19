$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$python = (Get-Command python.exe -ErrorAction Stop).Source
$pythonw = Join-Path (Split-Path -Parent $python) "pythonw.exe"
if (-not (Test-Path -LiteralPath $pythonw)) {
    throw "pythonw.exe not found next to $python"
}
$runner = Join-Path $PSScriptRoot "run_background.py"
$taskModes = [ordered]@{
    "AI Research App" = "app"
    "AI Research Investment News Auto Sync" = "investment-sync"
    "AI Research Note Bridge" = "note-bridge"
    "AI Research Note Worker" = "note-worker"
}

foreach ($entry in $taskModes.GetEnumerator()) {
    $task = Get-ScheduledTask -TaskName $entry.Key -ErrorAction SilentlyContinue
    if (-not $task) {
        Write-Warning "Scheduled task not found: $($entry.Key)"
        continue
    }
    $arguments = "`"$runner`" $($entry.Value)"
    $action = New-ScheduledTaskAction `
        -Execute $pythonw `
        -Argument $arguments `
        -WorkingDirectory $root
    Set-ScheduledTask -TaskName $entry.Key -Action $action | Out-Null
    Write-Output "Updated pythonw action: $($entry.Key)"
}
