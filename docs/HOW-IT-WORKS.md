# How it works

`rlu-ghl` does what you can do by clicking in GoHighLevel, from a terminal, from Claude Code or from any MCP client.
All three front doors call the **same code**, so a command, an MCP tool and a Claude skill always behave the same.

```mermaid
flowchart LR
  you["You<br/>(terminal)"] --> cli["rlu-ghl CLI"]
  ai["Claude Code / Cursor / Codex"] --> mcp["MCP server"]
  ai --> skill["Claude skill"] --> cli
  cli --> d{{"Dispatcher<br/>+ safety gate"}}
  mcp --> d
  d -->|"1. official API"| t1["Tier 1<br/>Public API<br/>(your token)"]
  d -->|"2. internal API"| t2["Tier 2<br/>Internal app API<br/>(your session)"]
  d -->|"3. browser"| t3["Tier 3<br/>Playwright<br/>(your browser)"]
  t1 --> ghl[("Your GoHighLevel<br/>account")]
  t2 --> ghl
  t3 --> ghl
```

## The three tiers

| Tier | What it talks to | You provide | Good for | Catch |
|---|---|---|---|---|
| **1. Public API** | GoHighLevel's official API (v2, some v3) | A Private Integration Token in `~/.rlu-ghl/.env` | Contacts, conversations, calendars, opportunities, pipelines, funnels list, custom fields/values, users, 1,200+ tools | Cannot create workflows, funnels pages or AI agents. Rate limited (about 100 requests / 10 s). |
| **2. Internal API** | The backend GoHighLevel's own web app uses | A login: `rlu-ghl auth login` saves your session on your computer | Workflows (create and edit), funnel builder, Super Agents, Voice AI, AI Studio, courses, rentals, the Master Kit | Undocumented. It can change without notice, so it is health-checked and falls back. |
| **3. Browser** | A real Chromium driven by Playwright | The same login | Anything with no API at all; also used to harvest the Tier-2 session | Slowest, can break when the UI changes. |

For every call the dispatcher tries the right tier first, falls through to the next one when a tier says "not
supported", and **tells you which tier served the call** (for example `served by Tier 1 (public-v2-api)`).
Force a tier with `--tier 1|2|3`.

Everything runs on your computer with your own credentials. The only network traffic is to GoHighLevel (and, for
the Lead Miner and site rebuilder, the services those commands name).

## Safety model

Writing to a CRM can hurt. So:

1. **Reads are free, writes are blocked by default.** A `call` that creates, updates or deletes is refused until you
   add `--dry-run` (show what would happen, change nothing) or `--yes` (do it).
2. **Deletes need two keys.** `--yes` and `--force`.
3. **Bulk and kit operations preview first.** `rlu-ghl kit import` is a dry run unless you pass `--yes --confirm`.
   Leads that spend money or write to the CRM also need `--yes`.
4. **Sandbox location (optional).** Set `RLU_TEST_LOCATION=<a test sub-account id>` in `~/.rlu-ghl/.env`. Writes to any
   other location then need `--confirm`. Good for agencies with many clients.
5. **No default account.** `GHL_LOCATION_ID` is required. If it is missing the CLI stops instead of guessing.
6. **The MCP server asks twice for destructive tools.** AI agents get a one-time confirm token (valid 5 minutes) for
   deletes, so a model cannot delete something by accident in one step.
7. **Audit log.** Every write is appended to `~/.rlu-ghl/audit.jsonl` with secrets removed.
8. **Secrets are redacted.** Tokens (`pit-...`), JWTs and `Bearer` values never appear in output or logs.
   Session files live in `~/.rlu-ghl/sessions/` and are git-ignored.
9. **Respectful of rate limits.** Throttling plus exponential backoff on HTTP 429.

## Where things live

| Path | What |
|---|---|
| `~/.rlu-ghl/.env` | Your token(s) and Location ID. Never commit. |
| `~/.rlu-ghl/sessions/<account>/` | Saved browser login for Tier 2/3 (a secret). |
| `~/.rlu-ghl/audit.jsonl` | Log of everything that was written. |
| `~/rocketlauncher-mcp/` | The program itself (where the installer put it). |

## Compliance and stability

Tier 1 uses GoHighLevel's documented public API. **Tiers 2 and 3 use undocumented internal endpoints and drive the web
app with your own logged-in session.** They can break without notice when GoHighLevel changes its app, may not be
covered by GoHighLevel's terms, and act only on the account you log in with. Use them at your own risk, on your own
account, and prefer Tier 1 whenever a public endpoint exists. This project is not affiliated with or endorsed by
GoHighLevel.

## Going deeper

- Tier-2 funnel builder reverse engineering: [tier2-funnel-builder.md](tier2-funnel-builder.md)
- AI Studio internals: [ai-studio.md](ai-studio.md), [ai-studio-api.md](ai-studio-api.md)
- Ask AI platform: [ask-ai-platform.md](ask-ai-platform.md)
- MCP tool profiles (how many tools your AI sees): [TOOL-PROFILES.md](TOOL-PROFILES.md)
- Development: [../CONTRIBUTING.md](../CONTRIBUTING.md), [DEVELOPMENT.md](DEVELOPMENT.md)
