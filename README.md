# Rocket Launcher MCP (`rlu-ghl`)

**Control your own GoHighLevel account from the terminal, from Claude Code, or from any MCP client.**
A 3-tier engine that does what a human can do in the GHL UI, exposed as a **CLI + MCP server +
Claude Code skill** from one TypeScript codebase. Free and open source.

You run `rlu-ghl` against **your own** GoHighLevel account with **your own** credentials.
Nothing is sent anywhere except to GoHighLevel.

> **No GoHighLevel account yet?** Start a free trial: [30-day free GoHighLevel trial](https://www.gohighlevel.com/highlevel-bootcamp?fp_ref=rocketlauncher) (partner link)

---

## Install

macOS, Linux, or Windows (Git Bash). Needs Node 20+ and git.

```bash
git clone https://github.com/rocketlauncher-university/rocketlauncher-ghl.git && cd rocketlauncher-ghl && bash install.sh
```

The installer checks Node, installs dependencies, builds, links the `rlu-ghl` command, creates
`~/.rlu-ghl/.env` (chmod 600) and installs Chromium for Tier 3 (skip with `RLU_GHL_NO_BROWSER=1`).

## Quickstart

1. In GoHighLevel: **Settings -> Private Integrations -> Create** a token (give it the scopes you need).
2. Put it in `~/.rlu-ghl/.env`:

```ini
GHL_API_KEY=pit-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
GHL_LOCATION_ID=your-location-id       # required, there is no default
```

3. Check it:

```bash
rlu-ghl auth status                       # which tiers are ready (tokens are redacted)
rlu-ghl tools list -s contact             # discover tools
rlu-ghl call search_contacts '{"limit":5}'
```

For Tier 2/3 (workflows, funnel builder, anything with no public API) log in once from your own
browser session:

```bash
rlu-ghl auth login          # headful login, harvests the session into ~/.rlu-ghl/sessions/
rlu-ghl call list_workflows # now served by Tier 2
```

## The 3-tier engine

One capability = one typed function. The CLI, the MCP server and the Claude Code skill all wrap
the same functions. The dispatcher tries the preferred tier, falls through on unsupported/4xx,
**reports which tier served each call**, honors `--tier`, and never writes without the safe-mode gate.

| Tier | Surface | Unlocks |
|---|---|---|
| **1** | Public v2 API (`services.leadconnectorhq.com`) | Hundreds of supported, rate-limited tools. Default. |
| **2** | Internal API (`backend.leadconnectorhq.com`) | What Tier 1 refuses: workflow create/edit, funnel builder, agents, dashboards. Auth = session token from your own browser. |
| **3** | Playwright browser driver | Universal fallback for anything with no API; also harvests the Tier-2 session. |

## Command groups

Run `rlu-ghl --help` and `rlu-ghl <group> --help` (full reference: [`docs/CLI.md`](docs/CLI.md)).

| Group | What it does |
|---|---|
| `auth`, `tools`, `call`, `commands` | credentials, tool registry, generic dispatcher, offline command inventory |
| `workflow`, `workflow-v3` | build and inspect workflows (Tier 2 + AI builder, official beta API) |
| `agent`, `super-agent`, `askai`, `voice-ai` | AI Agents, Agent Studio super agents, Ask AI platform, Voice AI |
| `vibe` / `studio`, `rebuild` | AI Studio app builder; rebuild any site as a GHL-powered site |
| `funnels`, `dashboard`, `custom-values`, `apps` | funnels and pages, reporting dashboards, custom values, marketplace apps |
| `location`, `pit`, `provision`, `clients`, `tenants` | sub-accounts, per-location tokens, client provisioning, multi-tenant MCP |
| `snapshots`, `saas`, `users` | agency snapshots, SaaS mode, users |
| `template` | master-website template factory |
| `leads` | lead generator |
| `blueprint`, `knowledge`, `changelog`, `notify`, `skill`, `browser` | desired-state planning, offline knowledge search, changelog diff, email notify, skill export, Tier-3 helpers |

## Portable snapshot kits

`kits/` holds a free, portable snapshot you can export from one account and import into another
with `rlu-ghl kit export` / `rlu-ghl kit import` (see [`kits/README.md`](kits/README.md) once the
kit feature is merged). Every import previews under `--dry-run` first.

## Lead generator (`rlu-ghl leads`)

Generate leads (Apify-powered Lead Miner dashboard), search them, land them in your CRM with your
own tags, email them and hand them to a workflow or AI agent.

```bash
rlu-ghl leads status --location <locationId>
rlu-ghl leads search "dentist" --where "Antwerp, Belgium" --max 25 --cap 0.50 --yes --watch
rlu-ghl leads push <runId> --yes --wait
rlu-ghl leads pipeline "roofer" --where "Hasselt" --max 20 --cap 0.50 --tags "roofer-lead" --yes
```

Anything that spends money or writes to the CRM previews under `--dry-run` and refuses to run
without `--yes`. Details: [`docs/LEADMINER.md`](docs/LEADMINER.md). The Lead Miner app origin can be
overridden with `LEADMINER_ORIGIN`.

## Site rebuilder (`rlu-ghl rebuild`)

Turn any existing website into a GoHighLevel-powered site: `extract` -> `plan` -> `build` ->
`publish` -> `verify`. The build step pushes a compiled site into an AI Studio (Vibe) project with
zero AI credits and is gated.

```bash
rlu-ghl rebuild extract https://example.com
rlu-ghl rebuild plan example-com
rlu-ghl rebuild build example-com --dry-run
```

## Safety

- **Dry-run first**: global `--dry-run` previews every create/update/delete.
- **Safe mode**: writes need confirmation (`--yes`); destructive operations are double-gated.
- **Secrets are never printed**: tokens are redacted in all output and logs.
- **No default account**: `GHL_LOCATION_ID` is required and the CLI errors if it is unset.
- Rate limits are respected with throttling and exponential backoff on 429.

## Compliance and stability

Tier 1 uses GoHighLevel's documented public API. **Tiers 2 and 3 use undocumented internal
endpoints and drive the web app with your own logged-in session.** They can break without notice
when GoHighLevel changes its app, may not be covered by GoHighLevel's terms, and act only on the
account you log in with. Use them at your own risk, on your own account, and prefer Tier 1 whenever
a public endpoint exists. This project is not affiliated with or endorsed by GoHighLevel.

## Configuration

Credentials load from `process.env`, then `~/.rlu-ghl/.env`.

| Key | Required | Notes |
|---|---|---|
| `GHL_API_KEY` | yes (or OAuth) | Private Integration Token (`pit-...`) |
| `GHL_LOCATION_ID` | **yes** | No default |
| `GHL_API_VERSION` | no | `Version` HTTP header, default `2021-07-28` (not a year) |
| `RLU_NOTIFY_TO` | no | default recipient for `rlu-ghl notify` |
| `LEADMINER_ORIGIN` | no | Lead Miner app origin |

`GHL_API_VERSION` is the HTTP `Version` header HighLevel requires on every call, **not the project year**:

```ini
GHL_API_VERSION=2023-02-21
```

Do not change it to `2026` unless HighLevel publishes a new required version. `rlu-ghl` falls back
to `2021-07-28` when unset and accepts a per-call `--api-version` override.

Session state for Tiers 2/3 lives under `~/.rlu-ghl/sessions/<account>/` and is never committed.
See [`.env.example`](.env.example).

## Use with Claude Code / MCP clients

- Skill: `skills/rlu-ghl/SKILL.md` (also `.claude-plugin/plugin.json` bundles the MCP server).
- MCP server: `node dist/server.js` (stdio) or `npm run start:http`. See [`AGENT_SETUP.md`](AGENT_SETUP.md).

## Development

```bash
npm run build && npm run typecheck && npm run lint && npx jest
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License and attribution

Rocket Launcher MCP is a free, open-source extension of an upstream GoHighLevel MCP server. The
Tier-1 surface is derived from
[BusyBee3333/Go-High-Level-MCP-2026-Complete](https://github.com/BusyBee3333/Go-High-Level-MCP-2026-Complete)
(lineage: [mastanley13/GoHighLevel-MCP](https://github.com/mastanley13/GoHighLevel-MCP)),
(c) 2024 StrategixAI LLC, under the **GoHighLevel MCP Server Community License**: see
[`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). That license permits free use, modification and free
redistribution with attribution, and prohibits commercial resale. Tiers 2 and 3 are original code.
The upstream documentation is preserved at [`README.upstream.md`](README.upstream.md).
