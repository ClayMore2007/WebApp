$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $root "frontend"
$pnpm = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
if (-not $pnpm) {
    $pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
}

if ($pnpm) {
    Push-Location $frontend
    try {
        & $pnpm.Source build
        if ($LASTEXITCODE -eq 0) {
            return
        }
    } finally {
        Pop-Location
    }
}

$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) {
    $node = Get-Command node -ErrorAction SilentlyContinue
}
$esbuild = Get-ChildItem -Path (Join-Path $frontend "node_modules\.pnpm") -Directory -Filter "esbuild@*" -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    ForEach-Object { Join-Path $_.FullName "node_modules\esbuild\bin\esbuild" } |
    Where-Object { Test-Path -LiteralPath $_ } |
    Select-Object -First 1
if (-not $node -or -not $esbuild) {
    throw "Frontend build requires pnpm, or Node.js with the installed esbuild package."
}

$assets = Join-Path $frontend "dist\assets"
New-Item -ItemType Directory -Force -Path $assets | Out-Null
Push-Location $frontend
try {
    & $node.Source $esbuild "src\main.jsx" "--bundle" "--minify" "--format=esm" "--target=es2020" "--outfile=dist\assets\index-app.js" "--legal-comments=none"
    if ($LASTEXITCODE -ne 0) {
        throw "esbuild frontend build failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$jsVersion = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $assets "index-app.js")).Hash.Substring(0, 12).ToLowerInvariant()
$cssVersion = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $assets "index-app.css")).Hash.Substring(0, 12).ToLowerInvariant()
$index = @"
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="darkreader-lock" />
    <title>AI 投研图谱</title>
    <script type="module" crossorigin src="/assets/index-app.js?v=$jsVersion"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-app.css?v=$cssVersion">
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
"@
Set-Content -LiteralPath (Join-Path $frontend "dist\index.html") -Value $index -Encoding UTF8
Write-Output "Frontend built with the installed esbuild fallback."
