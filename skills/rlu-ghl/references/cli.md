# rlu-ghl CLI reference

## Global flags (apply to any command)
| Flag | Effect |
|---|---|
| `--json` | Emit raw JSON instead of the compact summary. |
| `--dry-run` | Preview a write without executing it. |
| `--yes` | Confirm + execute a write/destructive tool (safe-mode bypass). |
| `--tier <1\|2\|3>` | Force a tier instead of auto-select + fall-through. |
| `--api-version <v>` | Override the GHL `Version` header for this call. |
| `--verbose` | Show upstream `[GHL API]` debug logging on stderr. |

## Commands

### `rlu-ghl auth status`
Prints the location id, redacted API key, API version, and readiness of each tier. Exit code
non-zero if Tier 1 can't make a read call.

### `rlu-ghl auth login [--account <name>] [--app-url <url>] [--headless] [--timeout <ms>]`
Tier-3 interactive login. Opens a browser to the GHL app; once you reach the app shell it saves
the session (`storageState.json`) under `~/.rlu-ghl/sessions/<account>/` and harvests the Tier-2
bearer token. First login must be headful (to pass password/2FA); reuse is headless. This is the
one-time step that activates Tiers 2 and 3.

### `rlu-ghl auth refresh [--account <name>] [--timeout <ms>]`
**Headless** Tier-2 token refresh — no interactive login. Reloads the saved `storageState` (its
refresh cookies last ~30 days) so GHL mints a fresh ~1h access token, then re-harvests it. Run this
when `auth status` shows the Tier-2 token expired; far lighter than a full `auth login`.

### `rlu-ghl browser whoami [--account <name>]`
Tier-3 UI-only read: opens the saved session headless, loads the app, and reports the resolved
URL/title plus which anchor selectors are present (selector-drift signal). Mutates nothing.

### `rlu-ghl tools list [options]`
List the Tier-1 capability registry.
- `-s, --search <text>` — name/description substring
- `-c, --category <name>` — category/module (e.g. `contacts`, `opportunities`, `calendars`)
- `-a, --access <kind>` — `read` | `write` | `delete`
- `-l, --limit <n>` — max rows (default 60)

Each row: `tool_name  [category; access; destructive?; stability]`.

### `rlu-ghl call <tool> [argsJson] [flags]`
Dispatch one tool across tiers. `argsJson` is a JSON object string.
- Reads run immediately.
- Writes are **blocked** unless `--dry-run` (preview) or `--yes` (execute).
- Success prints `✓ <tool> — served by Tier N (...)` plus a compact summary; failures print
  `✗ <tool> failed: <redacted message>` with a non-zero exit.

### `rlu-ghl workflow inject '<json>' [--account <name>]`  (Tier 2, write-gated)
Create a workflow **with steps + triggers** in one shot — the thing the public API can't do.
`<json>` is inline or `@path/to/file.json`:
```json
{
  "name": "New Lead Nurture",
  "triggers": [{ "type": "contact_created", "name": "Contact Created" }],
  "steps": [
    { "type": "wait", "name": "Wait 1 hour", "attributes": { "startAfter": { "type": "hours", "value": 1, "when": "after" } } },
    { "type": "add_notes", "attributes": { "html": "<p>New lead</p>" } },
    { "type": "add_contact_tag", "attributes": { "tags": ["lead"] } }
  ]
}
```
- `type` = one of the 64 catalog actions (`references/catalog/actions.json`); `attributes` are
  merged over the bundled action defaults, so you only specify what you want to change.
- Steps are auto-linked (ids/order/next assigned). Triggers from `references/catalog/triggers.json`.
- `--folder <folderId>` (or `"folderId"` in the JSON) places the workflow in a folder.
- `--dry-run` previews the create/trigger/auto-save plan (token redacted); `--yes` executes.
- On success: prints the step list and `✓ verified: steps persisted to Firebase` + the open URL.

### `rlu-ghl workflow update <workflowId> '<json>' --yes`  (Tier 2, write-gated)
**Replaces** an existing workflow's steps. `<json>` = `{ "steps":[{type,…}], "name"?, "triggers"?:[…] }`
(inline or `@file.json`). The new step list wholesale-replaces the old one (auto-save). `--dry-run`
shows the planned replacement; `--yes` executes. Verifies persistence in Firebase. Use `inject` to
create, `update` to edit.

### `rlu-ghl workflow create-folder <name> [--parent <id>] [--account <name>]`  (Tier 2)
Create a workflow folder. `--parent` nests it under another folder. Place workflows in a folder
with `rlu-ghl workflow inject … --folder <folderId>` (or `"folderId"` in the JSON). Delete a folder
with `rlu-ghl call delete_folder '{"folderId":"…"}' --yes --force`.

### `rlu-ghl workflow build-ai "<prompt>" --yes [--account <name>]`  (Tier 2 + AI)
Natural-language → a fully-built, **persisted** workflow via GHL's own AI builder. Plans the
actions/triggers, auto-resolves any clarifications with sensible defaults, then persists through
the same auto-save path so the steps actually appear in the builder. `--dry-run` previews; `--yes`
executes (it creates a workflow). Prints the resulting steps + open URL.

## Exit codes
| Code | Meaning |
|---|---|
| 0 | success (or dry-run preview) |
| 1 | error, blocked write, or forced-tier unsupported |
