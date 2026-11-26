# GHL AI Studio — Super Agents (Tier 2, live-verified 2026-06-25)

GHL's new prompt-built AI agents ("Super Agents", internal codename **Anton**). A single prompt
generates a complete, runnable agent (model + system prompt + capabilities + skills + triggers +
starter prompts) and **auto-saves** it. Everything below was captured + replayed from a logged-in
session against location `<MASTER_SNAPSHOT_LOCATION_ID>` (master snapshot account). All endpoints returned
2xx live.

UI route (white-label `app.rocketlauncher.ai`, also `app.gohighlevel.com`):
`/v2/location/{loc}/ai-agents/agent-studio/super-agents/agent/new`
Micro-frontend: `appcdn.leadconnectorhq.com/ai/superagents/355/remoteEntry.js`
(distinct from the OLD `agent-studio` node-graph agents — see `ai-agents.md`).

## Auth & base
- **Base:** `https://services.leadconnectorhq.com/agent-studio`
- **Auth:** Tier-2 harvested User JWT (`cookie:access-token-v2`, `authClass:User`).
- **Headers:** `authorization: Bearer <jwt>`, `channel: APP`, `source: WEB_USER`,
  `version: 2021-07-28`, `content-type: application/json`,
  `origin/referer: https://app.gohighlevel.com`.
- `companyId` (agencyId) for this account: `<YOUR_AGENCY_COMPANY_ID>`.

## Endpoints (all live-verified)

| # | Method | Path | Body | Result |
|---|--------|------|------|--------|
| 1 | GET  | `/super-agent/agents?locationId=&limit=&offset=` | — | list agents |
| 2 | GET  | `/super-agent/agents/{id}?locationId=` | — | full agent (incl. `config`) |
| 3 | POST | `/super-agents/build` | `{message, context:{locationId, companyId}, mode:"fast"}` | **SSE**, generates + **auto-saves** an agent |
| 4 | PUT  | `/super-agent/agents/{id}` | `{locationId, config}` | update config → 200 |
| 5 | POST | `/super-agent/agents/{id}/publish` | `{locationId}` | publish draft → 201 |
| 6 | POST | `/super-agent/agents/{id}/execute` | `{message, locationId}` | **SSE** run/test the agent → 201 |
| 7 | GET  | `/super-agent/agents/{id}/versions?locationId=` | — | versions `[{versionId, state:"staging"|"published", isPublished, versionName}]` |
| 8 | GET  | `/super-agent/agents/{id}/sessions?locationId=` | — | chat sessions |
| 9 | POST | `/agents/anton/session` | `{sessionId, locationId}` | create chat session |
| 10 | GET | `/plugins?locationId=` | — | plugin (skills/MCP) catalog |
| 11 | GET | `/plugins/{slug}?locationId=` | — | plugin detail incl. `skills[]` |

Note path inconsistency in GHL's API (verbatim): build/list use **`/super-agents`** (plural) and
**`/super-agent`** (singular) respectively. `DELETE /super-agent/agents/{id}` is expected but not
yet verified.

## Agent record shape
```
{ id, locationId, agencyId, config, status:"draft"|"published",
  isOotb, antonSessionId, sdkAgentRef, deleted, versionId,
  hasPublishedVersion, hasUnpublishedChanges, createdAt, updatedAt }
```

## `config` schema (the whole agent)
```jsonc
{
  "name": "Social Media Manager",
  "description": "…",
  "model": "anthropic/claude-sonnet-4-6",        // GHL runs Claude Sonnet 4.6
  "systemPrompt": "…full instructions…",
  "tools": ["web_search", "image_generation"],   // built-in capabilities (toggles)
  "triggers": [
    { "type":"chat", "name":"Chat Started", "enabled":true, "config":{},
      "triggerMessage":"A new chat conversation has started…" }
  ],
  "contextManagement": { "strategy":"summarize", "keepRecentTurns":10, "compactionThreshold":0.9 },
  "reasoning": { "effort":"medium" },             // low | medium | high
  "plugins": [                                    // skills + MCP connectors
    { "slug":"default", "name":"Default", "skills":[], "allSkills":true }
  ],
  "starterPrompts": [ { "label":"…", "prompt":"…" } ]
}
```
To change anything programmatically: GET the agent, mutate `config`, `PUT` it back, then `POST …/publish`.

## Trigger types — Super Agents fire on events + schedules (captured 2026-07-22)

A Super Agent is no longer chat-only. `config.triggers[]` accepts **9 trigger types** (UI:
agent editor → Triggers → "Add trigger"). Each trigger is
`{ type, name, enabled, triggerId, config:{…} }`. The `config` object is the **union of all
trigger-type fields** (verified live on the Maps Lead Agent's trigger record):
`{ formIds, tagNames, tagAction, calendarIds, appointmentStatuses, schedule, pipelineIds, stageIds, opportunityStatuses }`
— each type uses the subset below (unused fields stay `null`).

**GHL rule (server-enforced):** an agent runs on `chat` ALONE **or** on a combination of NON-chat
triggers — never both. Adding any non-chat trigger drops the `chat` trigger (the rlu-ghl helpers
do this automatically). Verified `type` enum (leaked by the server's 400):

| `type` | Fires when | config fields |
|---|---|---|
| `chat` | Super Agents chat / Ask-AI invoke | — |
| `form` | a form is submitted | `formIds` |
| `tag` | a tag is added/removed on a contact | `tagNames`, `tagAction` (`added`/`removed`) |
| `schedule` | one-time or recurring time | `schedule` (see below) — **byte-captured** |
| `appointment_booked` | a customer books an appointment | `calendarIds` |
| `appointment_status` | appt status changes | `calendarIds`, `appointmentStatuses` |
| `contact_created` | a new contact is created | — |
| `opportunity_created` | a new opportunity is created | `pipelineIds`, `stageIds` |
| `opportunity_status_changed` | opp status/stage changes | `pipelineIds`, `stageIds`, `opportunityStatuses` |

The trigger object: `{ type, name, enabled, config:{…}, triggerMessage }`. `config` is the union
`{ formIds, tagNames, tagAction, calendarIds, appointmentStatuses, schedule, pipelineIds, stageIds, opportunityStatuses }`
(unused fields `null`). `type` enum verified; non-schedule `config` FIELD names captured from a
live trigger — verify field population when first wiring one.

### `config.schedule` — three modes (byte-captured 2026-07-22)
```jsonc
{ "mode":"once",     "startDate":"2026-07-22", "startTime":"10:00", "timezone":"Europe/Brussels" }
{ "mode":"interval", "intervalValue":1, "intervalUnit":"day",  // minute|hour|day|week|month
  "specifyDaysOfWeek":false, "startDate":"…", "startTime":"HH:MM",
  "endCondition":{ "type":"never" },                            // never | on_date{date} | after_runs{runs}
  "timezone":"Europe/Brussels" }
{ "mode":"cron",     "cronExpression":"0 */5 * * *", "timezone":"Europe/Brussels" }  // 5-field cron
```
The schedule trigger carries `triggerMessage:"Scheduled run triggered at {{run_time}}. …"`.

### rlu-ghl commands (Tier 2, gated)
```bash
rlu-ghl super-agent trigger list <agentId>
rlu-ghl super-agent schedule <agentId> --cron "0 9 * * 1-5" --tz Europe/Brussels --yes
rlu-ghl super-agent schedule <agentId> --every 1d --at 08:00 --tz UTC --yes     # interval
rlu-ghl super-agent schedule <agentId> --once 2026-08-01 --at 09:00 --yes       # one-time
rlu-ghl super-agent schedule <agentId> --clear --yes                            # remove schedule
rlu-ghl super-agent trigger add <agentId> tag '{"tagNames":["google-maps-lead"],"tagAction":"added"}' --yes
rlu-ghl super-agent trigger rm  <agentId> schedule --yes
```
Add `--publish` to a schedule/trigger command to publish immediately (a schedule only fires once
the agent is published). `schedule`/`trigger add` of a non-chat type removes `chat` automatically.

> **Big deal for the lead system:** the `tag` / `opportunity_*` / `appointment_*` triggers let a
> Super Agent hook the **same funnel events as workflows** (e.g. `tag google-maps-lead` → run an
> agent), and `schedule` runs reports/sweeps on a cron — programmatically, not via Ask AI's
> Firestore-only "Scheduled Tasks" (see `ask-ai.md`). Prefer this for any automated scheduling.

## `/build` SSE event stream (endpoint #3)
Order: `conversation_started` → `generating` → `thinking_delta`×N → `thinking_done`
→ `output_delta`×N (concatenate `.delta` → JSON `{reply, followUpQuestion, config}`)
→ `config_partial`×N → `config_update` (full `config`) → `conversation_complete`
→ **`agent_saved` `{id, hasPublishedVersion, hasUnpublishedChanges}`** → `done` `{agentId, durationMs, mode}`.
`agent_saved.id` / `done.agentId` is the created agent. ~25s for `mode:"fast"`.

## `/execute` SSE event stream (endpoint #6)
Events: `session` → `reasoning_delta`×N → `text_delta`×N → `completed`.
Concatenate `text_delta.delta` for the agent's reply. This is how to run/test an agent headlessly.

## Plugins = skills + MCP catalog (endpoint #10/11)
`authKind` tells you the connector type:
| slug | authKind | conn | skills | note |
|------|----------|------|--------|------|
| `default` | `crm_internal` | single | **26** | built-in CRM skills (Contacts, Calendars, Campaigns, Blogs, Associations, Brand Boards…) |
| `leadconnector` | **`external_mcp`** | single | (MCP) | CRM over MCP, `authMode:"session_forward"`, has `apiBaseUrl` |
| `google` | `oauth_vendor` | multi | — | Drive/Sheets/Gmail/Analytics (needs OAuth connect) |
| `google-calendar` | `oauth_vendor` | multi | — | calendar CRUD |
| `slack` | `oauth_vendor` | multi | 1 | Slack Messages |

- **MCP = a plugin with `authKind:"external_mcp"`.** Attach by adding the plugin to `config.plugins[]`.
  `session_forward` means it reuses the caller's GHL session (no separate creds).
- A skill is `{slug/name, description, …}` inside a plugin. Select specific skills, or `allSkills:true`.
- OAuth vendor plugins require an account connection (`connectionStatus`) before use.
- Custom arbitrary-URL MCP (like the OLD agent-studio `toolNode type:"mcp"` Apify connector) is
  **not** exposed in the Super-Agent plugin catalog as of this capture — curated list only.

## Snapshot / resale path
No per-agent snapshot endpoint. Super Agents live inside the location, so they travel with the
**location-level GHL snapshot** (Settings → Snapshots / partner link). Build agents in the master
snapshot account → snapshot the location → distribute via affiliate/partner link. This is the
"sell them like cookies" mechanism.

## Programmatic factory (verified end-to-end)
1. `POST /super-agents/build` with a prompt → agent auto-created (draft).
2. (optional) `GET …/{id}` → tweak `config` (model, skills, plugins/MCP, starterPrompts, capabilities) → `PUT …/{id}`.
3. `POST …/{id}/publish` → live.
4. `POST …/{id}/execute` → run/QA headlessly.
5. Snapshot the location to package + resell.

Capture scripts: `scripts/capture-super-*.mjs`, `scripts/probe-super-*.mjs`.
Raw evidence: `~/.rlu-ghl/sessions/default/explore/super-*/`.
