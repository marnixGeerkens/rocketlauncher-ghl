# Client provisioning — onboard any client end-to-end

One command turns a client name into a fully controllable GoHighLevel sub-account with its
own all-scope API key, saved as a per-client credential file. This is the foundation of the
**AI Website Factory**: provision → then build website / voice AI / calendar / automations
against that sub-account's key.

Script: **`scripts/provision-client.mjs`** (in this repo, no secrets). Live-verified 2026-06-30.

## What it does
```
mint session token (refresh→access, ~30-day, no browser)
  → [optional] create sub-account via Tier-1 with the AGENCY PIT
    → create an all-scope (154) Private Integration Token = the client's API key
      → save ~/.rlu-ghl/clients/<slug>.env (chmod 600) + clients/index.json registry
```

## Run it
```bash
cd ~/rlu-ghl

# new client (creates the sub-account + PIT)
node scripts/provision-client.mjs --name "Acme Plumbing"

# new client from a snapshot (loads a full template into the sub-account)
node scripts/provision-client.mjs --name "Acme Plumbing" --snapshot <snapshotId>

# PIT only, on a sub-account that already exists
node scripts/provision-client.mjs --loc <locationId> --name "Acme Plumbing" --no-subaccount

# bulk (CSV; columns: name[,companyId][,snapshot][,loc], header optional)
node scripts/provision-client.mjs --batch clients.csv

# preview without writing anything
node scripts/provision-client.mjs --name "Acme" --dry-run

# machine-readable output for the factory
node scripts/provision-client.mjs --name "Acme" --json
```
Other flags: `--company-id <id>` `--country BE` `--timezone Europe/Brussels` `--account <session>`.
Idempotent: a client already in `clients/index.json` is skipped (re-runs are safe).

## Use a provisioned client
```bash
source ~/.rlu-ghl/clients/<slug>.env      # sets GHL_LOCATION_ID + GHL_API_KEY
rlu-ghl call <tool> '{...}'               # every Tier-1 call now runs as that client
# or inline:  GHL_API_KEY=<pit> GHL_LOCATION_ID=<loc> rlu-ghl call <tool> '{...}'
```

## Secrets (never in the repo)
Resolution order, read at runtime only:
- **Agency PIT** (creates sub-accounts): `$GHL_AGENCY_PIT` → `$GHL_API_KEY` → `~/.rlu-ghl/agency/pits.json:.agencyPit`
- **companyId**: `--company-id` → `$GHL_COMPANY_ID` → `pits.json:.companyId`
- **Session** (creates the PIT): `~/.rlu-ghl/sessions/<account>/tokens.json` (from `rlu-ghl auth login`; refresh tokens last ~30 days, then re-login)

Output secrets live in `~/.rlu-ghl/clients/` (mode 600, gitignored, outside the repo). The
registry `index.json` stores only a **masked** token. Never commit any `.env`/`pits.json`.

## How it works (the decode)
- Sub-account create = **Tier-1** `POST services…/locations/` `{name,companyId,country,timezone,snapshotId?}`
  with an **agency-level PIT** (company scopes). The per-location User JWT 401s here.
- PIT create = `POST backend…/marketplace/private-integration/location/{loc}`
  `{name,description,scopes,locationId}` → `{activeToken:"pit-…"}` (returned once; cap 5/location).
- Full endpoint decode: `internal-api.md` (Private Integration tokens + sub-account create sections).

## Equivalent CLI (same capability, built into rlu-ghl)
```bash
rlu-ghl location create --name "Acme" --company-id <agency> [--snapshot <id>] --yes
rlu-ghl provision --create-subaccount --company-id <agency> --name "Acme" --yes
rlu-ghl provision --loc <existingLoc> --name "Acme" --yes
rlu-ghl clients          # list provisioned clients
```
The script is the batch/factory wrapper; the CLI is for one-offs.
