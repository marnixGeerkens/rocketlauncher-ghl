# Install guide

From zero to your first working command in about 10 minutes. Works on Windows, macOS and Linux.

1. [Install the two prerequisites](#1-prerequisites) (Node.js and git)
2. [Run the installer](#2-run-the-installer)
3. [Get your credentials](#3-get-your-credentials) (token and Location ID from GoHighLevel)
4. [Check it works](#4-check-it-works)
5. Optional: [Claude Code](#claude-code), [Cursor](#cursor), [Codex](#codex), [Tier 2/3 login](#optional-tier-2-and-3-login)

If something goes wrong, jump to [Troubleshooting](#troubleshooting).

> **Step 0: no HighLevel account yet?** [Start the free 30-day trial](https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher) (partner link), then continue below.

## 1. Prerequisites

| You need | Version | Download |
|---|---|---|
| Node.js | 20 or newer (the LTS download is fine) | https://nodejs.org/en/download |
| git | any recent version | https://git-scm.com/downloads |

Check them in a terminal:

```bash
node -v    # must print v20.x or higher
git --version
```

Which terminal? Windows: **PowerShell** (press Start, type `powershell`). macOS: **Terminal**. Linux: any terminal.
After installing Node or git, close the terminal and open a new one.

## 2. Run the installer

The installer downloads the project to `~/rocketlauncher-mcp` (on Windows `C:\Users\<you>\rocketlauncher-mcp`),
installs and builds it, puts the `rlu-ghl` command on your PATH and creates your credentials file.

**Windows (PowerShell):**

```powershell
irm https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.ps1 | iex
```

**macOS / Linux (or Git Bash on Windows):**

```bash
curl -fsSL https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.sh | bash
```

**Prefer to see the code first?** Clone it and run the script yourself:

```bash
git clone https://github.com/marnixGeerkens/rocketlauncher-ghl.git
cd rocketlauncher-ghl
bash install.sh                                                   # macOS / Linux / Git Bash
powershell -ExecutionPolicy Bypass -File install.ps1              # Windows PowerShell
```

It takes 2 to 4 minutes (most of it is `npm ci`). When it ends you see `OK Rocket Launcher MCP installed`.
Open a **new terminal** afterwards so the `rlu-ghl` command is found.

Useful installer options (set before running): `RLU_GHL_NO_BROWSER=1` skips the 150 MB Chromium download (you need it
later only for `rlu-ghl auth login`), `RLU_GHL_DIR=/some/folder` changes the install folder.

Update later by running the same installer command again (it does a `git pull` and rebuilds).

## 3. Get your credentials

You need two values from your own GoHighLevel account. Nothing is sent anywhere except to GoHighLevel.

### a) Create a Private Integration Token

1. Log in to GoHighLevel and **open the sub-account (location)** you want to control.
2. Click **Settings** (bottom left), then **Private Integrations**.
   Not visible? Go to **Settings, Labs** and switch **Private Integrations** on, then reload.
3. Click **Create new Integration**. Name it `rlu-ghl`.
4. On the scopes step, tick the scopes you want to allow.
   - Quick test: `contacts.readonly` and `locations.readonly` are enough for `rlu-ghl auth status`.
   - Everything: tick all scopes. Each command lists the scope it needs in `rlu-ghl <group> <command> --help`
     (see [COMMANDS.md](COMMANDS.md)). You can edit the scopes of the integration at any time.
5. Click **Create** and **copy the token** (it starts with `pit-`). GoHighLevel shows it only once.

### b) Find your Location ID

In the same sub-account: **Settings, Business Profile**. The **Location ID** is shown there with a copy button.
It is also the long code in the browser address bar after `/location/`.

### c) Put both in your credentials file

The installer created `~/.rlu-ghl/.env` (Windows: `C:\Users\<you>\.rlu-ghl\.env`). Open it in any text editor:

```ini
GHL_API_KEY=pit-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
GHL_LOCATION_ID=yourLocationIdHere
```

Quickest way to open it: Windows `notepad $HOME\.rlu-ghl\.env`, macOS `open -e ~/.rlu-ghl/.env`, Linux `nano ~/.rlu-ghl/.env`.

Rules: no quotes, no spaces around `=`, never share or commit this file.
`GHL_LOCATION_ID` is required, there is no default (so you can never write to the wrong account by accident).
Do not change `GHL_API_VERSION` unless HighLevel announces a new one: it is the HTTP `Version` header
(for example `GHL_API_VERSION=2023-02-21`), not the project year.

Agency owner? For agency-level commands (create sub-accounts, snapshots) add a second token created in the
**agency** Settings, Private Integrations, as `GHL_AGENCY_API_KEY=pit-...`.

## 4. Check it works

```bash
rlu-ghl auth status
```

You want to see `Tier 1 (public api) : ready`:

![auth status output](media/auth-status.png)

Then try a real command:

```bash
rlu-ghl tools list -s contact
rlu-ghl call search_contacts '{"limit":3}'
```

On Windows PowerShell, JSON quoting is different. Use single quotes outside and escape the inner quotes, or save the JSON to a
file: `rlu-ghl call search_contacts '{\"limit\":3}'`. If it fights you, use Git Bash.

Next: [GETTING-STARTED.md](GETTING-STARTED.md).

## Optional: Tier 2 and 3 login

Workflows, funnels, AI agents, courses, the Master Kit and more use GoHighLevel's internal app API with **your own
logged-in browser session**. Log in once:

```bash
rlu-ghl auth login
```

A Chromium window opens, you sign in to GoHighLevel like normal (including 2FA), and the session is saved under
`~/.rlu-ghl/sessions/default/`. Then `rlu-ghl auth status` shows `Tier 2 (internal) : ready`. Sessions expire after a
while: run `rlu-ghl auth refresh` (headless) or `rlu-ghl auth login` again. Details: [HOW-IT-WORKS.md](HOW-IT-WORKS.md).

## Claude Code

Two parts, you can use either or both.

**A. The skill (teaches Claude when and how to drive `rlu-ghl`)**, as a plugin. In Claude Code:

```text
/plugin marketplace add marnixGeerkens/rocketlauncher-ghl
/plugin install rlu-ghl@rocketlauncher
```

Then just ask: "list my GoHighLevel pipelines" or "how many contacts do I have?". The skill calls the `rlu-ghl` CLI,
so step 2 (the installer) must be done first. Claude finds your install automatically through
`~/.rlu-ghl/install-dir`.

**B. The MCP server** (exposes tools directly). The installer already ran this for you if the `claude` command exists.
To do it by hand:

```bash
claude mcp add --scope user rlu-ghl -- node ~/rocketlauncher-mcp/dist/server.js
claude mcp list        # rlu-ghl should say Connected
```

On Windows use the full path, for example
`claude mcp add --scope user rlu-ghl -- node C:\Users\you\rocketlauncher-mcp\dist\server.js`.
The server reads your token from `~/.rlu-ghl/.env`; you do not paste it anywhere else.

By default the server offers about 1,200 tools, which is a lot of context. For everyday use pick a smaller set:

```bash
claude mcp add --scope user rlu-ghl -e GHL_TOOL_PROFILE=curated -- node ~/rocketlauncher-mcp/dist/server.js   # 43 tools
```

(`meta` gives a handful of search/describe/execute tools over everything.) Profiles: [TOOL-PROFILES.md](TOOL-PROFILES.md).

## Cursor

Add to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project). Use the absolute path to your install:

```json
{
  "mcpServers": {
    "rlu-ghl": {
      "command": "node",
      "args": ["/Users/you/rocketlauncher-mcp/dist/server.js"],
      "env": { "GHL_TOOL_PROFILE": "curated" }
    }
  }
}
```

Windows path example: `"C:\\Users\\you\\rocketlauncher-mcp\\dist\\server.js"` (double backslashes in JSON).
Restart Cursor, then check **Settings, MCP** shows `rlu-ghl` as running. `npm run configure:cursor` (inside the install
folder) prints a ready-made snippet with your real path.

## Codex

```bash
codex mcp add rlu-ghl --env GHL_TOOL_PROFILE=curated -- node ~/rocketlauncher-mcp/dist/server.js
```

or edit `~/.codex/config.toml`:

```toml
[mcp_servers.rlu-ghl]
command = "node"
args = ["/Users/you/rocketlauncher-mcp/dist/server.js"]
env = { GHL_TOOL_PROFILE = "curated" }
```

`npm run configure:codex` prints the same with your real path. Codex can also just run the CLI in its shell:
`rlu-ghl auth status`.

## All settings

Read from the shell, then `~/.rlu-ghl/.env`.

| Key | Required | Meaning |
|---|---|---|
| `GHL_API_KEY` | yes | Private Integration Token (`pit-...`) of your sub-account |
| `GHL_LOCATION_ID` | yes | Your sub-account's Location ID (no default) |
| `GHL_AGENCY_API_KEY` | no | Agency-level token for agency commands |
| `GHL_API_VERSION` | no | HTTP `Version` header, default `2021-07-28` (it is not the project year; never set it to `2026`). Example: `GHL_API_VERSION=2023-02-21` |
| `GHL_TOOL_PROFILE` | no | MCP only: `curated`, `stable`, `full` (default), `meta` |
| `RLU_TEST_LOCATION` | no | Sandbox: writes to any other location need `--confirm` |
| `RLU_NOTIFY_TO` | no | Default recipient for `rlu-ghl notify` |
| `LEADMINER_ORIGIN` | no | Lead Miner app origin |

## Troubleshooting

| # | You see | Fix |
|---|---|---|
| 1 | `'node' is not recognized` / `node: command not found` | Install Node.js from https://nodejs.org/en/download, then open a **new** terminal. |
| 2 | `Node.js 20+ required (found v18...)` | Install the current LTS from https://nodejs.org/en/download. With nvm: `nvm install 22 && nvm use 22`. |
| 3 | `'rlu-ghl' is not recognized` / `rlu-ghl: command not found` after the installer | Open a new terminal. Still failing: run it directly with `node ~/rocketlauncher-mcp/bin/rlu-ghl.mjs auth status`, and add npm's global folder (`npm prefix -g`) to your PATH (on macOS/Linux the installer also tries `~/.local/bin`: add `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` or `~/.bashrc`). |
| 4 | `EACCES: permission denied` during `npm link` | Do not use sudo. The installer falls back to a symlink in `~/.local/bin`. Or fix npm's prefix: `npm config set prefix ~/.npm-global` and add `~/.npm-global/bin` to PATH. |
| 5 | PowerShell: `running scripts is disabled on this system` | Use the `irm ... \| iex` one-liner, or `powershell -ExecutionPolicy Bypass -File install.ps1`. |
| 6 | `GHL_LOCATION_ID is not set (required - no default)` | Fill in `~/.rlu-ghl/.env` (step 3). Make sure the file is named `.env`, not `.env.txt`. |
| 7 | `401 Invalid Private Integration token` | The token is wrong, was revoked or still has the placeholder text. Create a new one (step 3a) and paste the full `pit-...` value, no quotes or spaces. |
| 8 | `403` / `The token is not authorized for this scope` | Edit your Private Integration in GoHighLevel and tick the scope named in the command's `--help`, then retry (no new token needed). |
| 9 | `Tier 2 (internal) : no session token` | Run `rlu-ghl auth login` and sign in. If the browser does not open: `npx playwright install chromium`. Expired later: `rlu-ghl auth refresh` or login again. |
| 10 | `build output missing` | The build did not finish. In the install folder run `npm ci && npm run build`. |
| 11 | Claude Code / Cursor shows no `rlu-ghl` tools | Use the absolute path to `dist/server.js`, make sure `npm run build` passed, restart the app, then `claude mcp list`. |
| 12 | `429` / `rate limit` | GoHighLevel allows about 100 requests per 10 seconds. The CLI backs off by itself; wait a minute and retry. |
| 13 | A write is refused: `BLOCKED: ... mutates data` | That is the safety gate working. Add `--dry-run` to preview or `--yes` to execute. See [HOW-IT-WORKS.md](HOW-IT-WORKS.md#safety-model). |

Still stuck? Run `rlu-ghl auth status` and paste the output (tokens are already redacted) in an
[issue](https://github.com/marnixGeerkens/rocketlauncher-ghl/issues) or ask in the
[Skool community](https://www.skool.com/rocketlauncher-university).

## Uninstall

Delete the install folder (`~/rocketlauncher-mcp`), run `npm unlink -g rlu-ghl`, remove the MCP entry
(`claude mcp remove rlu-ghl`) and delete `~/.rlu-ghl/` if you also want your saved credentials and sessions gone.
