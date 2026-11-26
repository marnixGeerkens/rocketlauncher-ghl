# The Master Kit

A **kit** is a folder of plain JSON files that describes everything inside a GoHighLevel sub-account. `rlu-ghl kit import`
rebuilds it in any other account. The free **RocketLauncher Master Kit** lives in
[`kits/rocketlauncher-master`](../kits/rocketlauncher-master) and replaces a snapshot share link, so it keeps
working even if the account that owned a link is gone.

It holds **config only**: no contacts, conversations, opportunities or messages. Tokens, API keys, e-mail addresses,
phone numbers and account IDs were stripped on export.

## What is inside

| Asset | Count | What you get |
|---|---|---|
| Workflows | 176 (in 26 folders) | Ready-made automations, created as **drafts** |
| Funnels / websites | 17 | Full page content |
| Super Agents (Agent Studio) | 25 | Prompt-built AI agents |
| Voice AI agents | 19 | Phone/voice agents (core config) |
| AI Studio (Vibe) projects | 66 | Complete AI-built sites, code restored |
| Courses | 2 | 11 modules, 35 lessons (text) |
| Rentals and services | 12 | 8 rentals, 3 rental categories, 1 service category |
| Pipelines | 13 | Stages included |
| Custom fields / values | 62 / 56 | Contact and opportunity fields, company values |
| Tags | 117 | |
| Calendars | 7 | |
| Knowledge bases | 2 | With their FAQs |
| Dashboards | 2 | Empty dashboards only |

Exact numbers and the export date are in `kits/rocketlauncher-master/manifest.json`.

![kit import dry run](media/kit-dry-run.png)

*This preview ran against an account that already had the kit, so most rows say `exists`. In a fresh account the numbers sit under `create`.*

![Imported workflows in GoHighLevel](media/gallery/workflows.png)

![Imported funnels in GoHighLevel](media/gallery/funnels.png)

## Import it, step by step

**Use a new or test sub-account first.** Import never overwrites: an asset with the same name is matched and skipped,
and the rest is created. You can still end up with 176 new workflows in your account, so try it somewhere safe.

### 1. Point the CLI at the target account

Create a Private Integration Token **in the target sub-account** with all scopes ticked
([how](INSTALL.md#a-create-a-private-integration-token)) and set in `~/.rlu-ghl/.env`:

```ini
GHL_API_KEY=pit-...            # the target sub-account's token
GHL_LOCATION_ID=...            # the target sub-account's Location ID
```

### 2. Log in for Tier 2

Workflows, funnels, agents, courses, rentals and AI Studio are written through the internal API with your own session:

```bash
rlu-ghl auth login
rlu-ghl auth status      # Tier 1 and Tier 2 must both say ready
```

Sign in as a user who can open the target sub-account.

### 3. Preview (nothing is written)

```bash
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master
```

You get one row per asset type: how many would be created, how many exist already, which need manual work.
(If you ran the installer, `kits/` is inside `~/rocketlauncher-mcp`.)

### 4. Apply

Everything at once (roughly 15 to 20 minutes, the AI Studio projects take most of it):

```bash
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master --yes --confirm
```

Both flags are required. Or go stage by stage, which is easier to follow and to recover from:

```bash
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master --only tags,custom-fields,custom-values --yes --confirm
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master --only pipelines,calendars,knowledge-bases --yes --confirm
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master --only funnels,workflow-folders,workflows --yes --confirm
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master --only super-agents,voice-agents,courses,rentals,dashboards --yes --confirm
rlu-ghl kit import --loc <locationId> --from kits/rocketlauncher-master --only vibe-projects --yes --confirm   # run this one only once
```

Every created asset is logged in `~/.rlu-ghl/audit.jsonl`. At the end you get a list of "references with no mapping":
things the importer could not wire for you.

![Imported Super Agents in GoHighLevel](media/gallery/agents.png)

## What needs manual work afterwards

| Where | What to do |
|---|---|
| **Workflows** (all drafts) | Open each one you want, connect the integrations, phone numbers, domains, forms and users it uses, review, then publish. |
| **Funnels** | Open each funnel in the builder once and press **Ctrl+S** so the native pages compile and render. Add your own domain. |
| **Super Agents** | Reconnect plugins and MCP connections (they belong to the source account and were dropped). Then publish. |
| **Voice AI agents** | Re-add actions, phone numbers and knowledge links. A custom/cloned voice that does not exist in your account falls back to the default voice. |
| **Custom values** | A few secret-looking values were exported as `<SET_ME:name>`. Fill them in under Settings, Custom Values. |
| **Forms** | Form layouts cannot be created through any known endpoint. Rebuild by hand. |
| **Calendars** | Assign team members in the calendar settings. |
| **Dashboards** | Only empty dashboards are created; add widgets by hand. |
| **Branding and contact data** | The RocketLauncher brand appears in e-mail signatures and sender names inside workflows and agents. Placeholders `you@example.com` and `+15550100100` stand in for real addresses and numbers. Search and replace them. |
| **Rentals** | Image URLs still point to the source media library; upload your own. |
| **Conversation AI, brand boards, classic Agent Studio** | Export-only, recreate by hand. |

## Known limits

- AI Studio renames projects on the server, so a second run after an interrupted first run creates duplicates.
  Run `--only vibe-projects` once.
- Super agents and workflows are matched by name; re-running those is safe.
- Not covered at all: communities, SaaS plans, snapshots, e-mail/SMS template libraries, membership offers,
  Ask AI skills (use `rlu-ghl askai skill pull`), anything that is CRM data.
- Verified live on 2026-11-26 into an empty sub-account, stage by stage, with read-backs. Full coverage table and
  details: [kits/README.md](../kits/README.md).

## Make your own kit

```bash
rlu-ghl kit export --loc <sourceLocationId> --out kits/my-kit      # read-only, strips secrets and personal data
rlu-ghl kit import --loc <otherLocationId> --from kits/my-kit      # preview in another account
```

Review a kit before you share it. Never commit a kit that was not run through `kit export`.
