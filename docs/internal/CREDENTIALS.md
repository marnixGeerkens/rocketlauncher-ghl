# rlu-ghl credentials — the one true setup

**A GHL Private Integration Token (PIT) is a bearer token. It is NOT tied to a PC.**
The same token works from any machine, any `curl`, any PC. If a token "stops
working" on one machine it is dead everywhere — it was revoked/regenerated in
GHL, not blocked per-machine. Proof: a revoked PIT returns `HTTP 401` from raw
`curl` with zero rlu-ghl involved.

So the rule is simple: **one credential file, copied identically to every PC.**
Never mint a token "per PC."

## Two scopes, two tokens

GHL PITs are minted at one of two scopes. They do different jobs:

| Token | Env var | Scope | Does | Fails on |
|-------|---------|-------|------|----------|
| **Location PIT** | `GHL_API_KEY` | one sub-account | contacts, email, conversations, social, calendars | agency ops → `403` |
| **Agency PIT** | `GHL_AGENCY_API_KEY` | whole company | create sub-accounts, list all locations | — |

- Day-to-day work is the **location PIT** in `GHL_API_KEY` (default channel).
- Agency ops (`rlu-ghl location create`, `provision --create-subaccount`) use
  `GHL_AGENCY_API_KEY`. If it's unset, they fall back to `GHL_API_KEY` — so a
  single agency PIT in `GHL_API_KEY` also works if GHL lets it hit location
  endpoints.

`rlu-ghl auth status` shows both keys (redacted) and which tiers are ready.

## The canonical file — `~/.rlu-ghl/.env`

Identical on **every** PC. Lives OUTSIDE the git repo.

```
# rlu-ghl credentials — MAIN ACCOUNT. Local secret store, NEVER commit.
GHL_API_KEY=pit-…            # LOCATION PIT (RocketLauncher sub-account)
GHL_AGENCY_API_KEY=pit-…     # AGENCY PIT (company scope) — optional
GHL_LOCATION_ID=<YOUR_LOCATION_ID>   # RocketLauncher AI
GHL_COMPANY_ID=<YOUR_AGENCY_COMPANY_ID>    # the agency
GHL_API_VERSION=2021-07-28
# OPENAI_API_KEY=sk-…        # bremakker only (AI softphone) — do NOT copy to other PCs
```

## Creating the tokens (GHL UI — the only manual step)

- **Location PIT:** GHL → open the sub-account → Settings → Private Integrations
  → *Create* → grant all scopes → copy `pit-…` → `GHL_API_KEY`.
- **Agency PIT:** GHL → **Agency** Settings → Private Integrations → *Create* →
  grant scopes incl. `locations.write` → copy `pit-…` → `GHL_AGENCY_API_KEY`.

## Rotating / adding a PC — never drift again

1. Edit `~/.rlu-ghl/.env` on the main PC (bremakker).
2. Push it: `pwsh scripts/sync-env.ps1 benq`  (strips `OPENAI_API_KEY`).
3. `rlu-ghl auth status` on each PC → Tier 1 ready.

That's it. One file, one source of truth, every PC in lockstep.
