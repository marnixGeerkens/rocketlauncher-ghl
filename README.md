<div align="center">

# Rocket Launcher MCP (`rlu-ghl`)

**Run your whole GoHighLevel account from one command line, from Claude Code, or from any AI app.**
Free and open source. Built for people who use GoHighLevel, not for developers.

[![License: GoHighLevel MCP Server Community License](https://img.shields.io/badge/license-community%20(free)-blue)](LICENSE)
[![Node 20+](https://img.shields.io/badge/node-%E2%89%A520-brightgreen)](https://nodejs.org/en/download)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)](docs/INSTALL.md)
[![MCP](https://img.shields.io/badge/MCP-server-8A2BE2)](docs/INSTALL.md#claude-code)

<img src="docs/media/demo.gif" alt="Terminal demo: rlu-ghl --help, auth status, kit import dry run" width="760">

</div>

GoHighLevel's public API cannot create workflows, build funnels or set up AI agents. `rlu-ghl` can: it uses the
official API when there is one and falls back to the same internal API and browser your own login uses. One tool, three
ways to use it: a **CLI**, an **MCP server** (for Claude Code, Cursor, Codex) and a **Claude Code skill**.
Everything runs on your computer with your own credentials. Nothing is sent anywhere except to GoHighLevel.

> **No GoHighLevel account yet?** [Start the 30-day trial](https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher) (partner link)

## What you can do

| Goal | Command |
|---|---|
| See if you are connected | `rlu-ghl auth status` |
| Search contacts, pipelines, calendars (1,200+ official API tools) | `rlu-ghl call search_contacts '{"limit":5}'` |
| Preview any change before it happens | `rlu-ghl call create_contact '{"firstName":"Ada"}' --dry-run` |
| Import **176 workflows, 17 funnels, 25 AI agents, 19 voice agents, 66 AI-built sites** into your account | `rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master` |
| Build a workflow from a sentence | `rlu-ghl workflow build-ai "text new leads within 5 minutes" --dry-run` |
| List your AI agents | `rlu-ghl super-agent list` |
| Find leads and push them to your CRM | `rlu-ghl leads search "dentist" --where "Antwerp" --max 25` |
| Rebuild any website as a GoHighLevel site | `rlu-ghl rebuild extract https://example.com` |
| Ask Claude in plain language | "How many contacts did I get this week?" (with the plugin or MCP server) |

Every write is blocked until you say `--yes`, and everything big starts as a dry run. See [how it works](docs/HOW-IT-WORKS.md#safety-model).

## Quickstart (about 10 minutes)

**1. Install.** You need [Node.js 20+](https://nodejs.org/en/download) and [git](https://git-scm.com/downloads), then:

```powershell
# Windows PowerShell
irm https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.ps1 | iex
```

```bash
# macOS / Linux / Git Bash
curl -fsSL https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.sh | bash
```

**2. Add your credentials.** In GoHighLevel: **Settings, Private Integrations, Create new Integration**, tick the scopes,
copy the `pit-...` token. Your **Location ID** is under **Settings, Business Profile**. Put both in
`~/.rlu-ghl/.env`:

```ini
GHL_API_KEY=pit-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
GHL_LOCATION_ID=yourLocationId
```

Step by step with the exact clicks: [docs/INSTALL.md](docs/INSTALL.md#3-get-your-credentials).

**3. Check it.** Open a new terminal:

```bash
rlu-ghl auth status
```

![auth status](docs/media/auth-status.png)

`Tier 1 ... ready` means you are connected. Next: [your first 10 commands](docs/GETTING-STARTED.md).
For workflows, funnels and AI agents run `rlu-ghl auth login` once (opens a browser, [details](docs/INSTALL.md#optional-tier-2-and-3-login)).

## Use it with Claude Code, Cursor or Codex

```text
/plugin marketplace add marnixGeerkens/rocketlauncher-ghl
/plugin install rlu-ghl@rocketlauncher
```

```bash
claude mcp add --scope user rlu-ghl -- node ~/rocketlauncher-mcp/dist/server.js
```

Cursor and Codex snippets: [docs/INSTALL.md](docs/INSTALL.md#claude-code).

## The Master Kit

The free RocketLauncher Master Kit is a complete GoHighLevel setup as plain JSON files. It does not rely on a snapshot
share link, so it keeps working. One command previews it, one command builds it in your account.

![Workflows imported from the Master Kit](docs/media/ghl-workflows.png)

Step by step, with what needs manual work afterwards: [docs/MASTER-KIT.md](docs/MASTER-KIT.md).

## The 3-tier engine

```mermaid
flowchart LR
  A["CLI / MCP / Claude skill"] --> D{{"Dispatcher + safety gate"}}
  D --> T1["Tier 1: official API<br/>your token"]
  D --> T2["Tier 2: internal app API<br/>your session"]
  D --> T3["Tier 3: browser<br/>Playwright"]
```

Tier 1 is the documented API (stable). Tier 2 and 3 unlock what the API refuses (workflow create/edit, funnel builder,
agents) using your own logged-in session. They are undocumented and can break when GoHighLevel changes its app: use them
on your own account, at your own risk. The CLI always tells you which tier served a call.
More: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md).

## Documentation

| | |
|---|---|
| [INSTALL](docs/INSTALL.md) | Windows, macOS, Linux, Claude Code plugin, MCP for Cursor/Codex, top 13 errors |
| [GETTING-STARTED](docs/GETTING-STARTED.md) | Your first 10 commands |
| [MASTER-KIT](docs/MASTER-KIT.md) | What is inside and how to import it |
| [COMMANDS](docs/COMMANDS.md) | Every command group, generated from the CLI |
| [HOW-IT-WORKS](docs/HOW-IT-WORKS.md) | Tiers, safety model, diagram |
| [FAQ](docs/FAQ.md) | Is it free, safe, allowed? |
| [Lead Miner](docs/LEADMINER.md) | Generate and push leads |
| [All docs](docs/README.md) | Everything else |

## Community and links

- Join the community: [RocketLauncher University on Skool](https://www.skool.com/rocketlauncher-university)
- Website: [rocketlauncher.ai](https://rocketlauncher.ai)
- Bugs and ideas: [GitHub issues](https://github.com/marnixGeerkens/rocketlauncher-ghl/issues/new/choose)
- Security: [SECURITY.md](SECURITY.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Changes: [CHANGELOG.md](CHANGELOG.md)

## License and attribution

Rocket Launcher MCP is a free, open-source extension of an upstream GoHighLevel MCP server. The Tier-1 surface is derived
from [BusyBee3333/Go-High-Level-MCP-2026-Complete](https://github.com/BusyBee3333/Go-High-Level-MCP-2026-Complete)
(lineage: [mastanley13/GoHighLevel-MCP](https://github.com/mastanley13/GoHighLevel-MCP)), (c) 2024 StrategixAI LLC,
under the **GoHighLevel MCP Server Community License**: see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). It permits free
use, modification and free redistribution with attribution, and prohibits commercial resale. Tiers 2 and 3 are original
code. The upstream README is preserved at [`docs/internal/README.upstream.md`](docs/internal/README.upstream.md).
Not affiliated with or endorsed by GoHighLevel.
