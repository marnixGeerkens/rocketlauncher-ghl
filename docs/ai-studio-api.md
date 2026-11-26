# AI Studio internal API map (UNOFFICIAL)

Captured 2026-09-11 from the author's own logged-in GHL session with Playwright HAR recording
(`scripts/studio-capture.mjs`, sanitized by `scripts/har-map.mjs`; HARs stay gitignored in `har/`).
Everything here is undocumented, unversioned and may change without notice. Client:
`src/tier2/vibe.ts`; pin: `src/tier2/vibe.verified.ts`; CLI: `rlu-ghl studio` (alias `vibe`).

## Where AI Studio lives

- App route: `https://app.gohighlevel.com/v2/location/<locationId>/vibe` (not `/ai-studio`).
  The editor is an iframe on `https://leadgen-vibe-ai-builder.leadconnectorhq.com`.
- Backend: `https://backend.leadconnectorhq.com/vibe-ai/...` (same host as the rest of the
  internal API; the public `services.leadconnectorhq.com` has no AI Studio endpoints).
- Project modes (`tech_stack`): `tanstack_start_ts` (default since Sept 2026: SSR, server
  functions, `/api/*` routes, secrets) and `vite_react_shadcn_ts` (legacy SPA).

## Auth and common headers

| Item | Value |
|---|---|
| Auth | `Authorization: Bearer <user JWT>` — the same session token the web app holds (harvested by `rlu-ghl auth login`; ~1 h lifetime, `auth refresh` renews it). No PIT / OAuth app token works here. |
| Required headers | `channel: APP`, `source: WEB_USER`, `version: 2021-07-28`, `origin: https://leadgen-vibe-ai-builder.leadconnectorhq.com`, `content-type: application/json` on writes |
| Scope | every `/vibe-ai` call carries `?alt_id=<locationId>&alt_type=location` (some bodies repeat `alt_id`/`alt_type`) |
| Rate limits | none observed in ~400 calls (no `x-ratelimit-*` headers, no 429). Generation itself is metered by AI credits (`/usage/policy`). |
| Errors | 401 on expired JWT; 403 seen once transiently on `GET /files` (retry works); 404 `{"message":"Project not found"}` after delete |

## Endpoints — AI-Studio-specific

Base path `P = /vibe-ai/projects/{projectId}`. Status codes are the ones observed.

### Projects

| Method + path | Body | Response |
|---|---|---|
| `GET /vibe-ai/projects` | — | `[{id, alt_id, alt_type, name, slug, tech_stack, created_by, starred_at, folder_id, thumbnail_url, custom_domains[], published_version_id, published_at, created_at, updated_at, creator{}}]` |
| `GET P` | — | same object (+ `members`) |
| `POST /vibe-ai/projects` → 201 | `{name, description, alt_id, alt_type}` | `{project:{..., tech_stack:"tanstack_start_ts", prerender_enabled, integration_status}}` — creating does **not** start generation; send the first `/chat` |
| `DELETE P` | — | `{project_id, status:"deleted"}` |
| `PATCH P/name` | `{name, alt_id, alt_type}` | project |
| `PATCH P/slug` | `{slug}` | project (`<slug>.vibepreview.app`) |
| `PATCH P/star` · `PATCH P/folder {folder_id}` | | |
| `GET P/settings` · `PATCH P/settings` | `{prerender_enabled: bool, ...}` | settings object (only `prerender_enabled` observed) |
| `POST P/meta/image?type=` | multipart `file` | thumbnail |
| `POST P/remix` → 201 | `{name, source_alt_id, source_alt_type, target_alt_id, target_alt_type, target_folder_id, include_history}` | `{project, remix_log}`; then `GET P/remix-status` → `{status:"copying_media"|"building"|...}` (clone id = new project) |
| `GET P/usage/policy` | — | `{allowed, reasonCode, planCode, fup:{applies, exceeded, usedAmount, includedAmount}, extraUsage{}}` |
| `GET /vibe-ai/folders` · `POST/PATCH/DELETE /vibe-ai/folders[/{id}]` | `{name}` | folders |
| `GET /vibe-ai/banners/active` | — | marketing banners |

### Generation (chat)

| Method + path | Body | Response |
|---|---|---|
| `POST P/chat` → **202** | `{message, session_id(uuid), thread_id:"main", alt_id, alt_type, client_state:{current_route, viewport, view}, client_request_id(uuid)}` — `{message, thread_id, client_request_id}` alone is accepted | `{message_id, status:"accepted"}` |
| `POST P/chat` (answer) → 202 | `{is_answer:true, answer_type:"secret_input"\|"integration_input", question_message_id, thread_id, alt_id, alt_type}` — for `secret_input` `PUT P/secrets` first, then answer | same |
| `POST P/chat/cancel` | `{message_id, alt_id, alt_type}` | |

**Progress is not HTTP.** The 202 only acknowledges. The editor listens to Firestore:

- Sign-in: `GET https://backend.leadconnectorhq.com/oauth/2/login/current` (Bearer JWT,
  `origin: https://app.gohighlevel.com`) → `{token}` (Firebase custom token) →
  `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=<web key from the editor bundle>`
  → `{idToken, expiresIn}`.
- Query: `POST https://firestore.googleapis.com/v1/projects/highlevel-backend/databases/vibe-platform/documents:runQuery`
  with `structuredQuery {from:[{collectionId:"vibe-messages"}], where projectId == <id>, orderBy order ASC}`.
- Message fields: `role` (`user|assistant|system`), `content` (string for user; `[{message,text,time}]`
  blocks for assistant), `thinkingStatus`, `tasks{}`, `tools{}` (`type: line_replace|fetch_secrets|...`),
  `question{kind:"secret_input", status:"pending", secretNames[], title, summary}`, `completed: true`,
  `buildStatus: "ready"|"validating"|...`, `versionId`, `completionSummary`, `timestamp`, `order`.
- Idle = last assistant message has `completed:true` and no pending `question`. A pending
  `question` means the agent is waiting for you (the CLI's `prompt --secret` / `answer` handle it).
- The CLI polls `runQuery` every 4 s (`waitForVibeIdle`); the editor uses the Listen channel instead.

### Files, code, routes

| Method + path | Body | Response |
|---|---|---|
| `GET P/files` | — | `[{id, project_id, path, kind, content, updated_at}]` (full source, ~70 files for a fresh TanStack project) |
| `POST P/edit-code` | `{changes:[{path, content}], commit_message}` | `{build_status:"validating", project_id, status:"ok", version_id}` — zero AI credits; the editor's Save button is this call |
| `GET P/routes` | — | page routes only (no `/api/*`; derive those from `src/routes/api/**` — `studio functions`) |

### Sandbox (preview)

| Method + path | Response |
|---|---|
| `GET P/sandbox` | `{has_builds, ready, url}` — `url` = `https://<projectId>.vibepreview.com` |
| `POST P/sandbox {alt_id, alt_type}` → 202 | `{status:"provisioning"}` |
| `POST P/sandbox/keep-alive` | `{alive:true}` (editor pings while open; sandbox sleeps otherwise) |

### Secrets vault

| Method + path | Body | Response |
|---|---|---|
| `GET P/secrets` | — | `{secrets:[{name, created_at, updated_at}]}` — values are never returned |
| `PUT P/secrets` | `{secrets:{NAME:value}, mode:"create"\|"update"}` | `{status:"updated"}` |
| `DELETE P/secrets/{NAME}` | — | `{status:"deleted"}` |

Names: `UPPER_SNAKE_CASE`; `VITE_*` refused (would ship to the browser); `VIBE_*` reserved.
Secrets reach `process.env` in server functions / API routes only; a new secret needs a
sandbox rebuild for preview and a publish for production.

### Versions

| Method + path | Body | Response |
|---|---|---|
| (list) | — | **no endpoint**: versions = Firestore messages carrying `versionId` (see above) |
| `POST P/versions/{v}/restore` | `{alt_id, alt_type}` | `{project_id, status:"restored", version_id}` — rewrites the source; the head version keeps its id, a `system` message "Restored to an earlier version" is appended |
| `POST P/versions/{v}/prewarm` | — | `{status:"ready"}` (version preview at `preview-<v>-<projectId>.vibepreview.app`) |
| `GET P/versions/{v}/download` | — | `{url}` signed GCS zip, ~15 min validity |
| `PATCH P/versions/bookmark` | `{message_id, bookmarked}` | |

### Publish and domains

| Method + path | Body | Response |
|---|---|---|
| `POST P/publish` | `{version_id}` | `{custom_domains, live_url, primary_custom_domain, project_id, published_at, published_version_id, status:"published"}` — live at `https://<slug>.vibepreview.app` within ~20 s |
| `POST P/unpublish` | — | ok; site returns the platform 404 page |
| `PATCH P/domain` | `{domain, action:"add"\|"remove"\|"set_primary"\|"clear_primary", alt_id, alt_type}` | project. `add` is only fired by the editor after DNS verification succeeded (A `162.159.140.166` or CNAME `vibe.ludicrous.cloud`); the CLI sends it as-is and reports the backend's answer |

Domain helpers (shared GHL domain-connect service, not AI-Studio-specific):
`POST /domain-connect/verify-domain-connect-template {domain, productArea:"vibe", template:"cname", locationId}` → `{provider}`;
`POST /domain-connect/check-domain-conflict {domain, host, productArea, locationId}` → `{conflict, message}`;
`GET /domain-connect/cname?domain&host&cnameValue` → provider deep link; `POST /domain-connect/migrate-records`;
`/domains/domain/{id}/records` CRUD.

### Integrations (observed, not wrapped)

`GET P/integrations/{name}/options`, `PATCH P/integration-status`; chat answer type
`integration_input`. Usage meters: `GET /ai-wrapper/usage/limits/location?locationId`,
`GET /ai-wrapper/usage/v2/fup-status?locationId&product=ai-studio`, `/ai-wrapper/usage/v2/snapshots`.

## Generic GHL internal calls seen alongside (not AI Studio)

`GET /oauth/2/login/current`, `POST /oauth/2/login/signin/refresh?version=2&location_id=`,
`/users/*`, `/companies/brand`, `/launchpad/*`, `/locations/search`, `/reporting/notification`,
`/ad-publishing/*`. Only `login/current` is used by the client (Firebase sign-in).

## Not available anywhere

- Runtime logs of the deployed app (no endpoint; the editor only shows browser-side
  `window.__vibeEvents`). `studio logs` shows the build/agent stream instead.
- A list of server functions or `/api` routes (derived from source by `studio functions`).
- Versions over HTTP (Firestore only).
