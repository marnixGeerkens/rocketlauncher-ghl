# Command reference

Generated from the CLI by `npm run docs:commands` (source: `rlu-ghl commands --json`). Do not edit by hand.
Run `rlu-ghl <group> <command> --help` for every flag.

**Global flags** (work on every command): `--json` raw JSON, `--dry-run` preview writes, `--yes` execute a write,
`--confirm` write outside the sandbox location, `--force` second gate for deletes, `--tier <1|2|3>` force a tier,
`--account <name>` pick a saved login, `--verbose`.

**Tier column:** 1 = official API with your Private Integration Token, 2 = internal API with your logged-in session
(`rlu-ghl auth login`), 3 = browser. A blank tier means the description does not say; the command picks the best
available tier itself. Required token scopes are named in each command's `--help` text where they apply.

| Group | What it does |
|---|---|
| [`auth`](#auth) | credentials & tier readiness |
| [`tools`](#tools) | inspect the capability registry |
| [`browser`](#browser) | Tier-3 browser capabilities |
| [`call`](#call) | dispatch a tool call across tiers (safe-mode gated for writes) |
| [`workflow`](#workflow) | workflow building (Tier 2 + AI) |
| [`agent`](#agent) | AI Agents / Agent Studio (Tier 2) |
| [`super-agent`](#super-agent) | AI Studio Super Agents — prompt-built agents (Tier 2) |
| [`askai`](#askai) | Ask AI platform: skills, MCP connectors, memory, scheduled tasks (Tier 2) |
| [`voice-ai`](#voice-ai) | GHL Voice AI agents + voice widget embed generator (Tier 2) |
| [`notify`](#notify) | email a notification (e.g. "build ready") via your GHL account — default recipient is the operator inbox |
| [`apps`](#apps) | installed marketplace apps & their workflow actions (Tier 2) |
| [`vibe`](#vibe) | AI Studio / Vibe AI app builder (Tier 2, UNOFFICIAL internal API — verified 2026-09-11; alias: studio) |
| [`dashboard`](#dashboard) | GHL reporting dashboards & widgets (Tier 2) |
| [`rebuild`](#rebuild) | rebuild any site as a GHL-superpowered Vibe site (ai-web-designer pipeline) |
| [`location`](#location) | sub-accounts / locations (Tier 1 — needs an agency PIT in GHL_API_KEY) |
| [`pit`](#pit) | Private Integration tokens — per-location API keys (Tier 2) |
| [`provision`](#provision) | provision a client end-to-end: optionally create the sub-account, then create an all-scope PIT and save it |
| [`clients`](#clients) | list provisioned client locations (saved PITs; no secrets shown) |
| [`template`](#template) | master-website template factory (schema, copy engine, deploy) |
| [`leads`](#leads) | Lead Miner: generate, search, push, tag, email & activate leads |
| [`tenants`](#tenants) | hosted multi-tenant /mcp: bearer per GHL location |
| [`snapshots`](#snapshots) | Agency snapshots (Tier 1 — agency PIT, scope: Agency-Access) |
| [`saas`](#saas) | SaaS mode / agency config (Tier 1 — agency PIT, scope: saas/company.*) |
| [`users`](#users) | Users (Tier 1 — scope: users.readonly / users.write; create/search need agency PIT) |
| [`funnels`](#funnels) | Funnels + pages + redirects (Tier 1 — scope: funnels/*.readonly, funnels/redirect.write; builder is Tier 2) |
| [`custom-values`](#custom-values) | Location custom values (Tier 1 — scope: locations/customValues.readonly / .write) |
| [`skill`](#skill) | Claude Code skill packaging |
| [`changelog`](#changelog) | Show new HighLevel changelog entries (https://ideas.gohighlevel.com/api/changelog/feed.rss); ⚑ = mentions API/ |
| [`commands`](#commands) | offline machine-readable command inventory; no credentials or network required |
| [`blueprint`](#blueprint) | offline desired-state configuration planning |
| [`knowledge`](#knowledge) | Search reviewed local knowledge; no network calls or command execution |
| [`workflow-v3`](#workflow-v3) | read-only official workflow API beta discovery (one page, no fallback) |
| [`wallet`](#wallet) | HighLevel wallet: balance and usage (API v3) |
| [`contacts`](#contacts) | contacts (API v3) |
| [`kit`](#kit) | portable snapshot: export a live location to JSON, import it into any account |

## auth

credentials & tier readiness

```bash
rlu-ghl auth status
```

| Command | What it does | Tier |
|---|---|---|
| `auth status` | show redacted creds and which tiers are ready |  |
| `auth login` | Tier-3 interactive browser login → save session + harvest Tier-2 token | 3+2 |
| `auth refresh` | headless Tier-2 token refresh from a saved session (no interactive login) | 2 |
| `auth mint` | mint a fresh User access token from saved refresh tokens (no browser; ~30-day window) |  |

## tools

inspect the capability registry

```bash
rlu-ghl tools list -s contact
```

| Command | What it does | Tier |
|---|---|---|
| `tools list` | list available tools (Tier-1 registry) | 1 |

## browser

Tier-3 browser capabilities

| Command | What it does | Tier |
|---|---|---|
| `browser discover` | STAGE 6: drive the workflow builder, capture all Fetch/XHR, enumerate triggers/actions |  |
| `browser whoami` | open the saved session headless and report app shell + selector health |  |

## call

dispatch a tool call across tiers (safe-mode gated for writes)

```bash
rlu-ghl call search_contacts '{"limit":5}'
```


## workflow

workflow building (Tier 2 + AI)

```bash
rlu-ghl workflow --help
```

| Command | What it does | Tier |
|---|---|---|
| `workflow batch <json>` | create 1–100 draft workflows from a JSON array (inline or @file), with bounded parallelism |  |
| `workflow build-ai <prompt>` | build a workflow from a natural-language prompt via GHL's AI builder |  |
| `workflow inject <json>` | create a workflow WITH steps + triggers from JSON (inline or @file.json) |  |
| `workflow update <workflowId> <json>` | replace an existing workflow's steps from JSON (inline or @file.json) |  |
| `workflow publish <workflowId>` | publish a workflow (draft → published). Gated write. |  |
| `workflow unpublish <workflowId>` | unpublish a workflow (published → draft) — the only working unpublish. Gated write. |  |
| `workflow trigger` | inspect/clean a workflow's triggers (Tier 2) | 2 |
| `workflow trigger list <workflowId>` | list a workflow's attached triggers |  |
| `workflow trigger rm <workflowId> <triggerId>` | delete one trigger by id. Gated write. |  |
| `workflow trigger dedupe <workflowId>` | collapse duplicate triggers to one per type (keeps newest). Gated write. |  |
| `workflow catalog` | summary of everything you can put in a workflow (actions, triggers, operators) |  |
| `workflow validate <json>` | pre-flight a workflow definition (inline or @file.json): structure + known types |  |
| `workflow actions [filter]` | list workflow actions (optionally filter by name/category/type) |  |
| `workflow triggers [filter]` | list workflow triggers (optionally filter by name/type) |  |
| `workflow describe <type>` | describe an action or trigger: kind, category, and known field schema |  |
| `workflow filters` | the If/Else + trigger filter condition operators (the "filter everything" surface) |  |
| `workflow templates` | list proven workflow templates (speed-to-lead, nurture, review-request, webhook-enrich…) |  |
| `workflow template <name>` | fill a template (--set key=value) → ready-to-inject JSON; add --inject to build it |  |
| `workflow super` | the MASTER snapshot library: 30 advanced, affiliate-ready workflows |  |
| `workflow super list` | list all 30 Super Workflows, grouped by collection |  |
| `workflow super show <name>` | show a Super Workflow: steps, triggers, setup, and its documentation note (--json = inject-ready JSON) |  |
| `workflow super deploy <name>` | inject ONE Super Workflow (optionally into a folder) + pin its documentation note |  |
| `workflow super deploy-all` | create the "Super Workflows" folder and deploy all 30 (throttled, verified, each documented) |  |
| `workflow note` | sticky-note annotations to document a workflow (Tier 2) | 2 |
| `workflow note list <workflowId>` | list sticky notes on a workflow |  |
| `workflow note add <workflowId> <content>` | add a sticky note (content may contain HTML, incl. <img src="…"> for images) |  |
| `workflow note rm <workflowId> <noteId>` | delete a sticky note |  |
| `workflow create-folder <name>` | create a workflow folder (Tier 2) | 2 |
| `workflow search [name]` | search workflows via the public API. Public workflow API is in private beta; locations that are not enrolled get 403 (use the Tier-2 commands instead). Required scope: workflows.readonly. | 2 |
| `workflow step-types` | list step types the public workflow API accepts. Public workflow API is in private beta; locations that are not enrolled get 403 (use the Tier-2 commands instead). Required scope: workflows.readonly. | 2 |
| `workflow definition <workflowId>` | fetch a workflow definition via the public API. Public workflow API is in private beta; locations that are not enrolled get 403 (use the Tier-2 commands instead). Required scope: workflows.readonly. | 2 |
| `workflow api-validate <json>` | validate a workflow definition (inline JSON or @file.json) without saving. Public workflow API is in private beta; locations that are not enrolled get 403 (use the Tier-2 commands instead). Required scope: workflows.write. | 2 |
| `workflow logs <workflowId>` | execution logs of a workflow. Public workflow API is in private beta; locations that are not enrolled get 403 (use the Tier-2 commands instead). Required scope: workflows.logs. | 2 |

## agent

AI Agents / Agent Studio (Tier 2)

| Command | What it does | Tier |
|---|---|---|
| `agent list` | list AI agents in this location |  |
| `agent get <agentId>` | show an agent's metadata (incl. voice/Retell mapping) |  |
| `agent graph <agentId>` | show an agent's node-graph (LLM brain, MCP/API tools, router, triggers) |  |

## super-agent

AI Studio Super Agents — prompt-built agents (Tier 2)

```bash
rlu-ghl super-agent --help
```

| Command | What it does | Tier |
|---|---|---|
| `super-agent list` | list Super Agents in this location |  |
| `super-agent get <agentId>` | show a Super Agent (full config) |  |
| `super-agent build <prompt>` | create a Super Agent from a natural-language prompt (auto-saves a draft) |  |
| `super-agent publish <agentId>` | publish a Super Agent draft |  |
| `super-agent schedule <agentId>` | set a schedule trigger: --cron <expr> \| --every <n><m\|h\|d\|w\|mo> \| --once <YYYY-MM-DD> --at <HH:MM> \| --clear |  |
| `super-agent trigger` | inspect/add/remove a Super Agent's triggers (Tier 2) | 2 |
| `super-agent trigger list <agentId>` | list an agent's triggers |  |
| `super-agent trigger add <agentId> <type> [configJson]` | add a trigger of <type> with optional config JSON (advanced — e.g. lead-tag/opportunity). Gated. |  |
| `super-agent trigger rm <agentId> <type>` | remove all triggers of <type>. Gated. |  |
| `super-agent run <agentId> <message>` | run/test a Super Agent with one message (prints its reply) |  |
| `super-agent versions <agentId>` | list a Super Agent's versions (staging/published) |  |
| `super-agent plugins` | list the skills + MCP plugin catalog (MCP = authKind external_mcp) |  |

## askai

Ask AI platform: skills, MCP connectors, memory, scheduled tasks (Tier 2)

| Command | What it does | Tier |
|---|---|---|
| `askai skill` | Ask AI markdown skills (.md) — list, pull, push, remove |  |
| `askai skill list` | list skills in this location |  |
| `askai skill get <skillId>` | show one skill (full markdown body) |  |
| `askai skill pull <skillId> [file]` | save a skill body to a local .md file |  |
| `askai skill push <files>` | upload .md files as skills (multipart import — same path as the UI) |  |
| `askai skill update <skillId> <file>` | replace an existing skill's body from a .md file (push always creates a new one) |  |
| `askai skill rm <skillId>` | delete a skill |  |
| `askai skill enable <skillId>` | enable a skill |  |
| `askai skill disable <skillId>` | disable a skill |  |
| `askai connector` | Ask AI MCP connectors — list, inspect, toggle |  |
| `askai connector list` | list connected MCP apps + browser control |  |
| `askai connector directory` | list every MCP app available to this location (installed or not) |  |
| `askai connector tools <appId>` | list the tools a connector exposes |  |
| `askai connector enable <appId>` | enable a connector for Ask AI |  |
| `askai connector disable <appId>` | disable a connector for Ask AI |  |
| `askai connector allow <appId> [tools]` | set a connector's tool allowlist (no tools = allow all) |  |
| `askai connector browser-on` | turn Ask AI browser control on |  |
| `askai connector browser-off` | turn Ask AI browser control off |  |
| `askai memory` | Ask AI persistent memory |  |
| `askai memory list` | list stored memories |  |
| `askai memory rm <memoryId>` | delete one memory |  |
| `askai memory import <jsonFile>` | bulk-import business context from a JSON file |  |
| `askai task` | Ask AI scheduled tasks (agent cron) |  |
| `askai task list` | list scheduled tasks |  |
| `askai task get <taskId>` | show one scheduled task |  |
| `askai task runs <taskId>` | list a task's runs |  |
| `askai task create <jsonFile>` | create a scheduled task from a JSON file |  |
| `askai task run <taskId>` | run a scheduled task now |  |
| `askai task status <taskId> <status>` | set a task's status (e.g. active / paused) |  |
| `askai task rm <taskId>` | delete a scheduled task |  |
| `askai chat <message>` | send a message to Ask AI and stream the answer (headless) |  |
| `askai browser-control` | run a browser-control client so Ask AI can drive a Playwright browser (blocks until Ctrl+C) |  |
| `askai session` | Ask AI chat sessions |  |
| `askai session list` | list recent chat sessions |  |
| `askai session get <sessionId>` | show a session transcript |  |
| `askai session rm <sessionId>` | delete a session |  |

## voice-ai

GHL Voice AI agents + voice widget embed generator (Tier 2)

```bash
rlu-ghl voice-ai --help
```

| Command | What it does | Tier |
|---|---|---|
| `voice-ai list` | list Voice AI agents in this location |  |
| `voice-ai voices` | list the Voice AI voice catalog (the "select a voice" surface — 1000+ voices incl. custom) |  |
| `voice-ai get <agentId>` | show a Voice AI agent's full config (prompt, voice, language) |  |
| `voice-ai widget <voiceAiConfigId>` | generate a self-contained talking-flower voice widget (HTML embed for any page) |  |

## notify

email a notification (e.g. "build ready") via your GHL account — default recipient is the operator inbox


## apps

installed marketplace apps & their workflow actions (Tier 2)

| Command | What it does | Tier |
|---|---|---|
| `apps list` | list installed integration apps (Notion, Typeform, Klaviyo, …) |  |
| `apps actions [appName]` | list app workflow actions (key = action type, with input schema). Filter by app name. |  |

## vibe

AI Studio / Vibe AI app builder (Tier 2, UNOFFICIAL internal API — verified 2026-09-11; alias: studio)

| Command | What it does | Tier |
|---|---|---|
| `vibe list` | list Vibe AI website projects |  |
| `vibe get <projectId>` | show a Vibe project's detail |  |
| `vibe create [prompt]` | generate an app from a natural-language prompt (AI Studio / Vibe); prompt inline or --prompt-file |  |
| `vibe chat <projectId> [message]` | send a follow-up prompt to iterate on an existing Vibe project |  |
| `vibe files <projectId>` | list a Vibe project's source files (path + size) |  |
| `vibe file <projectId> <path>` | print one source file's content |  |
| `vibe pull <projectId> [dir]` | download all source files to a local directory (default: vibe-<projectId>) |  |
| `vibe edit <projectId> <path>` | write one source file directly (ZERO AI credits). Content from --content or --file. |  |
| `vibe push <projectId> <dir>` | push changed files from a local directory back to the project (ZERO AI credits) |  |
| `vibe routes <projectId>` | list a Vibe project's pages/routes |  |
| `vibe status <projectId>` | project detail + live-preview build status in one call |  |
| `vibe sandbox <projectId>` | show the live-preview build status + preview URL |  |
| `vibe rebuild <projectId>` | trigger a sandbox rebuild (refresh the live preview after editing code) |  |
| `vibe publish <projectId>` | publish a build live to {slug}.vibepreview.com (latest version by default) |  |
| `vibe login` | interactive browser login → saves session + harvests the Tier-2 token AI Studio needs (same as `auth login`) | 2 |
| `vibe prompt <projectId> [message]` | send a prompt and WAIT for the build to finish (chat + Firestore polling); message inline or --file. --secret answers "add secret" questions automatically. |  |
| `vibe answer <projectId>` | answer the agent's pending question (e.g. after `create` asks for a secret): --secret NAME=value sets it and resumes; --wait waits for the build |  |
| `vibe secrets` | secrets vault (server-only env vars; values are write-only) |  |
| `vibe secrets list <projectId>` | list secret names (values are never returned by the API) |  |
| `vibe secrets set <projectId> <pairs>` | create/update secrets: NAME=value ... (UPPER_SNAKE_CASE; VITE_* and VIBE_* are refused). Rebuild sandbox afterwards. |  |
| `vibe secrets rm <projectId> <name>` | delete one secret |  |
| `vibe functions <projectId>` | list server functions (createServerFn) and /api routes derived from the project source (no API endpoint exists for this) |  |
| `vibe preview <projectId>` | print the sandbox preview URL (and published URL if any) |  |
| `vibe unpublish <projectId>` | take the published site offline (project + sandbox stay) |  |
| `vibe domain` | custom domains (DNS: A 162.159.140.166 or CNAME vibe.ludicrous.cloud, then add) |  |
| `vibe domain list <projectId>` | show custom domains + primary |  |
| `vibe domain add <projectId> <domain>` | add a custom domain |  |
| `vibe domain rm <projectId> <domain>` | remove a custom domain |  |
| `vibe domain primary <projectId> <domain>` | set primary a custom domain |  |
| `vibe domain clear <projectId>` | clear the primary custom domain |  |
| `vibe versions <projectId>` | version history (newest first) — read from the Firestore chat stream the editor uses |  |
| `vibe rollback <projectId> <versionId>` | restore a previous version as a new head version (then `publish` to make it live) |  |
| `vibe logs <projectId>` | build/agent log: chat messages with status + build state (AI Studio has no runtime log endpoint; runtime errors only surface in the editor) |  |
| `vibe settings <projectId>` | show project settings; --set key=value (repeatable) patches them |  |
| `vibe rename <projectId> <name>` | rename a project |  |
| `vibe slug <projectId> <slug>` | change the {slug}.vibepreview.app address |  |
| `vibe duplicate <projectId>` | clone a project (remix), optionally into another sub-account; waits for the clone build |  |
| `vibe delete <projectId>` | DELETE a project (irreversible; needs --yes --force) |  |
| `vibe export <projectId> [file]` | download a version as a zip (default: latest version → studio-<id>.zip); --url only prints the signed link |  |
| `vibe usage <projectId>` | AI credit / fair-use policy for this project |  |

## dashboard

GHL reporting dashboards & widgets (Tier 2)

| Command | What it does | Tier |
|---|---|---|
| `dashboard list` | list this location's dashboards (own + shared) |  |
| `dashboard get <id>` | show a dashboard's widgets + grid layout |  |
| `dashboard catalog` | list every available widget type (21 data modules + custom elements) |  |
| `dashboard data <modulePath> [json]` | run a widget DATA query (ads, revenue, contacts…). modulePath e.g. /dashboards/automation/admanager/fb-ads |  |
| `dashboard create <title>` | create a new (empty) dashboard |  |
| `dashboard embed <id> <url-or-iframe>` | add an Embed element (iframe/URL panel) to a dashboard — the custom-code surface |  |
| `dashboard build-social [title]` | build a ready-made Social Media dashboard (Social Planner KPIs, donuts & daily trends) |  |
| `dashboard rename <id> <title>` | rename a dashboard (preserves widgets + layout) |  |
| `dashboard delete <id>` | permanently delete a dashboard (double-gated) |  |

## rebuild

rebuild any site as a GHL-superpowered Vibe site (ai-web-designer pipeline)

```bash
rlu-ghl rebuild extract https://example.com
```

| Command | What it does | Tier |
|---|---|---|
| `rebuild extract <url>` | Stage 1 — fetch + inventory a source site → extraction.json/.md |  |
| `rebuild ghl-features <category>` | the GHL Superpower Layer for a business category + ready snippets (real account IDs) |  |
| `rebuild plan <slug>` | Stage 2 — scaffold blueprint.md from the extraction (agent then completes it) |  |
| `rebuild build <slug>` | Stage 3 — push the compiled site/ into a Vibe project (ZERO AI credits, gated) |  |
| `rebuild publish <slug>` | Stage 4 — publish the built Vibe site live + capture the reference URL (gated) |  |
| `rebuild verify <url>` | Stage 4 — check a built/published URL: JSON-LD, meta, structure, GHL Superpower Layer |  |
| `rebuild discover <query>` | Stage 0 — Maps ingest (Apify pending). Pass a URL or --from <file> for now. |  |
| `rebuild batch <query>` | Stage 0→2 over many targets → an upsell CSV (extract+scaffold; build/publish stay per-site gated) |  |

## location

sub-accounts / locations (Tier 1 — needs an agency PIT in GHL_API_KEY)

| Command | What it does | Tier |
|---|---|---|
| `location create` | create a sub-account/location (POST /locations/, Agency Pro; agency PIT in GHL_API_KEY) |  |
| `location features` | feature toggles of the current location (API v3). Required scope: locations.features.read. |  |
| `location features-set <json>` | enable/disable features: {"enable":["id"],"disable":["id"]} (PATCH, gated write). Required scope: locations.features.write. |  |

## pit

Private Integration tokens — per-location API keys (Tier 2)

```bash
rlu-ghl pit --help
```

| Command | What it does | Tier |
|---|---|---|
| `pit scopes` | list the full scope catalog (154 scopes) |  |
| `pit list` | list a location's private integrations (tokens masked) |  |
| `pit create` | create a private integration with ALL scopes (or --scopes) and save its token |  |
| `pit delete <integrationId>` | delete a private integration |  |

## provision

provision a client end-to-end: optionally create the sub-account, then create an all-scope PIT and save it


## clients

list provisioned client locations (saved PITs; no secrets shown)


## template

master-website template factory (schema, copy engine, deploy)

| Command | What it does | Tier |
|---|---|---|
| `template validate <file>` | validate a client custom-value JSON against template/schema.json |  |
| `template copy` | generate schema-valid Dutch site copy for a client (uses local `claude` CLI) |  |
| `template deploy` | one-shot client deploy: sub-account from snapshot → custom values → logo → verify (tier 1 only) | 1 |

## leads

Lead Miner: generate, search, push, tag, email & activate leads

```bash
rlu-ghl leads status --location <locationId>
```

| Command | What it does | Tier |
|---|---|---|
| `leads connect` | open (or repair) the Lead Miner session for a location |  |
| `leads status` | tenant health: credentials, spend cap, destination defaults, dashboard embed |  |
| `leads destinations` | list the location's pipelines, stages and assignable users |  |
| `leads search <terms>` | dispatch a Google Maps lead search (SPENDS Apify credit — gated) |  |
| `leads runs` | list recent runs with status, counts and cost |  |
| `leads run <runId>` | run detail; --watch polls the provider until it settles |  |
| `leads results <runId>` | search a run's leads (server-side name match + local filters) |  |
| `leads export <runId> [file]` | download a run's leads as CSV (stdout when no file is given) |  |
| `leads push <runId>` | push a run's leads into the CRM as contacts (+tags, +opportunities) |  |
| `leads tag <runId>` | add tags to the CRM contacts created from a run |  |
| `leads email <runId>` | send one email per lead contact (Tier-1 conversations/messages) | 1 |
| `leads trigger <runId>` | activate leads: enrol in a workflow, run a Super Agent, or fire an Ask AI task |  |
| `leads provision` | seed the location: lead custom fields, lead tags, the Lead Miner pipeline |  |
| `leads schedule` | recurring searches (real Apify tasks + schedules) |  |
| `leads schedule list` | list scheduled searches |  |
| `leads schedule create <terms>` | create a recurring search |  |
| `leads schedule run <scheduleId>` | dispatch a scheduled search right now |  |
| `leads schedule pause <scheduleId>` | pause a scheduled search |  |
| `leads schedule resume <scheduleId>` | resume a scheduled search |  |
| `leads schedule rm <scheduleId>` | delete a scheduled search and its Apify task/schedule/webhook |  |
| `leads pipeline <terms>` | one command: search → wait → push → tag → activate |  |
| `leads install` | install the Lead Miner dashboard (object-embed widget) into a location |  |

## tenants

hosted multi-tenant /mcp: bearer per GHL location

| Command | What it does | Tier |
|---|---|---|
| `tenants add` | create a tenant; prints the bearer token ONCE (only the hash is stored) |  |
| `tenants rm` | disable every active tenant for a location (token stops working immediately) |  |
| `tenants list` | list tenants (never tokens) |  |

## snapshots

Agency snapshots (Tier 1 — agency PIT, scope: Agency-Access)

| Command | What it does | Tier |
|---|---|---|
| `snapshots list` | list own + imported snapshots → get_snapshots. Scopes: Agency-Access |  |
| `snapshots get <snapshotId>` | get one snapshot → get_snapshot. Scopes: Agency-Access |  |
| `snapshots share-link <snapshotId>` | create a share link (write) → create_snapshot_share_link. Scopes: Agency-Access |  |
| `snapshots push-status <snapshotId>` | sub-account push status → get_snapshot_push_status. Scopes: Agency-Access |  |
| `snapshots last-push <snapshotId> <locationId>` | latest push for one location → get_latest_snapshot_push. Scopes: Agency-Access |  |

## saas

SaaS mode / agency config (Tier 1 — agency PIT, scope: saas/company.*)

| Command | What it does | Tier |
|---|---|---|
| `saas locations` | list SaaS-activated locations → list_saas_locations_by_company. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas subscription <locationId>` | subscription for a location → get_saas_subscription. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas plans` | agency plans → get_saas_agency_plans. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas plan <planId>` | one plan → get_saas_plan. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas enable <locationId>` | enable SaaS on a location (write) → enable_saas_location. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas pause <locationId>` | pause/unpause a location (write) → pause_saas_location. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas update-subscription <locationId>` | update subscription (write) → update_saas_subscription. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas bulk-enable` | bulk enable (write) → bulk_enable_saas. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |
| `saas bulk-disable` | bulk disable (write) → bulk_disable_saas. Scopes: saas/company.read, saas/company.write, saas/location.read, saas/location.write |  |

## users

Users (Tier 1 — scope: users.readonly / users.write; create/search need agency PIT)

| Command | What it does | Tier |
|---|---|---|
| `users list` | users of the location → get_users. Scopes: users.readonly, users.write |  |
| `users get <userId>` | one user → get_user. Scopes: users.readonly, users.write |  |
| `users search` | search users across the agency → search_users. Scopes: users.readonly, users.write |  |
| `users create` | create a user (write; agency PIT) → create_user. Scopes: users.readonly, users.write |  |
| `users update <userId>` | update a user (write) → update_user. Scopes: users.readonly, users.write |  |
| `users delete <userId>` | delete a user (destructive) → delete_user. Scopes: users.readonly, users.write |  |

## funnels

Funnels + pages + redirects (Tier 1 — scope: funnels/*.readonly, funnels/redirect.write; builder is Tier 2)

```bash
rlu-ghl funnels --help
```

| Command | What it does | Tier |
|---|---|---|
| `funnels list` | list funnels/websites → get_funnels. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |
| `funnels get <funnelId>` | one funnel (list + client-side filter; no single GET in V2) → get_funnel. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |
| `funnels pages <funnelId>` | pages of a funnel → get_funnel_pages. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |
| `funnels page-count <funnelId>` | page count → count_funnel_pages. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |
| `funnels redirects` | list redirects of the location → get_funnel_redirects. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |
| `funnels redirect-create` | create redirect (write) → create_funnel_redirect. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |
| `funnels redirect-update <redirectId>` | update redirect (write) → update_funnel_redirect. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |
| `funnels redirect-delete <redirectId>` | delete redirect (destructive) → delete_funnel_redirect. Scopes: funnels/funnel.readonly, funnels/page.readonly, funnels/redirect.readonly, funnels/redirect.write |  |

## custom-values

Location custom values (Tier 1 — scope: locations/customValues.readonly / .write)

| Command | What it does | Tier |
|---|---|---|
| `custom-values list` | list custom values → get_location_custom_values. Scopes: locations/customValues.readonly, locations/customValues.write |  |
| `custom-values get <customValueId>` | one custom value → get_location_custom_value. Scopes: locations/customValues.readonly, locations/customValues.write |  |
| `custom-values create` | create (write) → create_location_custom_value. Scopes: locations/customValues.readonly, locations/customValues.write |  |
| `custom-values update <customValueId>` | update (write) → update_location_custom_value. Scopes: locations/customValues.readonly, locations/customValues.write |  |
| `custom-values delete <customValueId>` | delete (destructive) → delete_location_custom_value. Scopes: locations/customValues.readonly, locations/customValues.write |  |

## skill

Claude Code skill packaging

| Command | What it does | Tier |
|---|---|---|
| `skill export` | generate a compact SKILL.md (≤150 lines) from the command tree; prints to stdout unless --out |  |

## changelog

Show new HighLevel changelog entries (https://ideas.gohighlevel.com/api/changelog/feed.rss); ⚑ = mentions API/Studio/Labs/CLI/developer/webhook. No GHL scopes needed.

```bash
rlu-ghl changelog
```


## commands

offline machine-readable command inventory; no credentials or network required

```bash
rlu-ghl commands -s workflow
```


## blueprint

offline desired-state configuration planning

| Command | What it does | Tier |
|---|---|---|
| `blueprint plan <desired-file> <snapshot-file>` | validate tenant-bound custom values and produce a deterministic create/update plan |  |

## knowledge

Search reviewed local knowledge; no network calls or command execution

```bash
rlu-ghl knowledge --help
```

| Command | What it does | Tier |
|---|---|---|
| `knowledge search [query]` |  |  |
| `knowledge show <id>` |  |  |
| `knowledge status` |  |  |
| `knowledge ingest <file>` | Preview full-snapshot reconciliation; --yes applies locally, --dry-run always previews |  |
| `knowledge endpoints [query]` | Search the pinned supplemental operation snapshot (not all registry tools) |  |
| `knowledge endpoint <name>` | Return the exact full stored supplemental operation definition |  |

## workflow-v3

read-only official workflow API beta discovery (one page, no fallback)

```bash
rlu-ghl workflow-v3 --help
```

| Command | What it does | Tier |
|---|---|---|
| `workflow-v3 step-types` | read one page of available action/trigger schemas |  |
| `workflow-v3 definition <workflowId>` | read a workflow definition without modifying it |  |
| `workflow-v3 search` | read one page of workflow summaries using the official search POST |  |

## wallet

HighLevel wallet: balance and usage (API v3)

| Command | What it does | Tier |
|---|---|---|
| `wallet balance` | wallet balance; an agency PIT reads the agency wallet unless --location is given. Required scope: wallet.readonly. |  |
| `wallet usage-summary` | agency usage summary. Required scope: wallet.readonly. |  |
| `wallet billing-summary` | billing summary. Required scope: wallet.readonly. |  |
| `wallet top-products` | top usage products. Required scope: wallet.readonly. |  |

## contacts

contacts (API v3)

```bash
rlu-ghl contacts count
```

| Command | What it does | Tier |
|---|---|---|
| `contacts count` | count contacts matching a query/filters without paging (POST /contacts/search/count). Required scope: contacts.readonly. |  |

## kit

portable snapshot: export a live location to JSON, import it into any account

```bash
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master
```

| Command | What it does | Tier |
|---|---|---|
| `kit export` | read-only: write one JSON file per asset type + manifest.json (secrets/PII stripped, no CRM data) |  |
| `kit import` | rebuild a kit in a location. DRY-RUN by default; writes need --yes --confirm |  |
