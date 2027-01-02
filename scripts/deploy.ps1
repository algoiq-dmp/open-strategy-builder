<#
.SYNOPSIS
  Deploy the current working tree to the local/LAN runtime (8030-8040).

.DESCRIPTION
  1. Bootstraps the git-ignored runtime copy when missing (.local-runtime/frontend-tls)
  2. Syncs frontend source/public/config into the served copy
  3. Builds the frontend and backend (unless -SkipBackend / -SkipBuild)
  4. Restarts BOTH PM2 apps (kuber-alpha-api-8031 + kuber-alpha-web-8030) using the
     committed runtime ecosystem template (scripts/ecosystem.runtime.config.cjs)
  5. Verifies both processes are online, waits for HTTP 200 and smoke-tests routes
  6. Saves the PM2 process list

.EXAMPLE
  npm run deploy
  npm run deploy -- -SkipBackend
  powershell -ExecutionPolicy Bypass -File scripts/deploy.ps1 -SkipBuild
#>
param(
  [switch]$SkipBuild,
  [switch]$SkipBackend,
  [string]$BaseUrl = "http://localhost:8030",
  [string]$ApiUrl = "http://localhost:8031/api"
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Front = Join-Path $Root 'frontend'
$Runtime = Join-Path $Root '.local-runtime'
$Served = Join-Path $Runtime 'frontend-tls'
# Committed template that manages both the API (8031) and web (8030) apps.
$Ecosystem = Join-Path $PSScriptRoot 'ecosystem.runtime.config.cjs'

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Fail($msg) { Write-Host "FAILED: $msg" -ForegroundColor Red; exit 1 }

if (-not (Test-Path $Ecosystem)) { Fail "runtime ecosystem template not found: $Ecosystem" }
if (-not (Test-Path $Runtime)) { New-Item -ItemType Directory -Force -Path $Runtime | Out-Null }

if (-not (Test-Path $Served)) {
  if ($SkipBuild) {
    Fail "served copy not found: $Served (run without -SkipBuild to bootstrap it from frontend/)"
  }
  Step "Bootstrap git-ignored runtime served copy"
  New-Item -ItemType Directory -Force -Path $Served | Out-Null
  $servedModules = Join-Path $Served 'node_modules'
  $frontendModules = Join-Path $Front 'node_modules'
  if (-not (Test-Path $servedModules)) {
    if (-not (Test-Path $frontendModules)) {
      Fail "frontend dependencies not installed: run 'npm ci' in frontend first"
    }
    New-Item -ItemType Junction -Path $servedModules -Target $frontendModules | Out-Null
  }
}

if (-not $SkipBuild) {
  Step "Backend build"
  if (-not $SkipBackend) {
    Push-Location (Join-Path $Root 'backend')
    try {
      & npx tsc
      if ($LASTEXITCODE -ne 0) { Fail "backend tsc failed" }
    } finally { Pop-Location }
  }

  Step "Sync source into the served copy"
  robocopy (Join-Path $Front 'src') (Join-Path $Served 'src') /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS | Out-Null
  robocopy (Join-Path $Front 'public') (Join-Path $Served 'public') /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS | Out-Null
  Copy-Item (Join-Path $Front 'package.json'), (Join-Path $Front 'next.config.js'),
            (Join-Path $Front 'postcss.config.js'), (Join-Path $Front 'tailwind.config.ts'),
            (Join-Path $Front 'tsconfig.json') $Served -Force -ErrorAction SilentlyContinue

  Step "Frontend build (standalone off; staged distDir so live .next stays available during build)"
  $buildDir = Join-Path $Served '.next-build'
  $liveDir = Join-Path $Served '.next'
  Remove-Item -Recurse -Force $buildDir -ErrorAction SilentlyContinue
  Push-Location $Served
  try {
    $env:NEXT_STANDALONE = 'false'
    $env:NEXT_PUBLIC_API_URL = 'http://localhost:8031/api'
    $env:NEXT_PUBLIC_API_PORT = '8031'
    $env:NEXT_PUBLIC_APP_ENV = 'paper'
    $env:NODE_OPTIONS = '--max-old-space-size=4096'
    # Build into .next-build via next.config.js; the old .next remains live
    # and serving assets until the new build succeeds and is swapped in.
    $env:NEXT_DIST_DIR = '.next-build'
    npx next build 1> (Join-Path $Root '.local-runtime\deploy-out.txt') 2> (Join-Path $Root '.local-runtime\deploy-err.txt')
    if ($LASTEXITCODE -ne 0) {
      Get-Content (Join-Path $Root '.local-runtime\deploy-err.txt') -Tail 20
      Fail "frontend build failed (previous live .next left intact)"
    }
    $routes = (Get-Content (Join-Path $Root '.local-runtime\deploy-out.txt') | Select-String -Pattern '^\S').Count
    Write-Host "  build ok ($routes output lines)" -ForegroundColor Green
  } finally {
    Remove-Item Env:NEXT_DIST_DIR -ErrorAction SilentlyContinue
    Pop-Location
  }
  if (-not (Test-Path $buildDir)) { Fail "frontend build output missing: $buildDir" }
  $backupDir = Join-Path $Served ('.next.bak-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
  try {
    if (Test-Path $liveDir) { Move-Item $liveDir $backupDir -Force -ErrorAction Stop }
    Move-Item $buildDir $liveDir -Force -ErrorAction Stop
  } catch {
    Write-Host "  staged swap failed, replacing .next in place" -ForegroundColor Yellow
    Remove-Item -Recurse -Force $liveDir -ErrorAction SilentlyContinue
    Move-Item $buildDir $liveDir -Force
  } finally {
    if (Test-Path $backupDir) { Remove-Item -Recurse -Force $backupDir -ErrorAction SilentlyContinue }
  }
}

Step "Restart PM2 apps from the runtime ecosystem"
# Never delete first: a failed start would leave the site down.
# `pm2 start <ecosystem> --update-env` starts missing apps and updates existing
# ones; `pm2 restart` then guarantees both processes load the new build/env.
Push-Location $Root
try {
  if ($SkipBackend) {
    & npx pm2 start $Ecosystem --only kuber-alpha-web-8030 --update-env | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "pm2 start failed (web)" }
    & npx pm2 restart kuber-alpha-web-8030 --update-env | Out-Null
  } else {
    & npx pm2 start $Ecosystem --update-env | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "pm2 start failed (api + web)" }
    & npx pm2 restart kuber-alpha-api-8031 kuber-alpha-web-8030 --update-env | Out-Null
  }
  if ($LASTEXITCODE -ne 0) { Fail "pm2 restart failed" }
} finally { Pop-Location }

Step "Verify restarted PM2 processes"
$expectedApps = if ($SkipBackend) { @('kuber-alpha-web-8030') } else { @('kuber-alpha-api-8031', 'kuber-alpha-web-8030') }
foreach ($appName in $expectedApps) {
  $pidValue = 0
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    Start-Sleep -Milliseconds 500
    try {
      # pm2 pid returns 0 when stopped/unknown, avoiding ConvertFrom-Json's
      # duplicate-key failure on Windows env var casing in `pm2 jlist`.
      $rawPid = (& npx pm2 pid $appName 2>$null | Select-Object -Last 1)
      $parsedPid = 0
      if ([int]::TryParse(("$rawPid").Trim(), [ref]$parsedPid)) { $pidValue = $parsedPid }
    } catch { $pidValue = 0 }
    if ($pidValue -gt 0) { break }
  }
  if ($pidValue -le 0) { Fail "$appName was not started by PM2" }
  Write-Host "  $appName online (pid $pidValue)" -ForegroundColor Green
}

Step "Wait for the app and API to answer (module load can take ~2 min on a busy host)"
$ready = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 5
  try {
    $web = Invoke-WebRequest -Uri "$BaseUrl/login" -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop
    $api = Invoke-WebRequest -Uri "$ApiUrl/health" -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop
    if ($web.StatusCode -eq 200 -and $api.StatusCode -eq 200) {
      $ready = $true
      Write-Host "  ready after ~$($i * 5)s" -ForegroundColor Green
      break
    }
  } catch { }
}
if (-not $ready) { Fail "web or API did not become ready within 300s" }

Step "Smoke-test key routes"
$routesToCheck = @('/', '/dashboard', '/strategies', '/builder', '/positions', '/settings', '/login', '/strategy-factory')
$failed = @()
foreach ($route in $routesToCheck) {
  try {
    $r = Invoke-WebRequest -Uri ($BaseUrl + $route) -UseBasicParsing -TimeoutSec 15 -MaximumRedirection 0 -ErrorAction Stop
    $code = $r.StatusCode
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
    if (-not $code) { $code = 'ERR' }
  }
  if ($code -in 200, 301, 302, 307, 308) {
    $note = if ($code -eq 307) { " (auth-gated)" } else { "" }
    Write-Host ("  {0,-20} {1}{2}" -f $route, $code, $note) -ForegroundColor Green
  } else {
    Write-Host ("  {0,-20} {1}" -f $route, $code) -ForegroundColor Red
    $failed += "$route -> $code"
  }
}

Step "Verify public marketing page CSS assets"
try {
  $marketing = Invoke-WebRequest -Uri "$BaseUrl/strategy-factory" -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
  $cssMatches = [regex]::Matches($marketing.Content, 'href="(/_next/static/css/[^"]+\.css)"')
  if ($cssMatches.Count -eq 0) {
    $failed += "/strategy-factory -> no stylesheet links"
  } else {
    foreach ($m in $cssMatches) {
      $cssPath = $m.Groups[1].Value
      try {
        $cssResponse = Invoke-WebRequest -Uri ($BaseUrl + $cssPath) -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
        if ($cssResponse.StatusCode -ne 200) { $failed += "$cssPath -> $($cssResponse.StatusCode)" }
      } catch {
        $failed += "$cssPath -> asset load failed"
      }
    }
  }
} catch {
  $failed += "/strategy-factory -> page load failed"
}

Step "Persist PM2 state"
Push-Location $Root
try { & npx pm2 save | Out-Null } finally { Pop-Location }

if ($failed.Count -gt 0) { Fail ("smoke failures: " + ($failed -join ', ')) }
Write-Host "`nDeployment complete: $BaseUrl  (HTTPS: https://<host>:8040)" -ForegroundColor Green
