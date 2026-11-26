#!/usr/bin/env bash
# Rocket Launcher MCP (rlu-ghl) installer — macOS / Linux / Windows (Git Bash).
# Usage:  curl -fsSL <raw-url>/install.sh | bash
#   or:   git clone <repo> && cd rlu-ghl && bash install.sh
set -euo pipefail

REPO_URL="${RLU_GHL_REPO:-https://github.com/rocketlauncher-university/rocketlauncher-ghl.git}"
INSTALL_DIR="${RLU_GHL_DIR:-$HOME/rocketlauncher-mcp}"
RLU_HOME="$HOME/.rlu-ghl"

say()  { printf '\033[1;36m›\033[0m %s\n' "$1"; }
ok()   { printf '\033[1;32m✓\033[0m %s\n' "$1"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$1"; }
die()  { printf '\033[1;31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# --- prerequisites -----------------------------------------------------------
command -v node >/dev/null 2>&1 || die "Node.js 20+ is required. Install from https://nodejs.org"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || die "Node.js 20+ required (found $(node -v))."
command -v git >/dev/null 2>&1 || die "git is required."
ok "Node $(node -v) and git found"

# --- fetch / update ----------------------------------------------------------
if [ -d "$INSTALL_DIR/.git" ]; then
  say "Updating existing install in $INSTALL_DIR"
  git -C "$INSTALL_DIR" pull --ff-only
elif [ -f "./package.json" ] && grep -q '"name": "rlu-ghl"' ./package.json 2>/dev/null; then
  say "Installing from current directory"
  INSTALL_DIR="$(pwd)"
else
  say "Cloning $REPO_URL → $INSTALL_DIR"
  git clone "$REPO_URL" "$INSTALL_DIR"
fi

cd "$INSTALL_DIR"

# --- build -------------------------------------------------------------------
say "Installing dependencies"
npm install --no-audit --no-fund
say "Building"
npm run build
ok "Built rlu-ghl"

# --- link CLI ----------------------------------------------------------------
say "Linking the rlu-ghl command"
npm link >/dev/null 2>&1 || npm link || warn "npm link failed — run it manually or add bin/ to PATH"
ok "rlu-ghl is on your PATH"

# --- config scaffold ---------------------------------------------------------
mkdir -p "$RLU_HOME/sessions"
chmod 700 "$RLU_HOME" 2>/dev/null || true
if [ ! -f "$RLU_HOME/.env" ]; then
  cat > "$RLU_HOME/.env" <<'ENVEOF'
# Rocket Launcher MCP credentials (rlu-ghl). Keep this file private.
GHL_API_KEY=pit-your-private-integration-token
GHL_LOCATION_ID=your_location_id
GHL_API_VERSION=2023-02-21
ENVEOF
  chmod 600 "$RLU_HOME/.env" 2>/dev/null || true
  warn "Created $RLU_HOME/.env — edit it with your GHL_API_KEY (pit-…) and GHL_LOCATION_ID."
else
  ok "Found existing $RLU_HOME/.env"
fi

# --- browser for Tier 3 (optional) -------------------------------------------
say "Installing Chromium for Tier 3 (browser) — optional, skip with RLU_GHL_NO_BROWSER=1"
if [ "${RLU_GHL_NO_BROWSER:-0}" != "1" ]; then
  npx playwright install chromium || warn "Chromium install failed — Tier 3 will be unavailable until you run: npx playwright install chromium"
fi

echo
ok "Rocket Launcher MCP installed."
echo "Next steps:"
echo "  1) Edit $RLU_HOME/.env with your Private Integration Token + Location ID"
echo "  2) rlu-ghl auth status        # confirm Tier 1 is ready"
echo "  3) rlu-ghl auth login         # (optional) activate Tier 2/3 from your browser session"
echo "  4) rlu-ghl tools list -s contact"
