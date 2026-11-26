# GHL "Ask AI" — the in-app AI copilot (reference; API surface re-decoded 2026-08-12)

**What it is:** HighLevel's platform-wide natural-language assistant. Top-nav icon + a full
sidebar workspace at `/v2/location/{loc}/ask-ai`. It is an **execution engine, not a chatbot** —
it plans, calls GHL tools, asks for approval on sensitive actions, and returns results as
cards/tables. Sidebar: **New chat · Search · Templates · Scheduled · Customize · Recents**.
Voice mode, file upload, per-user Memory — plus, since mid-2026, **markdown Skills** and
**MCP Connectors** under *Customize*.

## The one thing a Claude must know
**Ask AI DOES have an API** — undocumented, on `services.leadconnectorhq.com/copilot`, auth =
the same harvested User JWT as the rest of Tier 2. Skills, connectors, memory, scheduled tasks
and sessions are all full CRUD. `rlu-ghl askai …` wraps it. Full endpoint reference:
**`docs/ask-ai-platform.md`**.

> Correction: an earlier version of this file said Ask AI was Firestore-only with no REST API.
> That is wrong — it was written before the Skills/Connectors release.

Two ways to work with it, pick deliberately:

1. **Do the work directly** — everything Ask AI can *do* is also in rlu-ghl's own Tier-1/2/3
   surface (~848 tools). For bulk, gated, scriptable work, run the `rlu-ghl` command.
2. **Configure Ask AI itself** — push skills, wire MCP connectors, seed memory, schedule tasks.
   That is what `rlu-ghl askai` is for, and it is how you make *the user's* Ask AI smarter.

The big lever: `rlu-ghl` can be registered as a **custom MCP connector** (Customize →
Connectors → Manage Connectors → Add custom MCP → the `/mcp` Streamable-HTTP endpoint of
`src/http-server.ts`). Ask AI then calls the whole rlu-ghl engine itself.

## Capability domains → rlu-ghl equivalent
Ask AI's Templates catalog (its own capability map) maps 1:1 onto rlu-ghl:

| Ask AI domain (template slug) | Does | rlu-ghl equivalent |
|---|---|---|
| contacts / CRM | create/read/update/query contacts, tags, notes, tasks | `rlu-ghl call search_contacts / create_contact / …` |
| opportunities | named pipeline + stages + first deal, bulk update | `rlu-ghl call get_pipelines / search_opportunities`; pipelines via internal API (see below) |
| calendars | connect Google Cal, create booking calendar, book a slot | calendar tools (`tools list -s calendar`) |
| invoices / payments | create+send invoice, Stripe connect, payment config | `tools list -c payments` / invoices |
| social-planner | link FB/IG pages, schedule posts | social tools; `dashboard build-social` for KPIs |
| blogs | pick blog site, AI-write a post with images | blog tools (`tools list -s blog`) |
| courses | auto-generate course structure + first lesson | membership/course tools |
| knowledge-base | create KB + crawl website to train | KB tools |
| conversation-ai / voice-ai | auto-build a Conversation/Voice AI agent | `agent …`, `voice-ai …` (see `ai-agents.md`) |
| reputation | Review AI agent + Google review automation | reputation/review tools |
| phone-system / a2p-compliance / phone-regulatory | buy number, brand+campaign registration, compliance bundle | phone tools |
| brand-boards | scan site → generate brand voice | brand-boards tools |
| conversation-ai / super agents | custom prompt-built agents | `super-agent …` (see `super-agents.md`) |
| memory | per-user role/tone/preferences (last 20/req, import 100 from ChatGPT/Claude) | `rlu-ghl askai memory list/import/rm` |
| skills (.md) | markdown capability docs the agent loads on demand | `rlu-ghl askai skill list/pull/push/rm/enable/disable` |
| connectors (MCP) | Apify/GitHub/Notion/… + your own custom MCP | `rlu-ghl askai connector list/directory/tools/enable/disable/allow` |

Ask AI also does content generation (emails/SMS/posts/images via Brand Voice), workflow
analytics Q&A (the read-only *Analytics & Discovery Sub-Agent*), and platform knowledge-base Q&A.
These are UX conveniences; the underlying data/actions are all reachable via rlu-ghl.

## Scheduling — TWO different systems (don't confuse them)

### 1. Ask AI "Scheduled Tasks" — recurring PROMPTS ✅ programmable
Sidebar → **Scheduled** → New task. Runs a natural-language prompt on a schedule.
- Fields: **Task name · Description · Prompt · Frequency · Time**.
- **Frequency options (verified in UI):** `Manual` · `Every hour` · `Daily` · `Weekdays` · `Weekly`.
- Approval-gated (each run waits for human sign-off); attached files persist across runs.
- API: `/copilot/ask-ai/scheduled-tasks` — full CRUD plus `/run`, `/runs`, `/status`.
  `rlu-ghl askai task list|get|create|run|runs|status|rm`. It schedules *Ask AI prompts*, not
  CRM automation — but the prompt can call any connector, including rlu-ghl's own MCP.

### 2. Super Agent "Schedule" trigger — the PROGRAMMABLE one ✅
This is how you schedule real automation from rlu-ghl. A Super Agent (see `super-agents.md`) can
carry a **`schedule`** trigger in `config.triggers[]`, modes (verified in UI):
- **Once** — a specific date + time.
- **Set interval** — every N minutes/hours/days/weeks/months (weekday restriction; end: never / on-date / after-N-runs).
- **Cron expression** — raw cron string.

Configure it programmatically: `GET` the agent → add a `schedule` trigger to `config.triggers[]`
→ `PUT` the agent → `publish`. See **`super-agents.md` → "Trigger types"** for the full trigger
catalog and config-field shapes. **Use this, not Ask AI Scheduled Tasks, whenever the user wants
GHL to run something on a schedule programmatically.**

## Access / cost (context, not actionable)
Free at agency level; sub-account access needs the **AI Employee** plan (~$97/mo/sub-account) or
pay-per-use. Metered per session (reasoning steps + actions + media). Model backing not officially
disclosed; Super Agents run **Claude Sonnet 4.6** (`anthropic/claude-sonnet-4-6`).

## Sources
API surface decoded 2026-08-12 from a logged-in session + the `copilot` micro-frontend bundle —
see `docs/ask-ai-platform.md` for endpoints, schemas and the repeatable discovery method.
Earlier: live UI recon of `app.rocketlauncher.ai/.../ask-ai` (2026-07-22) + HighLevel help portal &
ideas.gohighlevel.com changelog (Ask AI + MCP Integration Jul-2025; Scheduled Tasks live May-2026;
Ask AI + Agent Studio integration; Memory V1; Voice Mode).
