$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$port = 8787
$hostAddress = "127.0.0.1"
$logDir = Join-Path $root "logs"
$stdoutLog = Join-Path $logDir "ai-research-app.out.log"
$stderrLog = Join-Path $logDir "ai-research-app.err.log"
$pidFile = Join-Path $logDir "ai-research-app.pid"

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Write-AppLog {
    param([string]$Message)
    $stamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    Add-Content -LiteralPath (Join-Path $logDir "ai-research-app.start.log") -Value "[$stamp] $Message" -Encoding UTF8
}

Set-Location $root

$frontendRoot = Join-Path $root "frontend"
$distIndex = Join-Path $frontendRoot "dist\index.html"
$frontendInputs = @(
    Get-ChildItem -Path (Join-Path $frontendRoot "src") -Recurse -File
    Get-Item -LiteralPath (Join-Path $frontendRoot "index.html")
    Get-Item -LiteralPath (Join-Path $frontendRoot "package.json")
)
$latestFrontendInput = $frontendInputs | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$frontendBuildRequired = -not (Test-Path -LiteralPath $distIndex)
if (-not $frontendBuildRequired) {
    $frontendBuildRequired = $latestFrontendInput.LastWriteTime -gt (Get-Item -LiteralPath $distIndex).LastWriteTime
}
if ($frontendBuildRequired) {
    Write-AppLog "Frontend sources are newer than dist; rebuilding."
    & (Join-Path $PSScriptRoot "build_frontend.ps1")
}

$listener = Get-NetTCPConnection -LocalAddress $hostAddress -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    Write-AppLog "Port $port is already listening by PID $($listener.OwningProcess); skip start."
    exit 0
}

if (-not (Test-Path -LiteralPath (Join-Path $root "data\app.db"))) {
    Write-AppLog "Database missing; initializing schema and seed data."
    python scripts\init_db.py
    python scripts\seed_db.py
    python scripts\seed_segments.py
    python scripts\seed_semiconductor_chains.py
    python scripts\seed_evidence.py
}

Write-AppLog "Starting AI Research app on http://$hostAddress`:$port"
$process = Start-Process -FilePath "python" `
    -ArgumentList @("-m", "backend.app.main") `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -RedirectStandardOutput $stdoutLog `
    -RedirectStandardError $stderrLog `
    -PassThru

Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ASCII
Start-Sleep -Seconds 2

$started = Get-NetTCPConnection -LocalAddress $hostAddress -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if (-not $started) {
    Write-AppLog "Start command returned PID $($process.Id), but port $port is not listening yet. Check $stderrLog."
    exit 1
}

Write-AppLog "Started successfully with PID $($process.Id)."
