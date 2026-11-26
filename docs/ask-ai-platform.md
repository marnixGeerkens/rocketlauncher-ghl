# GHL Ask AI platform — reverse-engineered reference

Ask AI is no longer a chat box. It is an agent platform with Skills (`.md`), MCP
Connectors (including arbitrary custom remote MCP servers), Browser Control, persistent
Memory, Scheduled autonomous runs, and Templates.

None of this is in the public API docs. Everything below was captured on 2026-08-12 from a
logged-in session (`app.gohighlevel.com/v2/location/<loc>/ask-ai`) plus the un-minified
`copilot` micro-frontend bundle. Treat it as Tier-2: undocumented, unversioned, may break.
Health-check before use and fall back to Tier 3.

Related: [`agent-notes/ghl-ask-ai-extension.md`](../agent-notes/ghl-ask-ai-extension.md)
covers the Browser Control Chrome extension (CDP-over-WebSocket).

---

## 1. Hosts, auth, headers

| Thing | Value |
|---|---|
| Copilot base (`COPILOT_URL`) | `https://services.leadconnectorhq.com/copilot` |
| OAuth / marketplace app host | `https://backend.leadconnectorhq.com` |
| Front-end micro-app bundle | `https://appcdn.leadconnectorhq.com/ai/copilot/<build>/remoteEntry.js` |
| Build manifest (all micro-apps) | `https://production.app-manifest.leadconnectorhq.com/latest/manifest.json` |

Auth on every copilot call:

```
Authorization: Bearer <authToken>
```

`authToken` is the same token `src/tier2/auth.ts` already mints via
`POST https://backend.leadconnectorhq.com/oauth/2/login/token` (the front end calls it
`window.getAuthToken(true)`). **No new auth mechanism is needed.**

The streaming endpoint additionally sends:

```
token-id: <window.getToken()>
channel: APP
source: WEB_USER
version: 2021-07-28
Content-Type: application/json
Accept: text/event-stream
Cache-Control: no-cache
```

`src/tier2/client.ts` already emits `channel: APP` / `source: WEB_USER`.

Three identifiers scope nearly every call: `companyId` (agency), `locationId`
(sub-account), `userId`. Skills are keyed on **company + user**, scoped by `locationId`.

---

## 2. Skills

A skill is a markdown document the agent loads when relevant. It is *not* Claude's
`SKILL.md` frontmatter format — `name` and `description` are separate API fields, and
`body` is plain markdown with no YAML header. The live `Agent Reach` skill body starts
directly with `# Agent Reach` / `## When to Use`.

### Endpoints

| Method | Path |
|---|---|
| GET | `/ask-ai/company/{companyId}/users/{userId}/skills?states=<csv>&locationId=<loc>` |
| POST | `/ask-ai/company/{companyId}/users/{userId}/skills` |
| POST | `/ask-ai/company/{companyId}/users/{userId}/skills/import` |
| PATCH | `/ask-ai/company/{companyId}/users/{userId}/skills/{skillId}` |
| DELETE | `/ask-ai/company/{companyId}/users/{userId}/skills/{skillId}` |

`import` is `multipart/form-data`: field `file` = the `.md` file, field `locationId`.

### Skill object

```jsonc
{
  "skillId": "<locationId>_<slug>",   // e.g. <MASTER_SNAPSHOT_LOCATION_ID>_agent-reach
  "name": "Agent Reach",
  "description": "Install, configure, update, and use Agent Reach — …",
  "body": "# Agent Reach\n\n## When to Use\n…",   // markdown, no frontmatter
  "supportFiles": [],
  "createdBy": "agent",        // "agent" when Ask AI wrote it itself
  "state": "active",
  "pinned": false,
  "enabled": true,
  "useCount": 0,
  "viewCount": 1,
  "patchCount": 0,
  "lastUsedAt": null,
  "lastViewedAt": 1786517646614,
  "lastPatchedAt": null,
  "createdAt": 1786517574889,
  "archivedAt": null,
  "absorbedInto": null,
  "locationId": "<MASTER_SNAPSHOT_LOCATION_ID>"
}
```

Response envelope: `{ "skills": [...], "traceId": "…" }`.

`createdBy: "agent"`, `patchCount`, `lastPatchedAt` and `absorbedInto` mean **Ask AI
authors, patches, and merges its own skills over time.** A skill that gets absorbed points
at its successor.

### UI

Ask AI → **Customize → Skills**. Header shows `Added by`, `Trigger — Slash command + auto`,
an editable description, a markdown/source/preview toggle, an Enabled switch and delete.
The `+` offers three create paths: *Create with Ask AI*, *Upload a skill (.md)*,
*Write skill instructions*. In the composer, `+ → Skills` picks one for a single turn.

Because `locationId` scopes a skill, a skill pack can be pushed into every sub-account
programmatically — the AI equivalent of shipping a snapshot.

---

## 3. Connectors (MCP)

### Per-user connector config

| Method | Path | Body |
|---|---|---|
| GET | `/ask-ai/connector-config?userId&locationId&companyId` | — |
| GET | `/ask-ai/connector-config/apps/{marketplaceAppId}/tools?userId&locationId&companyId` | — |
| PATCH | `/ask-ai/connector-config/enabled` | `{userId, locationId, companyId, marketplaceAppId, enabled}` |
| PATCH | `/ask-ai/connector-config/skills` | `{userId, locationId, companyId, marketplaceAppId, selectedSkills[], allSkills}` |
| PATCH | `/ask-ai/connector-config/browser-control` | `{userId, locationId, companyId, enabled}` |

`GET /ask-ai/connector-config` returns:

```jsonc
{
  "userId": "…", "locationId": "…", "companyId": "…",
  "browserControlEnabled": true,
  "apps": [
    {
      "marketplaceAppId": "6a46451763644e3c74c51489",
      "appName": "Apify MCP",
      "appIcon": "https://…png",          // or a data: URI
      "accountId": "manual_<sha256>",     // connected account
      "accountDisplayName": "Jane",
      "selectedSkills": [],               // [] + allSkills:true = all tools on
      "allSkills": true,
      "skillCount": 11,                   // "skills" here means MCP *tools*
      "enabled": true
    }
  ],
  "updatedAt": …, "traceId": "…"
}
```

Note the vocabulary collision: inside a connector, **"skills" = MCP tools**, not `.md`
skills. `selectedSkills` is a per-tool allowlist.

### App directory

`GET https://backend.leadconnectorhq.com/oauth/locations/{locationId}/mcp-apps`

```jsonc
{ "apps": [ {
  "appId": "…", "slug": "mcp-app-<appId>", "name": "Notion MCP",
  "authType": "oauth2",        // none | basic | oauth2
  "installed": false, "activeAccountCount": 0, "skillCount": 0,
  "multiAuthEnabled": true, "supportsMultiAuth": true,
  "hasWhoAmIApi": false, "requiresManualIdentity": false,
  "custom": false, "mcpUrl": "https://mcp.notion.com/mcp"
} ], "traceId": "…" }
```

Connected accounts per app:
`GET https://backend.leadconnectorhq.com/oauth/clients/{appId}/authentication/locations/{locationId}/accounts`

Directory as of 2026-08-12 (14 apps): Notion `mcp.notion.com/mcp`, Apify `mcp.apify.com`,
HubSpot `mcp.hubspot.com`, Make `mcp.make.com`, Fathom `api.fathom.ai/mcp`, Calendly
`mcp.calendly.com`, Canva `mcp.canva.com/mcp`, OpenArt `mcp.openart.ai/mcp`, Monday
`mcp.monday.com/mcp`, Cal.com `mcp.cal.com/mcp`, Higgsfield `mcp.higgsfield.ai/mcp`,
GitHub `api.githubcopilot.com/mcp/`, Shippo `mcp.shippo.com`, plus any custom app.

### Custom MCP

**Manage Connectors → + Add custom MCP.** Fields: `Name`, `MCP server URL`, and under
*Advanced*: `Client ID`, `Client secret`, and a read-only redirect URI
`https://backend.leadconnectorhq.com/oauth/external-auth/mcp/oauth2/…`.

A custom MCP becomes a real marketplace app (`custom: true`, `slug: mcp-app-<appId>`), so
it shows up in `mcp-apps` and `connector-config` exactly like a first-party connector. With
`authType: none` no credentials are required — the URL alone is enough.

This is the hook for `rlu-ghl`: publish the engine as a remote MCP server and Ask AI can
drive every Tier-1/2/3 capability from inside GHL.

### Browser Control

A pseudo-connector, toggled by `PATCH /ask-ai/connector-config/browser-control`. It is the
Chrome extension documented in `agent-notes/ghl-ask-ai-extension.md`: GHL's cloud agent
drives a local Chrome over CDP through a Socket.IO channel. `host_permissions: <all_urls>`,
so it drives any site, not only GHL.

---

## 4. Chat transport

### `POST {COPILOT_URL}/ask-ai/stream` — current

**This is how you drive Ask AI programmatically.** Request captured live 2026-08-12 and
implemented as `askAiChat()` in `src/tier2/askai.ts` / `rlu-ghl askai chat`.

```http
POST https://services.leadconnectorhq.com/copilot/ask-ai/stream
Content-Type: application/json
Accept: text/event-stream
Cache-Control: no-cache
token-id: <tokenId>
channel: APP
source: WEB_USER
version: 2021-07-28
Authorization: Bearer <authToken>
```

```jsonc
{
  "message": "Say only the word PONG.",
  "locationId": "…",
  "provider": "anthropic",
  "model": "claude-sonnet-4-6",
  "sessionId": "f4c82cae-…",     // client-generated UUID. New uuid = new chat; reuse = continue.
  "companyId": "…",
  "userId": "…",
  "timezone": "Europe/Brussels",
  "contactId": "…",              // the UI sends the acting userId here
  "contactName": "Jane D",
  "browserControlEnabled": false // true ⇒ the agent may issue browser.tool.execute over the WS
}
```

The client mints the `sessionId` itself, so **no session needs to be created first** — POST and
you are in a new chat. Runs are independent: four concurrent CLI calls completed in 5.7 s wall
clock with four separate sessions, so parallelism is not serialised per user.

Server-Sent Events. Frames are `event: <name>` + one or more `data:` lines; a line starting
with `:` is a keepalive. Each payload carries `sessionId`; frames for a different session
are dropped by the client.

Observed frame order on a real run:

```
run:start → turn_group:start → turn:start
          → thinking:start → thinking:delta* → thinking:end
          → message:delta* → message:end
          → turn:end → run:end → session:title
```

Event vocabulary:

```
session.start  session.ready  session.update  session:title
message:delta  message:end    message:toolcall
tool:start     tool:end
artifact:start artifact:render artifact:data artifact:end artifact:answer artifact:resolve
subagent:open  subagent:text  subagent:todo  subagent:preview  subagent:result
browser:connecting browser:connect browser:ready browser:disconnect browser:unavailable
approval__title approval__desc approval__details approval__badges approval__actions
keepalive
```

`subagent:*` confirms Ask AI spawns subagents with their own todo lists. `approval__*` is
the human-in-the-loop gate for risky actions.

The exact request body was not extractable from the bundle — capture it once from a real
message (see `scripts/capture-*.mjs` for the house pattern) before implementing.

### `POST {COPILOT_URL}/input?stream=true&companyId=<id>` — simpler sibling

Body is known:

```jsonc
{
  "pageUrl": "https://app.gohighlevel.com/",
  "userInput": "…",
  "sessionId": "…",
  "locationId": "…",
  "attachments": [],
  "inputType": "text",
  "contextVariables": {}
}
```

Stream event types: `connection`, `planning`, `create_plan`, `update_plan`,
`infering_tool_call` (sic), `connecting_to_mcp_server`, `tool_call`, `processing`,
`running`, `response`, `blocked_needs_approval`, `blocked_missing_input`, `completed`,
`failed`, `cancelled`.

### Browser control — the WebSocket channel (full protocol)

Decoded from the **"LeadConnector - Ask AI" Chrome extension v1.0.2** (`assets/config-*.js`,
`offscreen-*.js`, `index.ts-*.js`). This is what lets the cloud agent drive a real browser, and
it is reimplementable — nothing in it is Chrome-specific except the extension's own executor.

> **Built and live-verified.** `rlu-ghl askai browser-control` is a Playwright-backed client that
> speaks this protocol; `src/tier2/browser-control.ts` + `src/tier2/socketio.ts`. See the
> "Playwright replacement" subsection below.

**Connect** (Socket.IO client):

```js
io('https://services.leadconnectorhq.com', {
  path: '/copilot/ask-ai/ws',          // COPILOT_URL pathname + '/ask-ai/ws'
  transports: ['websocket'],
  reconnection: true, reconnectionAttempts: Infinity,
  reconnectionDelay: 1000, reconnectionDelayMax: 15000,
  auth: { authorization: `Bearer ${authToken}`, source: 'WEB_USER' },
})
```

**Register** — emit immediately on `connect`:

```jsonc
// event: "session.start"
{
  "sessionId": "browser-control:<userId>",   // channel ':' userId — NOT the chat sessionId
  "payload": {
    "provider": "anthropic",
    "model": "claude-opus-4-8",              // the extension pins Opus here
    "userId": "…", "companyId": "…", "locationId": "…",
    "timezone": "Europe/Brussels",
    "token": "<tokenId>",
    "authorization": "Bearer <authToken>",
    "source": "WEB_USER",
    "browserCapable": true
  }
}
```

Server replies `session.ready`. Errors arrive as `run:error`.

⚠️ **`token` must be the Firebase *ID* token, not the custom token.** Anything else — including
the harvested User access token or the custom token `login/current` hands back — is answered with
`run:error {"message":"Unauthorized: E003"}` *after* a successful connect, which reads like a
protocol problem and is not. Mint the pair like the web app does:

1. `GET https://backend.leadconnectorhq.com/oauth/2/login/current`
   (`Authorization: Bearer <harvested User token>`, `source: WEB_USER`, `channel: APP`,
   `version: 2021-07-28`) → `{userId, companyId, authToken, token}`.
   `authToken` is the fresh Bearer; `token` is a Firebase **custom** token.
2. `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=<firebaseApiKey>`
   with `{token, returnSecureToken: true}` → `idToken`. That is the `token-id` value.
   Web API key `AIzaSyB_w3vXmsI7WeQtrIOkjR6xTRVN5uOieiE` (project `highlevel-backend`, public,
   overridable with `GHL_FIREBASE_API_KEY`).

Implemented as `resolveWebIdentity()` in `src/tier2/identity.ts`. This also closes an older
open item: a real `token-id` **can** be minted headlessly, so surfaces that need it (the funnel
builder) no longer depend on a live browser tab. Both tokens last ~1 h — re-mint on every
reconnect.

**Work loop:**

```jsonc
// server → client, event: "browser.tool.execute"
{ "sessionId": "<chat sessionId>", "toolCallId": "…", "toolName": "computer", "args": { … } }

// client → server, event: "browser.tool.result"
{ "payload": { "toolCallId": "…", "sessionId": "…", "output": <any>, "isError": false } }
// on failure: { "toolCallId": …, "sessionId": …, "isError": true, "errorMessage": "…" }
```

**Keepalive:** `client.ping` every 15 s. The extension hosts the socket in an offscreen document
so it survives service-worker restarts, and disconnects after a grace alarm when no tabs remain.

**Concurrency model — important.** The registration key is `browser-control:<userId>`, so there
is **one control channel per GHL user**, not per chat. The `sessionId` inside
`browser.tool.execute` is the *chat* session, and the extension maps each one to its own Chrome
tab group. So parallelism is: one connected client per user → many concurrent chat sessions →
one isolated tab group (or browser context) each. To run N fully independent browsers you either
run N tab groups behind one client, or use N GHL users.

**Tool surface** (16, from `browser-tools-*.js`, three buckets — an earlier note said 15, miscounted;
a 17th, `fill_form`, is routed separately):

| Bucket | Tools |
|---|---|
| Page | `get_page_text`, `ping`, `wait`, `cursor` |
| Navigation (gated set) | `navigate`, `go_back`, `go_forward`, `reload`, `open_tab`, `switch_tab`, `list_tabs`, `close_tab` |
| Power | `computer`, `read_console_messages`, `read_network_requests`, `run_javascript` |

The extension executes these with `chrome.debugger` (CDP): `Input.dispatchMouseEvent` /
`dispatchKeyEvent` / `insertText`, `Page.captureScreenshot`, `Runtime.evaluate`, plus `Network.*`
and `Runtime.consoleAPICalled` listeners. Screenshots are JPEG, downscaled to fit 1200×750.
A cursor overlay is injected into the page for visual feedback.

Other constants: extension permissions include `debugger`, `scripting`, `tabs`, `tabGroups`,
`offscreen`, `declarativeNetRequest`, `alarms` and `host_permissions: <all_urls>` — it drives any
site, not just GHL. Page↔worker bridge ids: `ghl-askai-extension`, `ghl-askai-bridge-relay`,
`toSW` / `toPage`, `EXTENSION_READY`.

### Playwright replacement — `rlu-ghl askai browser-control` (live-verified)

```
rlu-ghl askai browser-control [--headful] [--model <name>] [--quiet]
# then, in another shell:
rlu-ghl askai chat "open example.com and read the H1" --browser-control
```

`src/tier2/browser-control.ts` executes all 16 tools against Playwright; `src/tier2/socketio.ts`
is a ~140-line Socket.IO v4 client over the `ws` dependency we already had (websocket transport
only, no acks, no binary — the full client was not worth a new dependency).

Mapping decisions, all matched to the extension's own behaviour:

| Extension | Here |
|---|---|
| Chrome tab group per chat `sessionId` | one Playwright `BrowserContext` per chat `sessionId` |
| CDP `Page.captureScreenshot` + downscale to 1200×750 | context viewport **is** 1200×750, `deviceScaleFactor: 1`, JPEG q70 — so screenshot coordinates map 1:1 and no rescale is needed |
| injected cursor overlay | no-op (cosmetic; nothing to show headless) |
| `chrome.debugger` console/network listeners | `page.on('console'|'pageerror'|'request'|'response')` ring buffers, 1000/page |
| `fill_form` native credential prompt | declined with a clear message — there is no human to type secrets |
| `run_javascript` → `"executed"` | returns the evaluated value too when there is one |

Faithful constants: ≤30 actions per `computer` call, 40–140 ms jitter between actions, scroll
100 px per unit (default 3), `get_page_text` 20 000 chars from the same readability selector
list, `wait` default 3 s / max 10 s, `read_*` default limit 100.

The browser is seeded with the saved Tier-3 `storageState` for the account, so the agent lands
already logged in to GHL.

**Attaching to a real Chrome — `--cdp <endpoint>`.** Connects to an already-running Chrome
instead of launching one; every chat then shares that profile's live tabs, and `stop()` detaches
without closing windows. Verified against a throwaway Chrome on `:9222`.

You cannot attach to Chrome's **default** profile, and this is deliberate on Chrome's side:

- `--remote-debugging-port` on the default user-data-dir is refused outright —
  *"DevTools remote debugging requires a non-default data directory."* (Chrome 136+).
- Pointing `--user-data-dir` at a **junction** to the real profile does get the port open, but
  Chrome then logs `Failed to decrypt token for service AccountId-…` — profile secrets are
  app/path-bound, so the session does not come across. Tested on Chrome 151 and abandoned; the
  junction was removed and the real profile verified intact.

So the working pattern is a **dedicated profile**: launch Chrome once with
`--user-data-dir=<some dir> --remote-debugging-port=9222`, log in there by hand, leave it
running, and attach to it whenever. Its cookies persist, so the "already logged in" property
holds across runs.

**Verified live** (2026-08-12, user `BVBNPCHLElEyJXCGDxUS`): the cloud agent drove
`navigate` → screenshot → `get_page_text` on example.com, and `navigate` → `computer`
(click/type/Enter) → `get_page_text` → `run_javascript` → `read_console_messages` on
wikipedia.org, one isolated context per chat.

### Sessions

| Method | Path |
|---|---|
| GET | `/ask-ai/locations/{locationId}/users/{userId}/sessions?limit=50` |
| GET | `/ask-ai/sessions/{sessionId}?userId&companyId&locationId` |
| PATCH | `/ask-ai/sessions/{sessionId}` — `{title, userId, companyId, locationId?}` |
| DELETE | `/ask-ai/sessions/{sessionId}?userId&companyId&locationId` |

---

## 5. Memory

| Method | Path | Notes |
|---|---|---|
| GET | `/ask-ai/memory?userId&locationId&companyId` | |
| DELETE | `/ask-ai/memory/{id}` | |
| DELETE | `/ask-ai/memory` | body = scope |
| POST | `/ask-ai/memory/import` | bulk import |

The UI's own export prompt is literally *"List everything you know about me, my business,
and how I work. Use the exact words I used wherever possible, especially for instructions
and preferences."*

`memory/import` is the lever: pipe scraped/CRM business context straight into a
sub-account's Ask AI so it knows the client without being told.

---

## 6. Scheduled tasks (agent cron)

| Method | Path |
|---|---|
| GET | `/ask-ai/scheduled-tasks?companyId&locationId&userId&limit&pageToken` |
| POST | `/ask-ai/scheduled-tasks` |
| GET | `/ask-ai/scheduled-tasks/{id}` |
| PATCH | `/ask-ai/scheduled-tasks/{id}` |
| PATCH | `/ask-ai/scheduled-tasks/{id}/status` — `{status}` |
| DELETE | `/ask-ai/scheduled-tasks/{id}` |
| POST | `/ask-ai/scheduled-tasks/{id}/run` — run now |
| GET | `/ask-ai/scheduled-tasks/{id}/runs?pageToken` |
| PATCH | `/ask-ai/scheduled-tasks/{id}/runs/{runId}/read` |
| POST | `/ask-ai/scheduled-run` — `{scheduledTaskId}` |

Recurring autonomous agent runs on GHL's own infrastructure. No VPS, no cron host.

---

## 7. Templates

| Method | Path |
|---|---|
| GET / POST | `/ask-ai/templates` |
| GET | `/ask-ai/templates/activity/completed-ids?companyId&locationId&userId` |
| GET / POST | `/ask-ai/template-categories` |
| PATCH / DELETE | `/ask-ai/template-categories/{id}` |

---

## 8. Misc

| Method | Path | Purpose |
|---|---|---|
| POST | `/ask-ai/attachments` | upload |
| GET | `/ask-ai/attachments/limits` | size/count limits |
| GET | `/ask-ai/dictation/info` | dictation config |
| POST | `/ask-ai/dictation/transcribe` | STT (`flux-general-en`, 16 kHz mono, endpointing 300 ms) |
| POST | `/ask-ai/feedback`, `/ask-ai/message-feedback` | thumbs |
| POST | `{COPILOT_URL}/proxy/phone-system/kyc-verification/inquiry` | the copilot service proxies other internal services under `/proxy/…` |

---

## 9. Connecting `rlu-ghl` as a custom MCP

`src/http-server.ts` serves Streamable HTTP at **`POST /mcp`** (stateless — a fresh
`Server` + `StreamableHTTPServerTransport` per request), backed by the same
`src/tool-registry.ts` and `src/mcp-gate.ts` as every other surface. It loads credentials
through `loadEnvFiles()`, i.e. shell env → `./.env` → `~/.rlu-ghl/.env`.

```bash
MCP_HTTP_TOKEN=<secret> PORT=8000 node dist/http-server.js
# probe
curl -sX POST http://127.0.0.1:8000/mcp \
  -H 'Authorization: Bearer <secret>' -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

`MCP_HTTP_TOKEN` gates `/mcp` with `Authorization: Bearer`. Set it — the endpoint fronts the
whole write-capable registry. `GET`/`DELETE /mcp` return 405 (nothing to resume in stateless
mode).

Then in the UI: **Customize → Connectors → Manage Connectors → + Add custom MCP**, name it,
paste the public HTTPS URL ending in `/mcp`. GHL's `authType: none` path sends no
credentials, so either keep the token out and rely on an unguessable host/path, or wait for
`basic`/`oauth2` support to be verified against a live connect.

Once connected it appears in `rlu-ghl askai connector directory` with `custom: true` and its
tool count; narrow the exposed tools with `rlu-ghl askai connector allow <appId> <tool…>`.

## 10. Discovery method (repeatable)

1. `curl https://production.app-manifest.leadconnectorhq.com/latest/manifest.json` →
   `federatedApps.copilotApp` gives the current build URL.
2. `curl .../remoteEntry.js | grep -oE '"[0-9a-f]{16}"'` → the async chunk hashes.
3. Chunks live at `<base>/static/js/async/copilot.<hash>.js` — grep them for
   `ask-ai/`, `COPILOT_URL}`, route builders.
4. For live payloads, patch `window.fetch` in the page and click through the UI. The CDN is
   CORS-locked from `app.gohighlevel.com`, so bundle greps must run from a shell, not the page.

Other micro-apps in the same manifest worth mining later: `agentStudioApp`,
`superagentsApp`, `actionsPlatformApp`, `aiGrowthApp`, `performanceAiApp`,
`knowledgeBaseApp`, `agentLogsApp`.
