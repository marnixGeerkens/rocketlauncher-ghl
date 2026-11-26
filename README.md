<div align="center">

<img src="docs/media/hero.png" alt="Welcome to the future. Control everything in HighLevel, programmatically. Free and open source." width="100%">

# Control everything in HighLevel from your terminal

**`rlu-ghl` is a free, open-source CLI, MCP server and Claude Code skill for HighLevel (GoHighLevel).**
Build workflows, funnels, AI agents and websites with commands. Let your AI agent run the account.

[![License: community (free)](https://img.shields.io/badge/license-community%20(free)-blue)](LICENSE)
[![Node 20+](https://img.shields.io/badge/node-%E2%89%A520-brightgreen)](https://nodejs.org/en/download)
[![MCP server](https://img.shields.io/badge/MCP-server-8A2BE2)](docs/INSTALL.md#claude-code)
[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d97757)](#claude-code-plugin)
[![GitHub stars](https://img.shields.io/github/stars/marnixGeerkens/rocketlauncher-ghl?style=flat&logo=github)](https://github.com/marnixGeerkens/rocketlauncher-ghl/stargazers)
[![Up to date with HighLevel, November 2026](https://img.shields.io/badge/HighLevel%20API-up%20to%20date%20Nov%202026-ff7a3d)](docs/WHATS-NEW-HIGHLEVEL.md)

<a href="https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher"><img src="https://img.shields.io/badge/Start%20your%20free%2030--day%20HighLevel%20trial%20%E2%86%92-ff7a3d?style=for-the-badge" alt="Start your free 30-day HighLevel trial"></a>
<br><sub>(partner link)</sub>

</div>

## What you can do

Every picture below is a real HighLevel screen or real terminal output.

<table>
<tr>
<td width="50%" valign="top"><img src="docs/media/gallery/workflows.png" alt="Workflows list in HighLevel"><br><b>Build and publish workflows</b><br>The public API is still a per-account beta. This creates, edits and publishes today.<br><code>rlu-ghl workflow inject @flow.json</code></td>
<td width="50%" valign="top"><img src="docs/media/gallery/kit.png" alt="Master Kit import preview"><br><b>Import a whole agency setup</b><br>The free Master Kit in one command, previewed first.<br><code>rlu-ghl kit import --loc &lt;locationId&gt; --from kits/rocketlauncher-master</code></td>
</tr>
<tr>
<td valign="top"><img src="docs/media/gallery/funnels.png" alt="A website injected into a funnel page"><br><b>Inject full websites into funnels</b><br>Complete pages, not blank templates.<br><code>rlu-ghl kit import --only funnels --yes --confirm</code></td>
<td valign="top"><img src="docs/media/gallery/agents.png" alt="Agent Studio with Super Agents"><br><b>Create Super Agents from a sentence</b><br>Built, wired to the CRM and published.<br><code>rlu-ghl super-agent build "reply to new leads within a minute"</code></td>
</tr>
<tr>
<td valign="top"><img src="docs/media/gallery/voice.png" alt="Voice AI agent list"><br><b>Voice AI agents</b><br>List, inspect and embed phone agents.<br><code>rlu-ghl voice-ai list</code></td>
<td valign="top"><img src="docs/media/gallery/studio.png" alt="AI Studio site and project list"><br><b>Generate and edit AI Studio sites</b><br>Prompt, iterate, pull the source, push your edits.<br><code>rlu-ghl studio create "a landing page for a dental clinic"</code></td>
</tr>
<tr>
<td valign="top"><img src="docs/media/gallery/courses.png" alt="Course products in HighLevel memberships"><br><b>Courses and memberships</b><br>Products, modules and lessons, as files.<br><code>rlu-ghl kit import --only courses --yes --confirm</code></td>
<td valign="top"><img src="docs/media/gallery/leads.png" alt="Lead Miner commands"><br><b>Google Maps leads into your CRM</b><br>Search, push, tag, email and enrol in one pipeline.<br><code>rlu-ghl leads search "dentist" --where "Antwerp" --max 25</code></td>
</tr>
<tr>
<td valign="top"><img src="docs/media/gallery/claude.png" alt="Claude Code running rlu-ghl"><br><b>Run it from Claude Code, Codex or Cursor</b><br>Your AI agent gets every command through MCP.<br><code>claude mcp add --scope user rlu-ghl -- node ~/rocketlauncher-mcp/dist/server.js</code></td>
<td valign="top"><img src="docs/media/gallery/dryrun.png" alt="Dry-run preview of a write"><br><b>Safe by default</b><br>Writes are blocked until you add <code>--yes</code>.<br><code>rlu-ghl call create_contact '{"firstName":"Ada"}' --dry-run</code></td>
</tr>
</table>

## Why this is so powerful

- **It builds what the official API cannot.** HighLevel's public Workflows API is still a per-account beta. `rlu-ghl` builds and publishes workflows today, from a JSON file or from a sentence (`workflow build-ai`). The builder knows 72 native actions, 73 premium and app actions and 56 triggers (`rlu-ghl workflow catalog`).
- **One command, a finished account.** The free Master Kit holds 176 workflows, 17 funnels, 25 Super Agents, 19 Voice AI agents, 66 AI Studio sites, 2 courses, 13 pipelines and 62 custom fields.
- **Your AI agent can run HighLevel.** 1,223 MCP tools (full profile, or a small curated one) for Claude Code, Cursor and Codex, plus a Claude Code skill. 925 official endpoints are wrapped.
- **It keeps working when HighLevel changes.** Three tiers: the official API, then the internal app API, then a real browser. The CLI tells you which tier served each call. API v3 is pinned per call.
- **Nothing happens by accident.** Every write needs `--yes`, big jobs start as a dry run, deletes need `--force`.
- **Up to date.** See [what HighLevel shipped in late 2026 and how it is covered](docs/WHATS-NEW-HIGHLEVEL.md).

## Install in 60 seconds

You need [Node.js 20+](https://nodejs.org/en/download) and [git](https://git-scm.com/downloads).

> **No HighLevel account yet?** [Start your free 30-day trial](https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher) then come back.

### Claude Code plugin

```text
/plugin marketplace add marnixGeerkens/rocketlauncher-ghl
/plugin install rlu-ghl@rocketlauncher
```

### Windows

```powershell
irm https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.ps1 | iex
```

### macOS and Linux

```bash
curl -fsSL https://raw.githubusercontent.com/marnixGeerkens/rocketlauncher-ghl/main/install.sh | bash
```

Then add your credentials. In HighLevel: **Settings, Private Integrations, Create new Integration**, tick the scopes, copy
the `pit-...` token. Your **Location ID** is under **Settings, Business Profile**. Put both in `~/.rlu-ghl/.env`:

```ini
GHL_API_KEY=pit-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
GHL_LOCATION_ID=yourLocationId
```

Check it with `rlu-ghl auth status`; `Tier 1 ... ready` means you are connected.

![auth status](docs/media/auth-status.png)

For workflows, funnels and AI agents run `rlu-ghl auth login` once (opens a browser,
[details](docs/INSTALL.md#optional-tier-2-and-3-login)). Step by step with the exact clicks: [docs/INSTALL.md](docs/INSTALL.md).
Cursor and Codex snippets are there too. Next: [your first 10 commands](docs/GETTING-STARTED.md).

## Why it is different

| | HighLevel public API | Official HighLevel MCP | **rlu-ghl** |
|---|---|---|---|
| Read contacts, pipelines, calendars | Yes | Yes | Yes |
| Create and publish workflows | Beta, per account | Only what the public API offers | **Yes** (own engine, official API when open) |
| Build funnels and websites | Read pages | Public API operations only | **Yes** |
| Create Super Agents (Agent Studio) | No | No | **Yes** |
| AI Studio sites from the terminal | No | No | **Yes** |
| One-command kit import | No | No | **Yes** |
| Dry run before every write | No | Permission prompts | **Yes** |
| Cost | Free | Free | **Free, open source** |

The official MCP exposes 4 tools over 717 operations; rlu-ghl exposes 1,223 tools. Use both if you like:
[comparison](docs/WHATS-NEW-HIGHLEVEL.md#official-highlevel-mcp-versus-this-one).

## The free Master Kit

A complete HighLevel setup as plain JSON files. It does not rely on a snapshot share link, so it keeps working.
Preview it, then build it in your account.

| Asset | Count |
|---|---|
| Workflows (in 26 folders) | 176 |
| Funnels and websites | 17 |
| Super Agents | 25 |
| Voice AI agents | 19 |
| AI Studio sites | 66 |
| Pipelines | 13 |
| Custom fields | 62 |

Try it in a test sub-account first. Step by step: [docs/MASTER-KIT.md](docs/MASTER-KIT.md).

## The 3-tier engine

```mermaid
flowchart LR
  A["CLI / MCP / Claude skill"] --> D{{"Dispatcher + safety gate"}}
  D --> T1["Tier 1: official API<br/>your token"]
  D --> T2["Tier 2: internal app API<br/>your session"]
  D --> T3["Tier 3: browser<br/>Playwright"]
```

Tier 1 is the documented API (stable). Tier 2 and 3 unlock what the API refuses (workflow create/edit, funnel builder,
agents) using your own logged-in session. They are undocumented and can break when HighLevel changes its app: use them
on your own account, at your own risk. More: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md).

## Join the community

- Learn it with others: [RocketLauncher University on Skool](https://www.skool.com/rocketlauncher-university)
- Website: [rocketlauncher.ai](https://rocketlauncher.ai)
- Bugs and ideas: [GitHub issues](https://github.com/marnixGeerkens/rocketlauncher-ghl/issues/new/choose)

## Documentation

| | |
|---|---|
| [INSTALL](docs/INSTALL.md) | Windows, macOS, Linux, Claude Code plugin, MCP for Cursor/Codex, top 13 errors |
| [GETTING-STARTED](docs/GETTING-STARTED.md) | Your first 10 commands |
| [MASTER-KIT](docs/MASTER-KIT.md) | What is inside and how to import it |
| [COMMANDS](docs/COMMANDS.md) | Every command group, generated from the CLI |
| [WHATS-NEW-HIGHLEVEL](docs/WHATS-NEW-HIGHLEVEL.md) | HighLevel updates, late 2026, and how they are covered |
| [HOW-IT-WORKS](docs/HOW-IT-WORKS.md) | Tiers, safety model, diagram |
| [FAQ](docs/FAQ.md) | Is it free, safe, allowed? |
| [Lead Miner](docs/LEADMINER.md) | Generate and push leads |
| [All docs](docs/README.md) | Everything else |

Security: [SECURITY.md](SECURITY.md). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). Changes: [CHANGELOG.md](CHANGELOG.md).

<div align="center">

**New to HighLevel?** <a href="https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher"><img src="https://img.shields.io/badge/Start%20your%20free%2030--day%20HighLevel%20trial%20%E2%86%92-ff7a3d?style=for-the-badge" alt="Start your free 30-day HighLevel trial"></a>

</div>

## License and attribution

Rocket Launcher MCP is a free, open-source extension of an upstream GoHighLevel MCP server. The Tier-1 surface is derived
from [BusyBee3333/Go-High-Level-MCP-2026-Complete](https://github.com/BusyBee3333/Go-High-Level-MCP-2026-Complete)
(lineage: [mastanley13/GoHighLevel-MCP](https://github.com/mastanley13/GoHighLevel-MCP)), (c) 2024 StrategixAI LLC,
under the **GoHighLevel MCP Server Community License**: see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). It permits free
use, modification and free redistribution with attribution, and prohibits commercial resale. Tiers 2 and 3 are original
code. The upstream README is preserved at [`docs/internal/README.upstream.md`](docs/internal/README.upstream.md).
Not affiliated with or endorsed by GoHighLevel.
