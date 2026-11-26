# Tier 2 — internal API (discovered surface)

> The internal API is undocumented and fragile. These notes are **discovered at runtime** from a
> user's own logged-in session (capture-and-replay) — never hardcode tokens, and re-verify on
> breakage. No secrets are recorded here.

## Workflows
- **Host:** `https://backend.leadconnectorhq.com`
- **Path:** `/workflow/{locationId}`
- **List:** `GET /workflow/{locationId}`
- **Create:** `POST /workflow/{locationId}` with a JSON body (`content-type: application/json`).
  Body shape = workflow trigger + `actions[]` (captured from the user's own Save action).

## Pipelines (opportunity pipelines + stages) — ✅ live-verified 2026-06-23
The public API only **lists** pipelines (`GET services…/opportunities/pipelines`). Create/update/
delete are live on the **public host** but gated by a `pipelines.write`/`pipelines.create` scope
added ~2026-06-15 — a default PIT lacks it, so use the harvested **User JWT** (`authClass: User`).
- **Host:** `https://services.leadconnectorhq.com` (NOT backend.)
- **Create:** `POST /opportunities/pipelines` → `201 { pipeline:{ id, stages:[{id,name,position,…}] } }`
  body: `{ name, locationId, stages:[{name,position,stageWinProbability,showInFunnel,showInPieChart}], showInFunnel, showInPieChart }`
  (server assigns stage ids + default win prob if omitted.)
- **Update:** `PUT /opportunities/pipelines/{id}` (send existing stage ids to preserve them).
- **Delete:** `DELETE /opportunities/pipelines/{id}?locationId={loc}` → `200 {success:true}`.
- Headers: `authorization: Bearer <User JWT>`, `Version: 2021-07-28`, `channel: APP`, `source: WEB_USER`.
- locationId in the **body** scopes the write to a sub-account (agency User token acts cross-account) —
  verified the pipeline lands only in the target loc, not the agency's own.
- Reusable creator: `rl-master-snapshot/pipelines/create-pipelines.mjs` (idempotent on name).

## Private Integration tokens (PITs) — ✅ live-verified 2026-06-30 (create→token-works→delete)
The public API CANNOT create a Private Integration Token; it's UI-only (Settings → Private
Integrations). Decoded from the user's own session and proven end-to-end (created a 154-scope PIT
on a sub-account, used it for a Tier-1 `GET /locations/{loc}` → 200, then deleted it).
- **Host:** `https://backend.leadconnectorhq.com`. Auth = **RS256 User access token** (mint below).
  Headers: `authorization: Bearer <User JWT>`, `version: 2021-07-28`, `channel: APP`, `source: WEB_USER`.
- **List:** `GET /marketplace/private-integration/location/{loc}` → `[{ _id, name, description,
  scopes:[…], activeToken:"pit-xxxx****" (MASKED), createdBy, createdAt, lastUsed }]`.
- **Create:** `POST /marketplace/private-integration/location/{loc}`
  body `{ name, description, scopes:[…], locationId }` → `201 { _id, name, scopes,
  activeToken:"pit-…" }`. ⚠️ The FULL `pit-` token is returned **only here, once** — persist it
  immediately or it's unrecoverable (list masks it).
- **Delete:** `DELETE /marketplace/private-integration/location/{loc}/integration/{id}` → `200`.
  (Note the extra `/integration/` segment — `…/location/{loc}/{id}` 404s.)
- **Limit:** hard cap **5 per location** (`400 "No of 5 private integrations per location has
  been reached"`). `locationId` is REQUIRED in the body (422 "locationId should not be empty").
- **Full scope catalog (154)** bundled at `src/tier2/data/private-integration-scopes.json` so
  "all scopes" works without copying an existing integration.
- Code: `src/tier2/private-integrations.ts`. CLI: `rlu-ghl pit list|scopes|create|delete`,
  `rlu-ghl provision --loc <id> --yes` (create all-scope PIT + save), `rlu-ghl clients`.
  Per-location PIT saved to `~/.rlu-ghl/locations/<loc>.env` (mode 600) + `index.json` registry.
### Sub-account create — ✅ SOLVED (Tier-1, agency PIT) — used to build the 14 "Agency AI <lang>" subs 2026-06-26
Sub-account create is **Tier-1 public API**, NOT internal. The catch is the **auth**: it needs an
**agency-level Private Integration Token** (company scopes incl. locations) in `GHL_API_KEY` — the
per-location User JWT is rejected here (`POST backend…/locations/` → 401; the backend User JWT only
serves reads like `GET /locations/search`). With the agency PIT:
- **Create:** `POST https://services.leadconnectorhq.com/locations/`
  body `{ name, companyId, country, timezone, snapshotId? }` → new location `{ id }`.
  (`create_location` tool; `snapshotId` loads a full snapshot = "everything".)
- **Proven recipe** (the YouTube language fleet): agency PIT in `GHL_API_KEY`, then
  `for L in EN ES FR …; do rlu-ghl --yes call create_location '{"name":"Agency AI '$L'","companyId":"<agency>","country":"BE","timezone":"Europe/Brussels"}'; done`.
- **CLI:** `rlu-ghl location create --name … --company-id <agency> [--snapshot <id>] --yes`, or
  end-to-end `rlu-ghl provision --create-subaccount --company-id <agency> --name "Client" --yes`
  (creates the sub-account with the agency PIT, then adds an all-scope PIT with the session token).
- ⚠️ The agency PIT is a SECRET — keep it in `~/.rlu-ghl/agency/pits.json` (chmod 600, gitignored,
  outside the repo). Never commit it; the code only ever reads it from `GHL_API_KEY`/env.

## Headless token mint (refresh → access, ~30-day window) — ✅ verified 2026-06-30
The harvested User access token lasts ~1h; re-harvesting via browser hourly is the old pain. The
two refresh tokens captured at login last ~30 days and exchange for a fresh access token headlessly:
- **Mint:** `POST /oauth/2/login/token`  header `refresh-token: <V1 HS256 refresh>` (cookie
  `refresh-token-v1`)  body `{ refreshTokenV2: <V2 RS256 refresh> }` (cookie `refresh-token-v2`)
  → `{ authToken: <RS256 User access ~1h>, refreshToken: <V2 refresh ~30d>,
  jwt / v1JWTs.{jwt,refreshJwt}: <HS256 V1 access/refresh> }`. `authToken` is the API Bearer.
- Refresh tokens may rotate → persist the fresh ones back to `tokens.json`.
- Code: `src/tier2/auth.ts` (`mintAccessToken`, `ensureFreshToken`). CLI: `rlu-ghl auth mint`.
  `ensureFreshToken` reuses a cached minted token until ~2 min before expiry, else re-mints — so
  the PIT/provision commands run with no browser for the refresh-token lifetime.

## Voice AI agents + Actions (incl. MCP) — ✅ live-verified 2026-06-23
Host `https://services.leadconnectorhq.com`. Same internal headers as below (User JWT, channel APP, source WEB_USER).
- **List:** `GET /voice-ai/agents/all?locationId={loc}` → `{ agents:[…] }`.
- **Get one:** `GET /voice-ai/agents/{agentId}?locationId={loc}`. **`locationId` is REQUIRED** —
  without it → `403 {"message":"LocationId is required"}`. (CLI `voice-ai get` now passes it.)
- The agent doc carries actions both as one **unified `actions[]`** and as **denormalized typed arrays**:
  `callTransferActions, contactFieldActions, workflowActions, smsActions, customActions,`
  `agentTransferActions, capActions` (appointment/calendar), `mcpServers`.
- **Unified action object** (`actions[]`): `{ _id, actionType, name, agentId, locationId, agentProvider:"RETELL",`
  `authNeeded, actionParameters:{…}, meta:{createdByChannel} }`. `actionType` ∈
  `MCP | DATA_EXTRACTION | IN_CALL_DATA_EXTRACTION | CALL_TRANSFER | WORKFLOW | SMS | AGENT_TRANSFER | CAP | CUSTOM`.
- **Action resource (CRUD):** `…/voice-ai/actions/{actionId}?locationId={loc}` → 200 single action.
  OPTIONS on `/voice-ai/actions` + `/voice-ai/actions/{id}` → `GET,HEAD,PUT,PATCH,POST,DELETE`
  (collection GET 404s; create = POST to `/voice-ai/actions`). Write body = the unified action shape above.
- **MCP custom action** = an entry in the agent's `mcpServers[]`:
  `{ mcpId, name, url, timeoutMs, headers:[{key,value}], queryParams:[], actions:[{ _id, toolName,`
  `triggerPrompt, description, speakDuringExecution, speakAfterExecution, executionMessageDescription }] }`.
  Each selected MCP tool ALSO appears in the unified `actions[]` with `actionType:"MCP"` and
  `actionParameters.mcpId`/`toolName`. So "control MCP as a custom action" = upsert an `mcpServers[]`
  entry (server url + auth headers) and select tools → each becomes an `actionType:"MCP"` action.
  ⚠️ MCP server **auth headers are stored in plaintext** in the agent config (e.g. `Authorization: Bearer …`)
  and travel in any export/snapshot — scrub/rotate before distributing.

### Agent CRUD — ✅ live-verified 2026-06-23 (built 15-agent army in build loc)
- **Create:** `POST /voice-ai/agents?locationId={loc}` body `{ agentName, locationId }` → 201, server fills
  defaults (a Jessica/RETELL voice, `en-US`, ~2KB auto-generated prompt seeded from agentName+businessName).
- **Create RACE (gotcha):** the new agent has `isAgentCreationInProgress:true` and the backend keeps
  (re)generating its default prompt **asynchronously**. An immediate configure-PUT gets **silently
  clobbered** (welcome sticks, `agentPrompt` reverts to default). Poll
  `GET …/agents/{id}` until `isAgentCreationInProgress===false` (≈1–8 s) **before** PUT, or just PUT twice.
- **Update (configure):** `PUT /voice-ai/agents/{id}?locationId={loc}` — **strict whitelist**, NOT the full
  GET object. The GET doc has dozens of read-only props (`_id, meta, agentStatus, extractDataFields,
  actionIds, agentSettings, …`) → echoing them back = `422 "property X should not exist"`. Accepted body:
  `{ locationId, agentName, agentPrompt, agentWelcomeMessage, welcomeMessage,
  welcomeMessageMode:"ai_custom", businessName, voiceId, language }`.
  - **voice** = top-level **`voiceId` string** (NOT a `voice:{}` object — that 422s). Server resolves
    name/provider; provider may come back `RETELL` even for an ElevenLabs id. Valid ids from
    `GET /voice-ai/voices` (no locationId, else 422) or reuse ids already on existing agents.
  - **language** = **string** `"en-US"` (NOT `{code,name}`; `"English"` → `422 "valid language type"`).
  - `voiceSpeed`/`voiceTemperature` live in `agentSettings` → **not settable via this PUT** (rejected).
  - `PATCH` rejects `locationId` in body; use **PUT** (PUT requires it).
- **Action create:** `POST /voice-ai/actions?locationId={loc}` body
  `{ locationId, agentId, actionType, name, actionParameters }` → 201. Verified `actionParameters`:
  - `IN_CALL_DATA_EXTRACTION` / `DATA_EXTRACTION`: `{ contactFieldId, description, examples:[…], overwriteExistingValue:true }`
    (in-call = mid-conversation field write; plain DATA_EXTRACTION = post-call). Use **custom-field ids**;
    standard fields (email/phone) 422.
  - `WORKFLOW_TRIGGER`: `{ triggerPrompt, triggerMessage, workflowId }` — fires a Tier-2 workflow by id.
  - `SMS`: `{ triggerPrompt, triggerMessage, messageBody }` (merge tags OK in body).
- **Action delete:** `DELETE /voice-ai/actions/{id}?locationId={loc}&agentId={agentId}` → 204 (needs BOTH params).
- **CALL_TRANSFER ⚠️ schema NOT yet cracked:** every probed `actionParameters` shape (phoneNumber /
  transferNumber / transferTo{} / transferToType+Value / nested predefined / etc.) → generic
  `422 "Invalid actionParameters for the given actionType"`. No live example exists to copy. **Capture the
  real body from the GHL UI (DevTools) before wiring transfers** — prompts can still describe escalation.

## Required headers (observed)
| Header | Value |
|---|---|
| `authorization` | `Bearer <JWT>` — an RS256 user JWT (`eyJ…`), ~1h expiry. |
| `channel` | `APP` |
| `source` | `WEB_USER` |
| `content-type` | `application/json` |
| `accept` | `application/json, text/plain, */*` |
| `origin` | `https://client-app-automation-workflows.leadconnectorhq.com` |
| `referer` | `https://client-app-automation-workflows.leadconnectorhq.com/` |

## Auth notes
- Auth is `Authorization: Bearer <JWT>`. The JWT payload carries `authClassId` (the user id used
  as `updatedBy`), `channel`, `source`, and `iat`/`exp` (~1 hour lifetime).
- Because it's a real JWT (`eyJ…`), Tier-3 harvesting captures it from the logged-in session.
- Tokens rotate hourly; Tier 2 checks `exp` before use and falls through to Tier 3 (the in-app
  AI Workflow Builder) when expired / on 401.

## Create body (minimal, draft workflow)
Key fields observed: `name`, `status:"draft"`, `parentId:null`, `updatedBy:<userId>`,
`modifiedSteps:[]`, `deletedSteps:[]`, `createdSteps:[]`, `senderAddress:{}`,
`stopOnResponse:false`, `allowMultiple:true`, `allowMultipleOpportunity:true`,
`autoMarkAsRead:false`, `eventStartDate:""`, `timezone:"account"`,
`workflowData:{templates:[]}`, `triggersChanged:false`, `oldTriggers:[]`, `newTriggers:[]`,
`company_id:<agencyId>`, `company_age:<n>`. Triggers (e.g. `facebook_comment_on_post`) go in
`newTriggers[]`; an empty workflow uses empty trigger arrays.

## Workflow STEP schema (the real structure) — cracked
A workflow's steps/actions are stored in **Firebase** at its `fileUrl` (read it with `?alt=media`,
no auth needed for read). Format:
```json
{ "templates": [
  { "id": "<uuid>", "order": 0, "name": "FB Conversion API",
    "type": "facebook_conversion_api",
    "attributes": { "type": "facebook_conversion_api", "event_name": "Lead", "currency": "USD" } }
]}
```
- `templates[]` = the ordered steps. Each: `id`, `order`, `name`, `type` (one of the 64 catalog
  actions — see `catalog/actions.json`), and `attributes` (that action's config; supports
  `{{custom_values.*}}` merge fields).
- `PUT /workflow/{loc}/{id}` saves metadata + `createdSteps` (step IDs only); the full step JSON
  is written separately to Firebase. So programmatic step injection needs the Firebase write
  (or GHL's import/copy endpoint — `/workflows/copyWorkflow/*` exists; capture it to use it).

## ⭐ Workflow INJECTION recipe — ✅ SOLVED & SHIPPED (`rlu-ghl workflow inject`)
Client-side Firebase writes are **blocked (403)** — steps persist only through GHL's backend,
which writes Firebase server-side. The **proven** sequence (decoded + live-verified end to end;
implemented in `src/tier2/inject.ts`):

1. `POST /workflow/{loc}` (the "Create body" above) → returns **`{ id }`** only.
2. `GET /workflow/{loc}/{id}` → the full object, including the current **`version`** (e.g. `1`)
   and `fileUrl` (Firebase). **This is where `version` comes from.**
3. For each trigger: `POST /workflow/{loc}/trigger` with
   `{ status:'draft', workflowId, schedule_config:{}, conditions:[], type, masterType:'highlevel',
   name, actions:[], active:false, id:<uuid>, location_id }` → `{ id }`. Triggers do **NOT**
   persist via auto-save's `newTriggers[]` — they need this dedicated endpoint.
4. `PUT /workflow/{loc}/{id}/auto-save` with the FULL workflow object (from step 2) plus:
   - `workflowData.templates` = the **steps** (linked list): each
     `{ id, order, type, name, next, attributes }` — `type` from `catalog/actions.json`,
     `next` = the following step's id (`null` on the last), `attributes` = that action's config
     (defaults bundled in `src/tier2/data/action-configs.json`).
   - `createdSteps` = the step ids, `modifiedSteps:[]`, `deletedSteps:[]`,
     `isAutoSave:true`, `autoSaveSession:<uuid>`, and **`version`** (from step 2 — REQUIRED;
     422 "Version is required" without it). Response bumps `version` to `2`.
   - The backend writes `workflowData.templates` to **Firebase server-side**. Read back the
     `fileUrl` (no auth) to verify: `{"templates":[ …the steps… ]}`.
5. `commit-auto-save` is **OPTIONAL** — auto-save alone persists. (Calling commit returns
   `"Already committed auto saved workflow"`.) **No Firebase ID-token exchange is needed** — the
   earlier "tokenId" dead-end is moot.

**Resolved (June 2026):** the two former blockers are gone — `version` is just read from the GET
(step 2), and `commit`/Firebase-token are unnecessary. `injectWorkflow()` verifies persistence by
reading the Firebase `fileUrl` back and confirming `templates.length` matches.

### Building steps WITH the AI builder (the easy path)
`rlu-ghl workflow build-ai "<prompt>"` plans the workflow via GHL's AI builder and persists it
through the same step-4 auto-save. The AI's `workflow:complete` event carries
`result.workflow.{actions[],triggers[]}`; each action is already `{id,type,name,next,attributes,
order}` (template-shaped). Clarifications are auto-resolved by re-calling `build-workflow` with
`userRequest:"Clarification answers:\n<q>: <a>"` (sensible defaults) until a plan is committed.

## Decoded step attribute schemas (from real Firebase persistence)
- **`if_else`** `attributes`: `{ currentRecipeType:"CUSTOM", branches:[{ name, operator:"and"|"or",
  segments:[{ operator, conditions:[{ conditionType, conditionSubType, conditionOperator,
  conditionValue:[…] }] }], id }], if:true, operator, conditionName, version:2, noneBranchName:"None" }`.
  A single-condition GATE injects cleanly; **multi-branch topologies** are linearised by GHL with
  hidden marker steps (`{if:true}`/`{else:true}` in the `next` chain) — build those via the AI
  builder (`workflow build-ai`), not by hand. Helpers: `src/tier2/builder.ts`.
- **`custom_webhook`** `attributes`: `{ event:"CUSTOM", method, url, body:{ contentType, rawData,
  keyValueData:[] }, headers:[], parameters:[], authorization:{ type:"NONE"|"BASIC"|"BEARER"|…, data },
  saveResponse:bool, webhookResponse:{ selectedContact:"" } }`. `saveResponse:true` maps the response
  into custom values. `buildWebhookAttributes()` emits this.
- **Built-in premium/app action field schemas** come from the marketplace assets endpoint
  (`GET /workflows-marketplace/location/{loc}/assets`) — every action's `key` (= injectable `type`)
  + `inputs[]`. Committed for GHL built-ins (Voice AI, Communities, AI Actions, Conversation AI,
  Company, Associations…) in `src/tier2/data/app-action-catalog.json`; third-party apps are pulled
  live with `rlu-ghl apps actions`.

## Sticky notes — canvas documentation (notes + images) ✅ live-verified
Pin documentation annotations to the workflow canvas (rich text/HTML `content` — embed an image
with `<img src="…">` — plus a colour and position/size). Visual-only; never affects logic. Host is
the **marketplace workflows backend** (`/workflows`, *plural*) and these calls REQUIRE the header
**`version: 2021-07-28`** (without it → `401 "version header was not found."`).
- `GET    /workflows/sticky-notes-all?workflowId={id}&locationId={loc}` → `{ data:[…], count }`.
- `POST   /workflows/sticky-note?locationId={loc}` body
  `{ content, color, positionX, positionY, width, height, workflowId, locationId }` → `201` + `_id`.
  **The backend validates field names strictly** — it must be `content` (not `text`) and
  `positionX/positionY/width/height` as **numbers** (not `x`/`y`/`position`). Discovered exactly via
  the 422 response, then verified with a create→list→delete round-trip.
- `PATCH  /workflows/sticky-note?_id={id}&locationId={loc}` — partial update.
- `DELETE /workflows/sticky-note?_id={id}&locationId={loc}` — soft-delete (`{ isDeleted:true }`).
CLI: `rlu-ghl workflow note list <wf>` / `note add <wf> "<html>" [--color --x --y --width --height]`
(gated) / `note rm <wf> <noteId>` (gated). Built in `src/tier2/sticky.ts`.

## Endpoints (confirmed live)
- `GET  /workflow/{loc}` — list workflows.
- `GET  /workflow/{loc}/{id}` — workflow metadata (incl. `version` + `fileUrl` → Firebase steps).
- `POST /workflow/{loc}` — create (draft). Body per "Create body". Returns `{ id }` only.
- `PUT  /workflow/{loc}/{id}/auto-save` — ✅ persist steps (`workflowData.templates` + `version`).
- `GET  /workflow/{loc}/auto-save/settings` — location auto-save config (`isActive`).
- `POST /workflow/{loc}/{id}/commit-auto-save` — optional finalize (auto-save already persists).
- `POST /workflow/{loc}/directory` — ✅ create a **folder** `{type:'directory',name,updatedBy,
  parentId}` → `{ id }`. (Delete a folder via the generic `DELETE /workflow/{loc}/{id}` — the
  `/directory/{id}` path 404s.) Workflows join a folder by setting their `parentId` to the dir id.
- `GET  /workflow/{loc}/trigger?workflowId={id}` — list a workflow's triggers.
- `POST /workflow/{loc}/trigger` — ✅ add a trigger `{workflowId,type,conditions,...}` → `{ id }`.
- `PUT  /workflow/{loc}/trigger/{triggerId}` — update a trigger.
- `PUT  /workflow/{loc}/{id}` — save workflow (createdSteps/modifiedSteps = ids).
- `DELETE /workflow/{loc}/{id}` — delete. ✓ returns `{success:true}`.
- `POST /workflow/{loc}/v3/ai/build-workflow` (SSE) + `/v3/ai/message` — AI builder (header `x-workflow-id`).

## Discovered architecture (from creating + reading a workflow)
A created workflow object exposes: `_id`, `name`, `status`, `version`, `dataVersion`,
`parentId`, `filePath`, `fileUrl`, `timezone`, `removeContactFromLastStep`, `meta`,
`creationSource`, `originType`, etc.
- **Folders:** ✅ shipped. `POST /workflow/{loc}/directory` creates one; a workflow joins it via
  `parentId` (set on create — `rlu-ghl workflow inject --folder <id>`). Delete via the generic
  `DELETE /workflow/{loc}/{id}`.
- **Actions/steps live elsewhere:** `fileUrl`/`filePath` point at the
  `automation-workflows-production` **Firebase storage** bucket. Steps are persisted there by the
  backend when you call `auto-save` (see the INJECTION recipe) — NOT in the `/workflow` create
  body, and NOT by client-side Firebase writes (403). Both `rlu-ghl workflow inject` (explicit
  steps) and `rlu-ghl workflow build-ai` (natural language) drive this same persistence path.
