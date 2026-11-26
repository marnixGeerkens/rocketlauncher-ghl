# Common recipes

All commands assume `rlu-ghl auth status` already shows Tier 1 ready.

## Find a contact, then read full detail
```bash
rlu-ghl call search_contacts '{"query":"ada@x.io","limit":3}'
rlu-ghl call get_contact '{"contactId":"<id-from-above>"}' --json
```

## Add a lead (preview → confirm)
```bash
# 1) preview
rlu-ghl call create_contact '{"firstName":"Ada","lastName":"Lovelace","email":"ada@x.io","tags":["new-lead"]}' --dry-run
# 2) after the user says yes
rlu-ghl call create_contact '{"firstName":"Ada","lastName":"Lovelace","email":"ada@x.io","tags":["new-lead"]}' --yes
```

## Tag / update an existing contact
```bash
rlu-ghl call update_contact '{"contactId":"<id>","tags":["vip"]}' --dry-run
rlu-ghl call update_contact '{"contactId":"<id>","tags":["vip"]}' --yes
```

## Pipelines & opportunities
```bash
rlu-ghl tools list -c opportunities
rlu-ghl call search_opportunities '{"limit":5}'
```

## Calendars & appointments
```bash
rlu-ghl tools list -c calendars
rlu-ghl call get_calendars '{}'
```

## Inspect what's available for a domain you don't know
```bash
rlu-ghl tools list -s invoice
rlu-ghl tools list -s workflow
```

## Workflows (Tier 2)
Workflow **create** and **list** run through the internal API (Tier 2), which needs a harvested
session token — run `rlu-ghl auth login` once, or set `GHL_INTERNAL_TOKEN` for a one-off.

```bash
# list workflows (read; served by Tier 2)
rlu-ghl call list_workflows

# create a draft workflow — preview first (no mutation)
rlu-ghl call create_workflow '{"name":"My new workflow","companyId":"<agencyId>"}' --dry-run
# then, only after the user confirms:
rlu-ghl call create_workflow '{"name":"My new workflow","companyId":"<agencyId>"}' --yes
```

The dispatcher auto-selects Tier 2 for `create_workflow`; if the token is missing/expired it
falls through and tells you to re-login. Never fabricate a created workflow — if it can't run, say so.

## Build a complete workflow WITH steps (Tier 2 — the flagship)
The public API cannot create workflow steps; `rlu-ghl` can, via the internal auto-save path.

```bash
# A) explicit steps from JSON (inline or @file). Preview first, then execute.
rlu-ghl workflow inject @my-workflow.json --dry-run
rlu-ghl workflow inject @my-workflow.json --yes
# my-workflow.json: { "name":"…", "triggers":[{"type":"contact_created"}],
#                     "steps":[{"type":"wait","attributes":{…}},{"type":"add_contact_tag","attributes":{"tags":["lead"]}}] }

# B) natural language — GHL's AI builder plans it and we persist it for real
rlu-ghl workflow build-ai "When a contact is created, wait 1 hour, add the tag hot-lead, then email them a welcome." --yes
```
Both verify the steps landed in Firebase and print the builder URL. `type` values come from
`catalog/actions.json`; trigger types from `catalog/triggers.json`. Steps you omit attributes for
inherit that action's catalog defaults. Use `inject` when you know the exact steps; use `build-ai`
to go from an idea. Delete with `rlu-ghl call delete_workflow '{"workflowId":"…"}' --yes --force`.

## Organize workflows into folders (Tier 2)
```bash
# create a folder, then drop a new workflow into it
FID=$(rlu-ghl workflow create-folder "Lead Nurture" --yes --json | jq -r .id)
rlu-ghl workflow inject @nurture.json --folder "$FID" --yes
# delete a folder (double-gated)
rlu-ghl call delete_folder "{\"folderId\":\"$FID\"}" --yes --force
```

## Keep Tier 2 alive
The harvested internal token lasts ~1h. If `rlu-ghl auth status` shows Tier 2 expired, run
`rlu-ghl auth refresh` (headless, no re-login) before workflow writes.
