# HighLevel in late 2026, and how rocketlauncher-ghl covers it

Last checked: 26 November 2026, against the official API changelog and the HighLevel product changelog.
The full endpoint-by-endpoint digest is in [GHL-API-CHANGES-2026H2.md](GHL-API-CHANGES-2026H2.md).

**Short version:** every official endpoint listed in the docs is wrapped (925 of them), the CLI pins the right API
version per call, and where HighLevel's new public API is still closed or beta, the CLI falls back to its own engine so
your commands keep working.

Stay current yourself: `rlu-ghl changelog` prints new HighLevel product changelog entries, no credentials needed.

## Official API changes

| What changed | What it is | In rlu-ghl |
|---|---|---|
| **API v3** (11 June 2026) | New `Version: v3` header. Newer endpoints exist only here, and some request shapes differ from the legacy versions. | Every generated tool is pinned to the right version per call. Override one call with `--api-version v3`. |
| **Public Workflows API** (beta, 19 October 2026) | Create, read, validate, publish and delete workflows through the official API. A location needs access first; otherwise HighLevel answers 403 `WORKFLOW_API_NOT_ENABLED_FOR_LOCATION`. | `rlu-ghl workflow search`, `step-types`, `definition`, `api-validate`, `logs`, and the read-only `rlu-ghl workflow-v3 ...`. The `list_workflows` and `create_workflow` tools try the official API first and fall through to the internal engine when the beta is not enabled for your account. `workflow inject`, `update` and `publish` use the internal engine directly. |
| **Wallet** (4 November 2026) | New `/wallet/*` endpoints replace the deprecated SaaS wallet-balance routes. | `rlu-ghl wallet balance`, `usage-summary`, `billing-summary`, `top-products`. |
| **Location features** (5 November 2026) | `GET/PUT/PATCH /locations/{id}/features` replace the removed `/permissions` routes. | `rlu-ghl location features` and `location features-set` (gated write). |
| **Contacts count** (5 November 2026) | `POST /contacts/search/count` counts contacts without paging. | `rlu-ghl contacts count`. |
| **Opportunities** (November 2026) | `status` no longer accepts `all` on writes, `query` replaces `q`, `lostReasonId` accepted, name length 255. | Handled in the client, so opportunity calls keep working. |
| **Email campaign actions** (13 November 2026) | Pause, resume, cancel, archive, duplicate, preview, test and validate campaigns; sending domains; audience options. | In the tool catalogue: `rlu-ghl tools list -s campaign`, `rlu-ghl call <tool>`, MCP `search_operations`. |
| **Courses API** (24 September 2026) | Products, offers, enrollments, categories, lessons, quizzes and progress. | In the catalogue. Whole courses (modules and lessons) also import with `rlu-ghl kit import --only courses`. |
| **Affiliate Manager** (7 September 2026) | About 35 endpoints for affiliates, payouts and campaigns. | In the catalogue (`rlu-ghl tools list -s affiliate`). |
| **Countdown timers** (6 October 2026) | Create, list and update timers. | In the catalogue (`rlu-ghl tools list -s countdown`). |
| **Knowledge Base path** (18 August 2026) | `/knowledge-base` became `/knowledge-bases`. | Both prefixes are in the catalogue. |

Latest entry we saw on the official API changelog is from 24 November 2026 (opportunity name length 255, handled).

## Official HighLevel MCP versus this one

HighLevel now ships its own MCP server: 4 tools (`list_locations`, `search_operations`, `describe_operation`,
`execute_operation`) over 717 operations in 38 feature areas, signed in with your HighLevel login.

| | Official HighLevel MCP | rlu-ghl |
|---|---|---|
| Sign in | HighLevel login | Your own token, on your own machine |
| Reach | Documented public API operations | 925 official endpoints, plus internal-API and browser capabilities |
| Build workflows, funnels, AI agents, AI Studio sites | No | Yes |
| Tools in your AI client | 4 | 1,223 (full profile), or a small curated profile, see [TOOL-PROFILES.md](TOOL-PROFILES.md) |
| Safety | Permissions you approve | Dry run first, `--yes` to write, extra `--force` for deletes |

They are not mutually exclusive: use the official MCP for a hosted sign-in, and rlu-ghl for everything it cannot do.

## New in the HighLevel app (UI only today)

From the HighLevel product changelog, 24 to 26 November 2026. We have not found an API for these yet, so there is no
CLI command; they are UI features you can use alongside the CLI.

- Managed Agents: Meeting Triggers, Suggested Replies in chat, faster and more accurate web research.
- Conversation AI stops replying when your team answers from outside HighLevel.
- Workflows: populate date-time contact fields with dynamic values; custom date reminders can read opportunity details.
- Funnels and websites: show all your events on one page.

Agents you create with `rlu-ghl super-agent build` appear in the same Agent Studio, so these features apply to them too.

## When HighLevel changes something

The CLI uses three tiers: the official API first, then the internal app API, then a real browser. Each call tells you
which tier served it. When an official route is closed, beta or renamed, the next tier takes over. See
[HOW-IT-WORKS.md](HOW-IT-WORKS.md).
