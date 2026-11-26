---
name: rlu-ghl
description: >-
  Control GoHighLevel (GHL / HighLevel / LeadConnector) from the terminal via the rlu-ghl CLI —
  the 3-tier Rocket Launcher engine. USE THIS whenever the user mentions GoHighLevel, GHL,
  HighLevel, LeadConnector, a sub-account/location, or asks to read, search, create, update, or
  delete CRM data: contacts, leads, opportunities, pipelines, calendars, appointments,
  conversations, messages, emails, campaigns, workflows, forms, surveys, funnels, products,
  invoices, payments, tags, custom fields, custom objects, notes, tasks, or social posts. Also
  use for "look up my contacts", "add a lead", "move a deal", "list my pipelines", "what's in my
  CRM", "build a workflow", or any GHL automation. Prefer the CLI over raw API calls — it is
  token-efficient, credential-safe, and gates every write.
---

# rlu-ghl — GoHighLevel control from the CLI

`rlu-ghl` is the **primary, token-efficient** way to operate a GoHighLevel account. The agent
calls it via **Bash**; only short, pre-formatted output enters context. It wraps the same typed
capabilities as the MCP server through a 3-tier dispatcher (public API → internal API → browser).

## Before anything: check readiness
```bash
rlu-ghl auth status        # shows redacted creds + which tiers are ready
```
If it reports a config error, the user must set `GHL_API_KEY` (a `pit-…` token) and
`GHL_LOCATION_ID` in `~/.rlu-ghl/.env`. Never ask for or echo the raw token back.

## Discover capabilities (don't guess tool names)
```bash
rlu-ghl tools list -s contact          # filter by substring
rlu-ghl tools list -c opportunities    # filter by category
rlu-ghl tools list -a write            # only write tools
```

## Read data (safe, default)
```bash
rlu-ghl call search_contacts '{"limit":5}'
rlu-ghl call get_contact '{"contactId":"<id>"}'
rlu-ghl call search_opportunities '{"limit":5}'
```
Output is a compact summary. Add `--json` when you need the raw object to extract a field.

## Writes are GATED — never bypass the gate
Every create/update/delete is blocked by default. The workflow is **always**:
1. **Preview first** with `--dry-run` and show the user what would change:
   ```bash
   rlu-ghl call create_contact '{"firstName":"Ada","email":"ada@x.io"}' --dry-run
   ```
2. **Only after the user confirms**, execute with `--yes`:
   ```bash
   rlu-ghl call create_contact '{"firstName":"Ada","email":"ada@x.io"}' --yes
   ```
Do NOT pass `--yes` without explicit user confirmation. Destructive tools (delete_*) deserve an
extra, explicit confirmation.

## Tiers & workflows
- `--tier 1` forces the public API; the dispatcher auto-selects and **reports which tier served
  each call**. Tier 2 (internal API) + Tier 3 (browser) are live — activate per-user with
  `rlu-ghl auth login`, refresh the ~1h token with `rlu-ghl auth refresh` (headless, no re-login).

## Beyond the public API (Tier 2 — needs a harvested session token)
The internal API does what the public API can't. All write-gated (`--dry-run`/`--yes`):
- **Workflows WITH steps**: `workflow inject '<json>'` (explicit steps), `workflow build-ai "<prompt>"`
  (natural language), `workflow update <id> '<json>'`, `workflow create-folder`.
- **Workflow lifecycle & triggers (Tier 2, live-verified)**: `workflow publish <id>` /
  `workflow unpublish <id>` (the only working unpublish — full-object status flip),
  `workflow trigger list|rm|dedupe <id>` (repeated `update` re-POSTs triggers → use `dedupe` to
  collapse duplicates). NOTE: a `contact_tag` trigger's specific tag can't be set via API (server
  drops it) — set the tag in the UI, OR use a **Super Agent `tag` trigger** which IS fully
  programmable (below). See `references/workflow-triggers` notes in `super-agents.md`/`ask-ai.md`.
- **Complete builder catalog (72 native + 73 built-in premium/app actions · 56 triggers · 33 filter
  operators)** — browse before you build, never guess a key: `workflow catalog`, `workflow actions
  [filter]`, `workflow triggers [filter]`, `workflow describe <type>` (kind + category + field schema;
  covers Voice AI, Communities, AI Actions, Conversation AI…), `workflow filters` (If/Else + trigger
  operators), `workflow validate '<json>'` (pre-flight before inject). The injectable `type` is the
  catalog key (Send Email = `email`, not `send_email`). Third-party app actions (Notion, Klaviyo…)
  come from `apps actions`. Extracted from GHL's own bundle + assets API
  (`scripts/extract-builder-catalog.mjs`, `extract-app-actions.mjs`; reproducible). **Advanced
  workflows — branches, conditions/filters, custom webhooks: read
  `references/building-advanced-workflows.md`** (verified `if_else`/`custom_webhook` schemas;
  multi-branch via `build-ai`). Grounded semantics in `references/docs-research/*`.
- **Build a workflow from a description (the loop):** when the user says "build me a workflow that…",
  (1) `workflow templates` — if one fits, `workflow template <name> --set k=v --inject --dry-run`
  then `--yes`; (2) else compose from the catalog, `workflow validate '<json>'`, `inject --dry-run`,
  then `--yes`; (3) document with `workflow note add`. Templates: speed-to-lead, nurture-5touch,
  review-request, webhook-enrich, vip-gate, reactivation. See §0 of
  `references/building-advanced-workflows.md`. Always validate + dry-run before `--yes`.
- **Super Workflows (the MASTER snapshot, 30 advanced workflows):** `workflow super list | show
  <name> | deploy <name> | deploy-all`. `deploy-all` creates a "Super Workflows" folder + injects
  all 30 (verified, each documented). Affiliate-ready, reusable via `{{custom_values.*}}`. See
  `references/super-workflows.md`.
- **Document workflows with notes + images**: `workflow note add <wf> "<html>" [--color]`,
  `workflow note list <wf>`, `workflow note rm <wf> <id>` — sticky-note annotations on the canvas
  (HTML content embeds images via `<img>`). Gated writes. See `references/internal-api.md`.
- **AI Agents (Agent Studio)**: `agent list|get|graph` (read — node graph: LLM brain, MCP/API tools,
  router; voice = Retell). New-agent creation is paused by GHL. See `references/ai-agents.md`.
- **Super Agents (prompt-built agents)**: `super-agent list|get|build "<prompt>"|publish|run`, and
  **scheduling/triggers** (fully programmable): `super-agent schedule <id> --cron|--every|--once|--clear`,
  `super-agent trigger list|add|rm <id>` — an agent fires on `chat` OR non-chat triggers
  (`tag`/`schedule`/`opportunity_created`/`appointment_booked`/…), so it can hook the same funnel
  events as workflows AND run on a cron. Config persists via the CLI (tag trigger tagNames stick,
  unlike workflow triggers). See `references/super-agents.md`.
- **"Ask AI" (in-app copilot) & scheduling**: Ask AI (the `/ask-ai` assistant) has **no API** —
  it's a Firestore/Anton UI layer over the same surface rlu-ghl controls. Don't automate it; run
  the equivalent rlu-ghl command instead. To **schedule** GHL automation programmatically, use a
  **Super Agent `schedule` trigger** (Once/interval/cron), NOT Ask AI's UI-only "Scheduled Tasks".
  Super Agents also now trigger on Lead-tag / Opportunity / Appointment / Contact / Form events —
  same hooks as workflows. See `references/ask-ai.md` and `references/super-agents.md`.
- **AI Studio (Vibe websites)**: `vibe list|get`, `vibe create "<prompt>" --yes` (prompt → website),
  `vibe chat <id> "<msg>"`. **Edit the site's code directly with ZERO AI credits**: `vibe files|file`
  (read source), `vibe pull <id> [dir]` (download all), `vibe edit <id> <path> --file … --yes` /
  `vibe push <id> <dir> --yes` (write via `/edit-code`), `vibe routes`, `vibe sandbox` (preview URL),
  `vibe rebuild`, and **`vibe publish <id> --yes`** (ship live → `{slug}.vibepreview.com`). A Vibe
  project is a full Vite+React+shadcn codebase — edit meta/SEO, components, copy directly. Power loop:
  pull → edit → push → rebuild → publish (verified live: a hand-built landing page shipped to
  `rocket-launcher-land.vibepreview.com`). Preview/published sites are behind Cloudflare — screenshot
  headful. See `references/ai-studio.md`.
- **Apps/integrations**: `apps list` (23 installed: Notion, Typeform, Klaviyo, Vapi.ai…),
  `apps actions [app]` (each action's `key` = workflow action `type` + input schema). Wire into a
  workflow via `inject` using the action key.
- **Dashboards & widgets**: `dashboard list|get <id>|catalog` (read — 21 data modules + custom
  elements), `dashboard data <modulePath> '<json>'` (pull live metrics: ads, revenue, contacts…),
  and gated writes `dashboard create <title>`, `dashboard embed <id> <url-or-iframe> [--type url|iframe]`
  (the custom-code element — embed any page/panel/voice-commander into a dashboard), `dashboard rename`,
  `dashboard delete` (double-gated). **`dashboard build-social [title]`** = one command that builds a
  ready-made Social Media dashboard (Social Planner KPIs + per-platform donuts + daily trends, live data).
  Real data widgets (numeric/donut/line) are wired via `addDataWidgets` — generalises to any module
  (funnel/ads/payments…). Full CRUD live-verified. See `references/dashboards.md`.

## Rebuild any website as a GHL-superpowered site (the upsell engine)
`rlu-ghl rebuild` turns any business URL into a GoHighLevel (Vibe) site with native CRM features
baked in — the reason a prospect buys GHL over Lovable/Bolt. It is driven by the **`ai-web-designer`
skill** (auto-triggers when a user pastes a URL with rebuild intent), which **loads a taste skill**
(vendored `skills/taste-skill/`, MIT — leonxlnx; e.g. `taste-skill`/`gpt-tasteskill` for premium,
`minimalist-skill`, `soft-skill`, `brutalist-skill`, `redesign-skill`) so every Vibe site is built
to Awwwards-level craft, not a template. Any Vibe build (`vibe create`/`rebuild`) should pick a taste
skill for the design language. Pipeline (gated writes):
- `rlu-ghl rebuild extract <url>` — fetch + inventory the source (name, NAP, palette/fonts, site-builder,
  schema) → `extraction.json/.md`.
- `rlu-ghl rebuild ghl-features <category>` — the GHL Superpower Layer + **ready embed snippets wired to
  the account's real calendar/form/survey IDs** (booking, lead form, chat/Voice-AI). The upsell, executable.
- `rlu-ghl rebuild plan <slug>` — scaffold `blueprint.md`; the agent completes it + compiles `site/`.
- `rlu-ghl rebuild build <slug> --new --yes` — push the compiled site into a Vibe project (0 AI credits).
- `rlu-ghl rebuild publish <slug> --yes` — ship live + capture the public reference URL.
- `rlu-ghl rebuild verify <url>` — JSON-LD / meta / structure + GHL-layer checks.
- `rlu-ghl rebuild discover|batch` — Google-Maps ingest seam (Apify pending; manual/`--from` today).
See `skills/ai-web-designer/` and `references/ghl-native-embeds.md`.

## Rules of engagement
- Token efficiency: rely on the compact default output; only reach for `--json` when you must
  read a specific value. Keep raw dumps out of the conversation.
- Never fabricate a tool name or endpoint — list tools to find the right one.
- Never print secrets; the CLI already redacts them.
- One location per invocation; `GHL_LOCATION_ID` is required (no default).

See `references/` for the CLI reference, the tier model, and common recipes.
