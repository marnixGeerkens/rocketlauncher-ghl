# AI Studio — "Vibe AI" website builder (Tier 2, internal)

> Discovered from the user's own session. AI Studio is GHL's **Vibe AI** builder (prompt → website).
> Host: `backend.leadconnectorhq.com/vibe-ai`. Uses the GHL "alt id" convention
> `?alt_id={locationId}&alt_type=location`, origin `leadgen-vibe-ai-builder.leadconnectorhq.com`,
> auth = the harvested User JWT. Generation output streams into **Firebase Firestore** (the same
> Firebase pattern as workflow steps).

## Generation flow (captured live, end-to-end)
1. `POST /vibe-ai/projects?alt_id={loc}&alt_type=location`  body `{ "name": "<project name>" }`
   → `201 { project: { id, slug, name, … } }`   (note: wrapped in `project`)
2. `POST /vibe-ai/projects/{id}/chat?alt_id=…`  body `{ "message": "<prompt>" }`
   → `202 Accepted` — async generation; the site streams into the editor via Firestore.
- Iterate by POSTing more `chat` messages to the same project.

## Endpoints (confirmed)
- `GET  /vibe-ai/projects` → list projects (each: `id, name, slug, created_by, starred_at, folder_id,
  custom_domains, published_version_id, published_at, thumbnail_url`).
- `GET  /vibe-ai/projects/{id}` → project detail.
- `POST /vibe-ai/projects` → create (body `{name}`).
- `POST /vibe-ai/projects/{id}/chat` → generate / iterate (body `{message}`, 202 async) — **spends AI credits**.
- `GET  /vibe-ai/projects/{id}/files` → **full source**: `[{ id, path, kind, content, updated_at }]`.
- `POST /vibe-ai/projects/{id}/edit-code` → **direct file write** (body `{ changes:[{path,content}],
  commit_message }`). Replaces each path's full content. **Bypasses the chat/LLM → ZERO AI credits.**
- `GET  /vibe-ai/projects/{id}/routes` → pages `[{ path, label, order }]`.
- `GET  /vibe-ai/projects/{id}/sandbox` → live-preview build `{ has_builds, ready, url }`
  (`url` = `https://{projectId}.vibepreview.com` when ready).
- `POST /vibe-ai/projects/{id}/sandbox` → trigger a sandbox rebuild (refresh preview after editing).
- `GET  /vibe-ai/folders` → project folders.
- `GET  /vibe-ai/banners/active` → status banner.

## The editor: code, live preview, SEO, publish (decoded live)
A Vibe project is a **full Vite + React + TypeScript + shadcn/ui + Tailwind** codebase (~77 files).
The editor (frame `leadgen-vibe-ai-builder.leadconnectorhq.com`) has a **Preview** ↔ **Code** toggle
(`data-testid` `panel-preview`/`panel-code`), a CodeMirror file editor (editable → "Save"/"Discard"
commit, which fires `edit-code`), a chat (`chat-textarea`, spends credits), and a `publish-button`.
- **Code editing without credits:** read `/files`, change content, POST `/edit-code`. Verified live
  (rewrote `robots.txt`, read back identical). This is how you "control every aspect" cheaply — write
  meta tags, `sitemap.xml`, components, styles, copy, etc. directly.
- **SEO:** the SEO tab (Settings → SEO) shows an "Advanced SEO Support" prerender toggle (needs a
  published project + custom domain) plus "Copy prompt" helpers for social-preview meta + sitemap.
  Because meta tags live in `index.html`/route files, **edit them directly via `edit-code`** — no
  credits. The publish flow's step-2 "Website info" also edits `<title>`/description/social image.
- **Media library / reference images:** the chat attach (`+`) → **Upload image** | **Media library**
  → (**Insert link** | **Add reference image**). Media library is GHL's *standard media storage*
  (the shared `MediaFilesModal`); images resolve to URLs — reference them in code via `edit-code`
  (no credits) or feed them to the AI as a reference (credits). "Add reference image" is how you ask
  the AI to recreate a found website from a screenshot.

## CLI (shipped)
```
rlu-ghl vibe list                          # all website projects (⭐ = starred)
rlu-ghl vibe get    <projectId>            # project detail
rlu-ghl vibe create "<prompt>" --yes       # generate a website from a prompt (--name optional)
rlu-ghl vibe chat   <projectId> "<msg>" --yes   # iterate on a site via AI (spends credits)
rlu-ghl vibe files  <projectId>            # list source files (path + size)
rlu-ghl vibe file   <projectId> <path>     # print one file's content
rlu-ghl vibe pull   <projectId> [dir]      # download the whole site source locally
rlu-ghl vibe edit   <projectId> <path> --file <local>|--content "…" --yes   # write 1 file, NO credits
rlu-ghl vibe push   <projectId> <dir> --yes   # push only changed files from a local dir, NO credits
rlu-ghl vibe routes <projectId>            # list pages/routes
rlu-ghl vibe sandbox <projectId>           # preview build status + {id}.vibepreview.com URL
rlu-ghl vibe rebuild <projectId>           # trigger a preview rebuild after editing
rlu-ghl vibe publish <projectId> [--version <id>] [--slug <slug>] --yes   # ship live
```
`create`/`chat`/`edit`/`push`/`publish` are write-gated (`--dry-run` preview / `--yes` execute).
`edit`/`push` do **not** use AI credits (direct `edit-code`). Power loop:
`pull` → edit locally with full tooling → `push` (diffs and sends only changed files) → `rebuild` →
`sandbox` (preview URL) → `publish` (public URL). Verified live end-to-end: a hand-built React
landing page injected via `push` and **published to `rocket-launcher-land.vibepreview.com`**.

## Publish (confirmed)
- `POST /vibe-ai/projects/{id}/publish`  body `{ "version_id": "<buildId>" }`
  → `200 { live_url: "{slug}.vibepreview.com", primary_custom_domain, published_at, … }`.
- The **`version_id` of the latest build is delivered to the editor over the Firestore realtime
  channel** (the `vibe-platform` database) — there is **no REST list endpoint** (`/versions` 404s).
  So: pass `--version <id>` (copy it from the publish dialog / DevTools) to ship a freshly-built
  version; with no id, `vibe publish` re-publishes the project's current `published_version_id`
  (read from the project object). A no-id "publish latest build" needs a Firestore read or driving
  the UI publish (Tier-3) — the UI flow is: `publish-button` → popover Publish (pick URL) → "Website
  info"/SEO "Apply changes" → final Publish (fires the POST).
- The public preview/published site sits behind **Cloudflare bot protection** — screenshot it with
  **headful** Chrome (`scripts/shot-site.mjs`), not headless.

## Notes / not-yet-built (do NOT fabricate)
- **Custom domains** (`POST`-to-connect) and **project delete**: endpoints not captured — do not guess.
- A Firebase web API key is exposed by the client for the Firestore listen channel (build-version +
  generation progress) — the build `version_id` for publish lives here.
