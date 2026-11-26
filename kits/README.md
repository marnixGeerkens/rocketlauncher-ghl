# Portable kits

A kit is a folder of plain JSON files that describes everything inside a GoHighLevel sub-account
(workflows, funnels, custom fields, agents, courses, ...) so it can be rebuilt in **any** account.
It replaces native snapshot share links, which stop working when the agency that owns them is cancelled.

```bash
# 1. export (read-only) from a live location
rlu-ghl kit export --loc <sourceLocationId> --out kits/my-kit --company <agencyId>

# 2. preview the rebuild in another account (dry-run is the default, nothing is written)
rlu-ghl kit import --loc <targetLocationId> --from kits/rocketlauncher-master

# 3. apply it (BOTH flags are required)
rlu-ghl kit import --loc <targetLocationId> --from kits/rocketlauncher-master --yes --confirm
```

Credentials: the target location needs its own Private Integration Token (`rlu-ghl pit create`, or
`GHL_API_KEY` + `GHL_LOCATION_ID` in `~/.rlu-ghl/.env`) for Tier 1, and a Tier-2 session
(`rlu-ghl auth login` / `auth refresh`) for workflows, funnels, agents, courses, rentals, AI Studio.
Use `--only tags,workflows` to limit either command to some asset types.

## What a kit contains

`manifest.json` lists every asset type with its count, the tier that served it, and why a type was
skipped. One `<type>.json` per asset type holds `{ type, count, items }`. **Config only**: no contacts,
conversations, opportunities or messages.

Stripped on export (see `src/kit/strip.ts`, covered by `tests/kit.strip.test.ts`):

- tokens, API keys, JWTs, bearer strings, webhook/Slack secrets -> `<REDACTED>`
- custom values that look like secrets -> `<SET_ME:name>`, listed under `secretPlaceholders` in the manifest
- e-mail addresses -> `you@example.com`, phone numbers -> `+15550100100`
- user ids / authorship keys, connected third-party accounts of plugins (marketplace/MCP)
- the source location and agency ids -> `@@LOCATION_ID@@` / `@@COMPANY_ID@@` (import substitutes the target ids)

## How import works

1. Reads the kit and the target location (reads only in dry-run) and prints a plan per asset type.
2. Order: tags / custom fields / custom values -> pipelines / calendars / knowledge bases -> forms /
   funnels -> workflow folders / workflows -> agents / courses / rentals / dashboards / AI Studio projects.
3. Every created asset records `sourceId -> newId`. Workflow steps, triggers, funnel pages and agent
   configs are rewritten with that map (`src/kit/remap.ts`). Workflows that point at workflows created
   later are saved a second time once all ids exist.
4. Assets are matched by name. Existing ones are never overwritten; their ids still feed the map.
5. Ids the importer cannot map (forms, users, uploaded media, unimported types) are listed as
   "references with no mapping" so you know what to wire by hand.
6. Writes need `--yes --confirm`, honour `RLU_TEST_LOCATION`, and are appended to the audit log
   (`~/.rlu-ghl/audit.jsonl`, values redacted). Workflows and agents are created as **drafts**.

## Coverage

Tier 1 = public v2 API with the location PIT, Tier 2 = internal API with the session JWT.
"Importable" is verified only as far as the status column says; see "What was verified" below.

Counts are what `kits/rocketlauncher-master` holds (exported live from the source location on the
export date in its `manifest.json`). The source account kept evolving after Master Snapshot v1.8, so
some counts differ from the v1.8 inventory (workflows 176 vs 144, tags 117 vs 89, calendars 7 vs 3,
AI Studio projects 66 vs 62, Super Agents 25 vs 38, custom fields 62 vs 94).

| Asset type | Exported | Importable | Tier | Known gaps |
|---|---|---|---|---|
| tags | 117 | yes | 1 | none |
| custom-fields | 62 | yes | 1 | contact + opportunity fields only (`model=all`); field folders and standard fields are skipped, fields land ungrouped; other models/custom objects are not read |
| custom-values | 56 | yes | 1 | 5 secret-looking values exported as `<SET_ME:name>` (see manifest) |
| pipelines | 13 | yes | 2 | created with the Tier-2 session (`POST /opportunities/pipelines`); the location PIT gets HTTP 401 "The token is not authorized for this scope" because `pipelines.create` is not in the PIT scope catalog |
| calendars | 7 | yes (partial) | 1 | users/team members and availability overrides are not copied; a `round_robin` calendar needs a team member (`HTTP 400 No team member found.`): it gets all users of the target, or is created as a plain `event` calendar when the target has no users |
| knowledge-bases | 2 (FAQs) | yes | 1 | `POST /knowledge-bases/` creates the KB, then its FAQs are loaded; crawler sources and uploaded documents are not exported |
| forms | 1 (metadata) | match by name only | 1 | no public endpoint reads or creates form layouts (the public API only lists forms and submissions); rebuild by hand |
| funnels | 17 (pages + `pageData`) | yes | 2 | native pages need one builder Ctrl+S compile to render; custom domains, global sections, popups outside `pageData` are not copied |
| workflow-folders | 26 | yes | 2 | none |
| workflows | 176 (steps + triggers) | yes (as drafts) | 2 | integration accounts, phone numbers, domains, form/user/media ids cannot be mapped (listed after import); publish by hand |
| super-agents | 25 | yes (build + config PUT, as drafts) | 2 | plugin/MCP connections are account-bound and dropped: reconnect after import |
| voice-agents | 19 | partial | 2 (list) + 1 (create) | core config only; actions, phone numbers, knowledge links are not replayed; a cloned/custom voice that does not exist in the target (`The voice id is invalid.`) falls back to the default voice |
| conversation-ai | 1 | no (export only) | 1 | recreate by hand |
| agent-studio (classic) | 0 | no (export only) | 2 | the source has none; write endpoints unverified |
| courses | 2 (text/HTML) | yes | 2 | uploaded videos/files and offers are not copied |
| rentals | 12 (8 rentals, 3 rental categories, 1 service category) | yes | 2 | image URLs keep pointing at the source media library |
| dashboards | 2 | empty dashboards only | 2 | widgets/layout are in the JSON but not replayed |
| vibe-projects (AI Studio) | 66 | yes (files restored) | 2 (4 at a time, each `edit-code` takes ~45 s) | binary asset chunks (`*.b64`, about 41 MB), lockfiles, build output and files over 400 KB are skipped (listed per project under `skippedFiles`); project secrets are never exported |
| design-kit (brand boards) | 1 | no (export only) | 1 | recreate by hand |
| review-settings | skipped | no | - | the public review-settings endpoints return 404 |
| contact-views | skipped | no | - | no readable endpoint for the contact detail view layout |

Not covered at all: communities, SaaS plans, snapshots/templates of emails and SMS, memberships offers,
Ask AI skills (use `rlu-ghl askai skill pull`), anything that is CRM data.

Remaining personal strings: the owner's brand name appears in e-mail signatures and sender names
inside workflows, custom values and voice agents (intentional branding). Replace it after import.

## What was verified

Live, read-only (against the source location): `kit export` of every type above, and
`kit import --dry-run` of the bundle against the same location. The dry-run only exercises the
"already exists" branch (every asset matched by name, nothing to create); it wrote nothing (no
`kit.*` entries in the audit log).

Unit tests (`tests/kit.*.test.ts`): secret/PII stripping, custom-value placeholders, id tokenising,
id remapping (values, substrings, keys, longest-id-first), unresolved-reference reporting, and the
importer with an in-memory target (dry-run writes nothing, closed gate refuses writes, open gate
creates tags and maps existing pipeline stages by name).

Live write test (2026-11-26) into a brand-new empty sub-account, stage by stage, with read-backs:
tags 117, custom fields 62, custom values 56, pipelines 13, calendars 7, knowledge bases 2 (+10 FAQs),
funnels 17 (page content re-read), courses 2 (11 modules / 35 lessons), rentals 8 + 3 rental categories +
1 service category, workflow folders 26, workflows 176 (15 sampled, step counts equal), voice agents 19,
dashboards (1 created, the default one matched), super agents 25, AI Studio projects 66.

Known limits seen live:

- AI Studio renames projects on the server, so name matching cannot recognise a project from an earlier,
  interrupted run: re-running `--only vibe-projects` after a partial run creates duplicates. Run it once.
- Super agents and workflows are matched by name; re-running is safe (the agent list is paged, the server caps a page at 25).
- Dashboards: widgets are not replayed, and the default "Dashboard" matches by name.
- Forms, Conversation AI, brand boards and classic Agent Studio stay manual/export-only.
