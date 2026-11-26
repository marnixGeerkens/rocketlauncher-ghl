# Lead Miner integration (`rlu-ghl leads`)

RocketLauncher **Lead Miner** is a first-party app (built with ChatGPT Sites, hosted on Cloudflare
Workers with a D1 database) that drives Apify's Google-Maps scraper plus BuiltWith and pushes the
results into GoHighLevel as contacts, tags and opportunities.

It is installed inside a GHL location as a **dashboard `object-embed` widget**, so by default it is
only usable by hand. The `leads` command group drives the *same* REST API the iframe uses, which
makes every dashboard action scriptable and available to agents over MCP.

- Production origin: `https://rocketlauncher-lead-miner.marnix-geerkens.chatgpt.site`
  (override with `--app-origin` or `LEADMINER_ORIGIN`)
- Reference install: location **Master Snapshot** `<MASTER_SNAPSHOT_LOCATION_ID>`, dashboard
  `6a8f141824a86c5bb9927c32`

## How the install works

One dashboard, one widget:

```jsonc
{
  "identifier": "object-embed",
  "chartType": "objectWidget",
  "objectWidgetOptions": {
    "title": "RocketLauncher Lead Miner",
    "type": "url",
    "textInput": "https://…chatgpt.site/embed?locationId={{location.id}}&embedKey={{ custom_values.lead_miner_embed_key }}"
  },
  "layout": { "w": 12, "h": 25 }
}
```

`{{location.id}}` and `{{ custom_values.lead_miner_embed_key }}` are rendered by GHL before the
iframe loads, so the widget carries both the tenant identity and its secret. `leads install`
recreates exactly this shape with `dashboard create` + `dashboard embed`.

## Authentication

Two paths. **The CLI always uses the first.**

1. **Embed key (no writes).** Read `lead_miner_embed_key` from the location's custom values with the
   location's own PIT, then `POST /api/session/embed {locationId, embedKey}` → an opaque bearer
   token valid 8 hours. This is byte-for-byte what the dashboard iframe does.
2. **PIT connect (writes!).** `POST /api/session/connect {locationId, token}` also returns a
   session, but it **re-provisions and rotates** the `lead_miner_embed_key` custom value every time
   it is called. Exposed only as `leads connect --repair`, gated behind `--yes`, and never called
   implicitly — a stray rotation would silently invalidate anything holding the old key.

Sessions are cached per location at `~/.rlu-ghl/leadminer/<locationId>.json` (mode 600) and
refreshed automatically on expiry or a 401. The PIT comes from `--pit`, `GHL_LEADMINER_PIT`, the
per-location store `~/.rlu-ghl/locations/<locationId>.env`, or `GHL_API_KEY` when it matches.

## API surface

Base = the app origin. `Authorization: Bearer <session>`. Every response is enveloped as
`{data}` or `{error:{code,message,action,retryable}}` — the CLI surfaces `action` verbatim, because
the app's remediation text is usually the exact fix.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/session/embed` | locationId + embedKey → session (no writes) |
| POST | `/api/session/connect` | locationId + PIT → session **and rotates the embed key** |
| GET/PUT | `/api/settings` | credentials, default tags/pipeline/stage, dedupe, spend cap, retention |
| GET | `/api/catalog/destinations` | pipelines + stages + assignable users |
| GET | `/api/catalog/categories` | Google Maps category catalogue |
| GET | `/api/pricing` | live Apify unit prices |
| POST | `/api/runs` | dispatch a search (body = the search wizard payload) |
| GET | `/api/runs` · `/api/runs/{id}` | run list / detail incl. estimated vs actual cost |
| POST | `/api/runs/{id}/sync` | poll Apify and ingest — the dashboard's progress driver |
| GET | `/api/runs/{id}/results?q=&limit=&offset=` | the leads, with `contactId` + `pushStatus` |
| GET | `/api/runs/{id}/export` | CSV (not enveloped) |
| POST/GET | `/api/runs/{id}/push` | push to GHL (20 leads per call, self-continuing) / progress |
| POST | `/api/runs/{id}/retry` | requeue a FAILED/STALLED/PARTIAL run |
| GET | `/api/runs/{id}/map` | Apify's rendered results map |
| GET/POST | `/api/schedules` | recurring searches (creates real Apify task + schedules + webhook) |
| PUT/DELETE | `/api/schedules/{id}` | update (also pause/resume) / delete + provider cleanup |
| POST | `/api/schedules/{id}/run` | dispatch a schedule now |
| POST | `/api/provision` | seed the lead custom fields, lead tags and the Lead Miner pipeline |
| GET/PUT | `/api/field-mappings` | source key → GHL custom-field mapping |

### Run lifecycle

`QUEUED → MAPS_RUNNING → MAPS_INGESTING → [BUILTWITH_RUNNING] → READY → PUSHING → COMPLETED`,
with `PARTIAL`, `FAILED`, `ABORTED` and `STALLED` as the other terminal states. `--watch` polls
`/sync` every 6 s until the status is terminal.

### Search payload guardrails

`src/leadminer/search.ts` mirrors the app's zod contract so a bad search fails locally:

- a search term or a start URL is required;
- exactly one location mode — simple (`--where`), structured (`--country/--city/…`) or custom
  (`--geojson`); postal code combines with country only;
- `--reservations/--order-online/--web-results/--directories` need `--details`;
- `--enrich` collects personal data, so it needs `--gdpr-consent`; `--departments` and
  `--verify-emails` need `--enrich`;
- an unbounded search needs `--max` or `--cap`;
- `--create-opportunity` needs both `--pipeline` and `--stage`.

## Command surface

```
rlu-ghl leads connect  [--repair]        session; --repair rotates the embed key (gated)
rlu-ghl leads status                     credentials, month-to-date spend vs cap, embed health
rlu-ghl leads destinations               pipelines, stages, assignable users
rlu-ghl leads search <terms...>          dispatch a paid search  (--watch to follow it)
rlu-ghl leads runs | run <id> [--watch]  run list / detail
rlu-ghl leads results <runId> [-q …]     search the leads (+ --unpushed --has-email --flag)
rlu-ghl leads export <runId> [file]      CSV
rlu-ghl leads push <runId> [--wait]      push into the CRM
rlu-ghl leads tag <runId> --add a,b      tag the resulting contacts
rlu-ghl leads email <runId> --subject … --body …
rlu-ghl leads trigger <runId> --workflow <id> | --agent <id> | --askai-task <id>
rlu-ghl leads provision                  seed fields, tags and the pipeline
rlu-ghl leads schedule list|create|run|pause|resume|rm
rlu-ghl leads pipeline <terms...>        search → watch → push → tag → activate, one command
rlu-ghl leads install --location <id>    replicate the dashboard into another sub-account
```

Every command takes `--location <id>` (default `GHL_LEADMINER_LOCATION`, then `GHL_LOCATION_ID`).
Anything that spends money or writes to the CRM previews under `--dry-run` and refuses to run
without `--yes`; `schedule rm` also needs `--force`.

`{{business}}`, `{{email}}` and `{{contactId}}` are substituted in email subject and body.

### Worked example

```bash
# preview, then run a capped search and follow it
rlu-ghl leads search "dentist" --where "Hasselt, Belgium" --max 5 --cap 0.10 \
  --tags "cli-test" --location <MASTER_SNAPSHOT_LOCATION_ID> --dry-run
rlu-ghl leads search "dentist" --where "Hasselt, Belgium" --max 5 --cap 0.10 \
  --tags "cli-test" --location <MASTER_SNAPSHOT_LOCATION_ID> --yes --watch

rlu-ghl leads push <runId> --location <MASTER_SNAPSHOT_LOCATION_ID> --yes --wait
rlu-ghl leads tag  <runId> --add "cli-verified" --location <MASTER_SNAPSHOT_LOCATION_ID> --yes

# or all of it in one gated command
rlu-ghl leads pipeline "roofer" --where "Hasselt, Belgium" --max 20 --cap 0.50 \
  --website withoutWebsite --builtwith --tags "no-website-lead" \
  --then-tag "outreach-wave-1" --then-workflow <workflowId> --yes
```

## MCP tools

The same functions are registered as 14 MCP tools (`leadminer_status`, `_search`, `_runs`, `_run`,
`_results`, `_push`, `_tag`, `_email`, `_trigger`, `_provision`, `_schedules`, `_schedule_create`,
`_schedule_run`, `_schedule_delete`) in `src/tools/leadminer-tools.ts`. Writes carry
`access: write` (`_schedule_delete` carries `delete`) so the MCP confirm gate applies.

## Layout

| File | Role |
|---|---|
| `src/leadminer/client.ts` | sessions, cache, the enveloped HTTP wrapper, one function per endpoint |
| `src/leadminer/search.ts` | flags → search payload, guardrails, recurrence compilation |
| `src/leadminer/activate.ts` | tag / email / workflow / Super Agent / Ask AI over a run's contacts |
| `src/cli/leads.ts` | the `leads` command group and its safe-mode gate |
| `src/tools/leadminer-tools.ts` | the MCP face of the same functions |
| `tests/leadminer.test.ts` | payload mapping, every guardrail, recurrence, session freshness |

## Notes

- The app holds its own Apify and GHL credentials, encrypted per tenant in its D1. The CLI never
  sends an Apify token; connect it once in the dashboard's Settings screen.
- Personal data (`leads[]` enrichment records) is purged from the app after
  `personalRetentionDays` and cleared on push.
- Lead Miner is a first-party service, not a GHL tier. Its own calls bypass the 3-tier dispatcher;
  the CRM side effects (`tag`, `email`, `trigger --workflow`) run on Tier 1 against the leads
  location's PIT.
