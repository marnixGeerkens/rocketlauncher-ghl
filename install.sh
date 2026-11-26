#!/usr/bin/env bash
# Rocket Launcher MCP (rlu-ghl) installer - macOS / Linux / Windows (Git Bash).
#
#   curl -fsSL https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.sh | bash
#   or, from a clone:  bash install.sh
#
# Env: RLU_GHL_DIR (install folder, default ~/rocketlauncher-mcp), RLU_GHL_REPO (git url),
#      RLU_GHL_NO_BROWSER=1 (skip the Chromium download; Tier 2/3 login needs it later).
set -euo pipefail

REPO_URL="${RLU_GHL_REPO:-https://github.com/marnixGeerkens/rocketlauncher-ghl.git}"
INSTALL_DIR="${RLU_GHL_DIR:-$HOME/rocketlauncher-mcp}"
RLU_HOME="$HOME/.rlu-ghl"

say()  { printf '\033[1;36m>\033[0m %s\n' "$1"; }
ok()   { printf '\033[1;32mOK\033[0m %s\n' "$1"; }
warn() { printf '\033[1;33m!\033[0m %s\n' "$1"; }
die()  { printf '\033[1;31mERROR: %s\033[0m\n' "$1" >&2; exit 1; }

# --- prerequisites -----------------------------------------------------------
command -v node >/dev/null 2>&1 || die "Node.js 20+ is required. Download the LTS installer: https://nodejs.org/en/download"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || die "Node.js 20+ required (found $(node -v)). Download: https://nodejs.org/en/download"
command -v npm >/dev/null 2>&1 || die "npm not found (it ships with Node.js). Reinstall Node: https://nodejs.org/en/download"
command -v git >/dev/null 2>&1 || die "git is required. Download: https://git-scm.com/downloads"
ok "Node $(node -v) and git found"

# --- fetch / update ----------------------------------------------------------
if [ -f "./package.json" ] && grep -q '"name": "rlu-ghl"' ./package.json 2>/dev/null; then
  say "Installing from the current folder"
  INSTALL_DIR="$(pwd)"
elif [ -d "$INSTALL_DIR/.git" ]; then
  say "Updating existing install in $INSTALL_DIR"
  git -C "$INSTALL_DIR" pull --ff-only
else
  say "Cloning $REPO_URL to $INSTALL_DIR"
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi
cd "$INSTALL_DIR"

# --- build -------------------------------------------------------------------
say "Installing dependencies (1-3 minutes)"
npm ci --no-audit --no-fund
say "Building"
npm run build
ok "Built rlu-ghl"

# --- put the rlu-ghl command on PATH -----------------------------------------
say "Linking the rlu-ghl command"
if ! npm link >/dev/null 2>&1; then
  # Typical on macOS/Linux when the global npm folder needs sudo: use a user-level symlink instead.
  mkdir -p "$HOME/.local/bin"
  chmod +x "$INSTALL_DIR/bin/rlu-ghl.mjs"
  ln -sf "$INSTALL_DIR/bin/rlu-ghl.mjs" "$HOME/.local/bin/rlu-ghl"
  warn "npm link failed; created $HOME/.local/bin/rlu-ghl instead"
fi
if ! command -v rlu-ghl >/dev/null 2>&1; then
  warn "'rlu-ghl' is not on your PATH yet. Open a NEW terminal. If it still fails, add this line to ~/.bashrc or ~/.zshrc:"
  echo "    export PATH=\"\$HOME/.local/bin:\$PATH\""
fi

# --- config scaffold ---------------------------------------------------------
mkdir -p "$RLU_HOME/sessions"
chmod 700 "$RLU_HOME" 2>/dev/null || true
printf '%s\n' "$INSTALL_DIR" > "$RLU_HOME/install-dir"   # lets the Claude Code plugin find this install
if [ ! -f "$RLU_HOME/.env" ]; then
  cat > "$RLU_HOME/.env" <<'ENVEOF'
# Rocket Launcher MCP credentials. Keep this file private, never commit it.
# Guide: docs/INSTALL.md ("Get your credentials")
GHL_API_KEY=pit-paste-your-private-integration-token-here
GHL_LOCATION_ID=paste-your-location-id-here
ENVEOF
  chmod 600 "$RLU_HOME/.env" 2>/dev/null || true
  warn "Created $RLU_HOME/.env - open it and paste your token and Location ID."
else
  ok "Found existing $RLU_HOME/.env (left untouched)"
fi

# --- browser for Tier 2/3 login (optional) -----------------------------------
if [ "${RLU_GHL_NO_BROWSER:-0}" != "1" ]; then
  say "Downloading Chromium for 'rlu-ghl auth login' (Tier 2/3, about 150 MB; skip with RLU_GHL_NO_BROWSER=1)"
  npx playwright install chromium || warn "Chromium download failed. Run later: npx playwright install chromium"
fi

# --- Claude Code: register the MCP server (optional) -------------------------
if command -v claude >/dev/null 2>&1; then
  say "Claude Code found: registering the MCP server (user scope)"
  claude mcp add --scope user rlu-ghl -- node "$INSTALL_DIR/dist/server.js" >/dev/null 2>&1 \
    && ok "Added MCP server 'rlu-ghl' to Claude Code" \
    || warn "Could not add the MCP server (maybe already added). See docs/INSTALL.md"
fi

echo
ok "Rocket Launcher MCP installed in $INSTALL_DIR"
echo "Next:"
echo "  1) Put your token + Location ID in $RLU_HOME/.env   (how: docs/INSTALL.md)"
echo "  2) rlu-ghl auth status"
echo "  3) rlu-ghl tools list -s contact"
