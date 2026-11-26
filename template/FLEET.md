# FLEET — pushing template improvements to existing client sites

How a change to the master template reaches N already-deployed client sub-accounts.

## What GHL actually supports (verified in repo, tier 1)
- `create_snapshot` `{companyId, locationId, name}` — snapshot the master location again
  (src/tools/snapshots-tools.ts:68). Each refresh = a NEW snapshot id (GHL snapshots are
  immutable); keep the id log below.
- `push_snapshot_to_subaccounts` `{snapshotId, companyId, locationIds[], override{...}}`
  — POST /snapshots/{id}/push (src/tools/snapshots-tools.ts:159). The `override` object
  is the selective-load knob: `{workflows, campaigns, funnels, websites, forms, surveys,
  calendars, automations, triggers}` booleans.
- `get_snapshot_push_status` / `get_latest_snapshot_push` — poll per push/location.
- CAVEAT: push/list/create paths are NOT in GHL's official OpenAPI spec (hand-written
  legacy paths, flagged in Phase-1 audit). They work today; health-check before relying
  on them in bulk, and re-verify after GHL platform releases.

## Why push beats redeploy
Redeploy (new sub-account per template version) would orphan client data: contacts,
conversations, reviews, form submissions, domain wiring. Never redeploy an existing
client. Custom values live OUTSIDE the pushed asset types, so a selective push updates
pages while every client's values keep resolving — the whole point of the CV-only
template contract.

## The prescribed procedure (per template release)
1. Edit the master template location (hand, classic builder). Never touch client sites.
2. `rlu-ghl call create_snapshot '{"companyId":…,"locationId":<master>,"name":"trades-template vN"}'`
   (agency PIT). Record id below.
3. Canary: push to ONE test client first:
   `rlu-ghl call push_snapshot_to_subaccounts '{"snapshotId":<vN>,"companyId":…,"locationIds":["<canary>"],"override":{"funnels":true,"websites":true,"forms":true,"workflows":true}}'`
   — ONLY the asset types the release touched; everything else false/omitted.
4. Verify canary: `rlu-ghl template deploy --input <canary>.json --loc <canary> --yes`
   (idempotent CV pass + rendered-page verification — catches a renamed/typo'd merge tag
   instantly as an unresolved `{{ custom_values.* }}`).
5. Fleet: same push with all client locationIds (batch ≤20 per call, poll
   `get_snapshot_push_status` between batches), then the verify loop over every client:
   `for loc in clients: template deploy --loc $loc --input <client>.json --yes`.
6. New schema fields in the release? Ship schema.json vN+1, extend each client JSON
   (copy engine `--notes` re-run or manual), inject BEFORE pushing pages that reference
   the new tags — order matters: values first, pages second, so nothing renders
   unresolved in between.

## Risks / open items
- Push semantics on client-modified assets (client edited a page manually): assume
  OVERWRITE of same-named assets. Policy: clients never edit pages (self-serve = custom
  values only, template/SELFSERVE.md), so overwrite is the desired behavior.
- Affiliates' sub-accounts live under THEIR agency — our push can't reach them. Affiliate
  fleet updates ship as a new master snapshot share link + release note; they re-import
  and push within their own agency. Document per release.
- **Snapshot CREATE is UI-only.** `create_snapshot` in the registry POSTs `/snapshots/`
  which returns 404 — that path does not exist. Verified 2026-07-29. Making a new
  template version = Agency Dashboard → Account Snapshots → Create new snapshot →
  name + sub-account → select assets → Create (30 seconds). Everything after that
  (list, push, deploy) is tier-1 automated. Do not add a fabricated create endpoint.
- Snapshot id log:
  | version | snapshotId | date | note |
  |---------|-----------|------|------|
  | v1 | `gh6pdtIEBHQpjUB6IID8` | 2026-07-29 | first build — superseded (default values still contained raw newlines) |
  | v2 | `KbYk9jYsDOVHiJv1TTuO` | 2026-07-29 | sanitized defaults — superseded (broken-logo placeholder showed as a broken image) |
  | v3 | `0HvAYDbGNr5kHGwX0NHQ` | 2026-07-29 | logo fallback — superseded by the typography + button-contrast pass |
  | **v4** | **`<YOUR_SNAPSHOT_ID>`** | 2026-07-29 | **current — deploy from this one.** Master location `dQESUYtfMJZKuQfQyeVy`, funnel `oMHYBke3bUWeR7C0mnv5`, 35 pages. Archivo/Source Sans 3 typography; button text forced white over GHL's own link color |
