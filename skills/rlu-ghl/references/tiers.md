# The 3-tier engine

The dispatcher tries the preferred tier, falls through on "unsupported", reports which tier
served each call, honors `--tier`, and never writes without the safe-mode gate.

| Tier | Surface | Host | When it serves |
|---|---|---|---|
| 1 | Public v2 API | `services.leadconnectorhq.com` | Anything with a public endpoint (default). Fast, rate-limited. |
| 2 | Internal API | `backend.leadconnectorhq.com` | What Tier 1 refuses — above all **workflow create/edit**. Needs a session token harvested from the user's own logged-in browser. |
| 3 | Playwright browser | the user's browser | Universal fallback (incl. the in-app AI Workflow Builder); also harvests the Tier-2 token. |

## Key facts
- **Workflows:** the public API can only **list/read** workflows — it cannot create/edit/delete
  them. That is why Tiers 2 and 3 exist. Until those stages are live, `rlu-ghl` reports workflow
  *creation* as unavailable rather than faking it.
- **Auth:** Tier 1 uses a Private Integration Token (`pit-…`) per location. Tiers 2/3 use a
  session captured from the user's own login, stored under `~/.rlu-ghl/sessions/<account>/`.
- **Rate limits:** 100 req / 10s burst, 200k/day. The client backs off on HTTP 429.
- **Compliance:** every user acts only on their own account with their own credentials. The
  internal API is undocumented and fragile — discovered at runtime, health-checked, with
  graceful fall-through.
