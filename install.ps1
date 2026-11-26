# Rocket Launcher MCP (rlu-ghl) installer for Windows PowerShell.
#
#   irm https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.ps1 | iex
#   or, from a clone:  powershell -ExecutionPolicy Bypass -File install.ps1
#
# Env: RLU_GHL_DIR (install folder, default ~\rocketlauncher-mcp), RLU_GHL_REPO (git url),
#      RLU_GHL_NO_BROWSER=1 (skip the Chromium download; Tier 2/3 login needs it later).
$ErrorActionPreference = 'Stop'

$RepoUrl    = if ($env:RLU_GHL_REPO) { $env:RLU_GHL_REPO } else { 'https://github.com/marnixGeerkens/rocketlauncher-ghl.git' }
$InstallDir = if ($env:RLU_GHL_DIR)  { $env:RLU_GHL_DIR }  else { Join-Path $HOME 'rocketlauncher-mcp' }
$RluHome    = Join-Path $HOME '.rlu-ghl'

function Say($m)  { Write-Host "> $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "OK $m" -ForegroundColor Green }
function Warn($m) { Write-Host "! $m" -ForegroundColor Yellow }
# throw (not exit): with "irm | iex" an exit would close the user's PowerShell window and hide the message.
function Die($m)  { Write-Host "ERROR: $m" -ForegroundColor Red; throw "install stopped: $m" }
# Run a native command and stop if it fails.
function Run($exe, [string[]]$a) { & $exe @a; if ($LASTEXITCODE -ne 0) { Die "'$exe $($a -join ' ')' failed (exit $LASTEXITCODE)" } }

# --- prerequisites -----------------------------------------------------------
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Die 'Node.js 20+ is required. Download the LTS installer: https://nodejs.org/en/download' }
$major = [int]((node -v).TrimStart('v').Split('.')[0])
if ($major -lt 20) { Die "Node.js 20+ required (found $(node -v)). Download: https://nodejs.org/en/download" }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Die 'git is required. Download: https://git-scm.com/downloads' }
Ok "Node $(node -v) and git found"

# --- fetch / update ----------------------------------------------------------
if ((Test-Path .\package.json) -and ((Get-Content .\package.json -Raw) -match '"name":\s*"rlu-ghl"')) {
  Say 'Installing from the current folder'
  $InstallDir = (Get-Location).Path
} elseif (Test-Path (Join-Path $InstallDir '.git')) {
  Say "Updating existing install in $InstallDir"
  Run git @('-C', $InstallDir, 'pull', '--ff-only')
} else {
  Say "Cloning $RepoUrl to $InstallDir"
  Run git @('clone', '--depth', '1', $RepoUrl, $InstallDir)
}
Set-Location $InstallDir

# --- build -------------------------------------------------------------------
Say 'Installing dependencies (1-3 minutes)'
Run npm @('ci', '--no-audit', '--no-fund')
Say 'Building'
Run npm @('run', 'build')
Ok 'Built rlu-ghl'

# --- put the rlu-ghl command on PATH -----------------------------------------
Say 'Linking the rlu-ghl command'
Run npm @('link')
if (-not (Get-Command rlu-ghl -ErrorAction SilentlyContinue)) {
  Warn "'rlu-ghl' is not on PATH in this window yet. Open a NEW PowerShell window."
}

# --- config scaffold ---------------------------------------------------------
New-Item -ItemType Directory -Force -Path (Join-Path $RluHome 'sessions') | Out-Null
Set-Content -Path (Join-Path $RluHome 'install-dir') -Value $InstallDir -Encoding ascii
$envFile = Join-Path $RluHome '.env'
if (-not (Test-Path $envFile)) {
  $lines = @(
    '# Rocket Launcher MCP credentials. Keep this file private, never commit it.',
    '# Guide: docs/INSTALL.md ("Get your credentials")',
    'GHL_API_KEY=pit-paste-your-private-integration-token-here',
    'GHL_LOCATION_ID=paste-your-location-id-here'
  )
  [IO.File]::WriteAllText($envFile, ($lines -join "`n") + "`n")   # LF, no BOM
  Warn "Created $envFile - open it and paste your token and Location ID."
} else {
  Ok "Found existing $envFile (left untouched)"
}

# --- browser for Tier 2/3 login (optional) -----------------------------------
if ($env:RLU_GHL_NO_BROWSER -ne '1') {
  Say "Downloading Chromium for 'rlu-ghl auth login' (Tier 2/3, about 150 MB; skip with RLU_GHL_NO_BROWSER=1)"
  npx playwright install chromium
  if ($LASTEXITCODE -ne 0) { Warn 'Chromium download failed. Run later: npx playwright install chromium' }
}

# --- Claude Code: register the MCP server (optional) -------------------------
if (Get-Command claude -ErrorAction SilentlyContinue) {
  Say 'Claude Code found: registering the MCP server (user scope)'
  try { claude mcp add --scope user rlu-ghl -- node (Join-Path $InstallDir 'dist\server.js') | Out-Null } catch { $global:LASTEXITCODE = 1 }
  if ($LASTEXITCODE -eq 0) { Ok "Added MCP server 'rlu-ghl' to Claude Code" } else { Warn 'Could not add the MCP server (maybe already added). See docs/INSTALL.md' }
}

Write-Host ''
Ok "Rocket Launcher MCP installed in $InstallDir"
Write-Host 'Next:'
Write-Host "  1) Put your token + Location ID in $envFile   (how: docs/INSTALL.md)"
Write-Host '  2) rlu-ghl auth status'
Write-Host '  3) rlu-ghl tools list -s contact'
