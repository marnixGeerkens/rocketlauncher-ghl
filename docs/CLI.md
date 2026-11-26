# CLI — control everything via the command line

This system has **two control planes** over GoHighLevel:

| Plane | Auth | Host | Who drives it |
|-------|------|------|---------------|
| **MCP tools** (`src/tools/*.ts` → `dist/server.js`) | Bearer PIT / OAuth | `api.leadconnectorhq.com` (official API) | AI agents (Claude / Codex / Cursor) |
| **Tier-2 CLI** (`scripts/*.mjs`) | live in-session `token-id`, harvested from your own logged-in browser via Playwright | `services.` / `backend.leadconnectorhq.com` (internal endpoints) | you, on the terminal — and the AI, via the bridge tools below |

The official API can't touch internal surfaces (funnel builder, rentals, dashboards, softphone, WhatsApp). The Tier-2 CLI can, because it reuses your real browser session. Nothing is hardcoded — auth is harvested per run.

---

## Session setup (once per machine)

Tier-2 scripts read a saved browser session from `~/.rlu-ghl/sessions/default/storageState.json`.

```bash
# log in once — opens a browser, you sign into GHL, session is saved
node scripts/check-session.mjs <locationId> <funnelId> <pageId>   # confirms login + harvests a token-id
```

Location id comes from `--loc <id>` or `$GHL_LOCATION_ID`. Secrets live in `~/.rlu-ghl/.env` (git-ignored) and are never printed.

---

## Rentals / Services — `scripts/rentals.mjs`

Full CRUD over **Calendars → Services / Rentals**. Both tabs are one data model split by `--type rental|service`. External web image URLs persist directly (no upload). The Description field renders inline-styled HTML → rich public booking pages.

```bash
node scripts/rentals.mjs list      [--type rental|service] [--json]
node scripts/rentals.mjs get       <id> [--json]
node scripts/rentals.mjs cats      [--type rental|service]
node scripts/rentals.mjs create    --name "Beach Villa" --price 450 --unit night \
                                    [--desc "<b>Ocean view</b>"] [--image URL ...] [--qty 3] [--dry-run]
node scripts/rentals.mjs update    <id> [--name ..] [--price ..] [--unit ..] [--image URL ..] [--status active|inactive] [--dry-run]
node scripts/rentals.mjs add-image <id> <URL> [URL ...] [--dry-run]
node scripts/rentals.mjs delete    <id> --yes
# every command takes --loc <id> (or $GHL_LOCATION_ID) and --json
```

**Also callable by AI agents** via the MCP tools `rentals_list`, `rentals_get`, `rentals_categories`, `rentals_create`, `rentals_update`, `rentals_add_image`, `rentals_delete` (the server bridges to this CLI — same session requirement).

Bulk builders (one-shot demos): `build-showcase-rentals.mjs` (Airbnb-style 6-rental showcase), `build-hotel-rentals.mjs` (scrape a real hotel off Booking.com via Apify → clone every room type into Rentals), `build-demo-rentals.mjs`.

## Courses / Memberships — `scripts/courses.mjs`

Build GHL Memberships courses programmatically. A **course** is a product; **modules** are
categories; **lessons** are posts (rich-HTML body). Internal endpoint
`services.leadconnectorhq.com/membership`, authed with the admin JWT (same session as rentals,
sent as `Authorization: Bearer`). The public API can only import/export courses — this builds them.

```bash
node scripts/courses.mjs list                                   # all courses
node scripts/courses.mjs get      <productId> [--tree]          # course (+modules with --tree)
node scripts/courses.mjs create   --title "X" [--desc "..."]    # empty course
node scripts/courses.mjs module    <productId> --title "Module 1"
node scripts/courses.mjs lesson    <productId> <categoryId> --title "Lesson 1" --desc "<p>HTML</p>"
node scripts/courses.mjs build     --file course.json           # whole course tree in one call
node scripts/courses.mjs delete    <productId> --yes
# every command takes --loc <id> (or $GHL_LOCATION_ID) and --json
```

`build` spec shape — ideal for multi-language / automated course generation:
```json
{ "title": "...", "description": "...",
  "modules": [ { "title": "Module 1", "lessons": [ { "title": "Lesson 1", "description": "<p>...</p>" } ] } ] }
```

**Also callable by AI agents** via `courses_list`, `courses_get`, `courses_create`,
`courses_add_module`, `courses_add_lesson`, `courses_build`, `courses_delete`.

## Communities — `scripts/communities.mjs`

Run a GHL Community (Skool-style member portal, e.g. `community.rocketlauncher.ai`).
Internal endpoint `services.leadconnectorhq.com/communities`, authed with a **firebase portal
token** (`source:PORTAL_USER`) — distinct from the admin JWT, so it needs its own one-time login
into a persistent browser profile (`~/.rlu-ghl/community-profile`). External image URLs attach to
posts directly (no upload). Attaching a course drops a Membership product into the group's Learning tab.

```bash
node scripts/communities.mjs login                              # one-time headful login
node scripts/communities.mjs groups                            # list communities
node scripts/communities.mjs channels  <gid>
node scripts/communities.mjs channel   <gid> --name "X" [--announce]
node scripts/communities.mjs posts     <gid> <channelId>
node scripts/communities.mjs post      <gid> <channelId> --title "X" --content "<p>HTML</p>" [--image URL ...]
node scripts/communities.mjs courses   <gid>                   # courses in the group
node scripts/communities.mjs attach-course <gid> <productId>   # link a course to the community
node scripts/communities.mjs del-post  <gid> <postId> --yes
# every command takes --loc <id> (or $GHL_LOCATION_ID) and --json
```

Token override: `RLU_PORTAL_TOKEN=<fresh token>` skips the profile harvest. The GHL portal token
is short-lived (minutes) — the CLI harvests a fresh one per run from the persistent profile.

**Also callable by AI agents** via `communities_groups`, `communities_channels`,
`communities_posts`, `communities_create_post`, `communities_create_channel`,
`communities_group_courses`, `communities_attach_course`, `communities_delete_post`.

## WhatsApp — `scripts/whatsapp.mjs`

Drive `web.whatsapp.com` with a persistent Playwright profile (scan the QR once).

```bash
node scripts/whatsapp.mjs login                    # scan QR once, session persists
node scripts/whatsapp.mjs chats                     # list recent chats
node scripts/whatsapp.mjs contacts
node scripts/whatsapp.mjs read    <chat>            # read a conversation
node scripts/whatsapp.mjs send    <chat> "message"
node scripts/whatsapp.mjs media   <chat> <file>
node scripts/whatsapp.mjs export  <chat>
```

## Generic backend caller — `scripts/ghl-api.mjs`

The escape hatch: run **any** internal `backend.leadconnectorhq.com` request from inside a logged-in page (cookies + token-id match the real app). Use it to reverse-engineer or drive an endpoint that has no dedicated script yet.

```bash
node scripts/ghl-api.mjs get  <pageId>                        # dump page/data JSON
node scripts/ghl-api.mjs raw  GET  <path>                     # arbitrary backend GET
node scripts/ghl-api.mjs raw  POST <path> <jsonFileOrInline>  # arbitrary backend POST
```

## AI voice — `scripts/ai-call.mjs`

Place a real GHL softphone call and let an AI agent talk to the callee (mic hijack + audio tap via `scripts/lib/inject.js`).

```bash
node scripts/ai-call.mjs --mode wav   ...   # play a local-TTS WAV into the call (no API key) — proves injection
node scripts/ai-call.mjs --mode ai    ...   # full duplex via OpenAI Realtime (needs OPENAI_API_KEY)
```

## Email a link — `scripts/send-preview-email.mjs`

Send any site/preview link to an address via the **official** API (Bearer PIT): upsert contact → POST a conversations Email.

```bash
node scripts/send-preview-email.mjs <toEmail> <previewUrl>
```

---

## MCP server (the AI-facing plane)

The MCP server exposes 500+ official GHL API tools plus the Tier-2 bridges. Manage it with `scripts/ghl-mcp.mjs` (wrapped by npm scripts):

```bash
npm run build              # compile src/ → dist/  (required before running the server)
npm run setup              # guided setup
npm run doctor             # health check
npm run tools:list         # list every registered MCP tool
npm run configure:claude   # wire the server into Claude  (also :codex :cursor :windsurf)
npm run start:stdio        # run the stdio MCP server
```

To add a Tier-2 capability to the AI plane: build the CLI in `scripts/`, then add a thin `src/tools/<name>-tools.ts` that bridges to it (see `rentals-tools.ts` for the pattern — no GHL client, spawns the CLI, parses `--json`) and register it in `src/tool-registry.ts`.

---

## Dev / recon scripts

`capture-*`, `probe-*`, `recon-*`, `nav-*`, `learn-*`, `enum-*`, `extract-*`, `explore.mjs` are the reverse-engineering harnesses used to decode internal APIs (they record network + DOM + screenshots). They are dev tools, not durable commands — kept for when GHL ships a new surface to crack. `native-*`, `builder-*`, `build-site.mjs`, `finalize-site.mjs` are the funnel-builder proof-of-concept builders; see `docs/tier2-funnel-builder.md`.
