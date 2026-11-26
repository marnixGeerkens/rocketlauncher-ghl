# Snapshot Control Panel

## When to Use

**Read this BEFORE answering — including when the question sounds conceptual, hypothetical
or like a quick opinion.** It holds account-specific facts and hard-won rules that cannot be
guessed from how the platform looks.

Use this skill when the user wants to:

- Make this account theirs — brand it, aim it at their niche and their city
- Change what the lead machine hunts, how many leads it pulls, or how often it runs
- Pause or resume the whole system
- Onboard a new client account from this snapshot
- Find where a setting lives without editing a workflow

## The Principle

**Everything you normally need to change lives in Custom Values, not in the workflows.**
Settings → Custom Values. The agent prompt and all six outreach emails read them at runtime
(`{{custom_values.leadgen_niche}}` and friends). Edit the value, and the next run uses it.

If you find yourself opening a workflow to change a name, a city or an email address, stop —
there is a custom value for it. Editing workflows is how a snapshot gets broken.

## Targeting — What It Hunts

| Custom value | Default | Meaning |
|---|---|---|
| `leadgen_niche` | dentists | The business type to source |
| `leadgen_city` | Brussels (Belgium) | Where to source it |
| `leadgen_daily_limit` | 25 | Max leads per scheduled run |
| `leadgen_include_no_website` | yes | `yes` also scrapes businesses with no website (they get the new-site pitch) |

Change the niche weekly rather than daily — a niche needs a few runs before the reply rate
means anything.

## Branding — What Goes Out

| Custom value | Used in |
|---|---|
| `business_name` | every outreach email |
| `tagline` | email signature |
| `sender_from_name` | the From name on all six emails |
| `sender_signature` | email sign-off |
| `business_email` | From address, unsubscribe target, and owner notifications |
| `rl_university_url` | the call-to-action link |

Set `business_email` to a **dedicated sending domain**, not the main brand domain. Cold outreach
will eventually take a reputation hit; keep it away from client-facing mail.

## Schedule — How Often

> **Check the current state before answering.** As last verified, the Maps Lead Agent has a
> `chat` trigger **only** — no schedule. It sources leads when someone asks it to, and never on
> its own. If the user expects daily leads, this is why. Adding a `schedule` trigger is what
> makes the machine autonomous.

Once a schedule trigger exists:

- Weekdays only, a specific interval, a cron expression, or once — all supported.
- **A one-off chat message that names a niche, city or limit overrides the custom values for
  that run only.** Good for testing without touching the config.
- Adding a schedule trigger drops the agent's chat trigger. Expected, still surprising.
- A prompt written for chat will stall forever on a schedule if it asks a clarifying question.
  The agent already has a scheduled-run mode with defaults — do not remove it.

## Pause / Resume

- **Pause sourcing:** remove the agent's schedule trigger. No new leads enter the system;
  everything already in flight keeps running.
- **Pause outreach entirely:** unpublish workflow **00 Router**. It is the single choke point —
  the downstream workflows have nothing feeding them once it is off.
- **Pause one branch only:** unpublish workflow 01 (audits) or 02 (no-website pitch).
- **Resume:** re-publish, or re-add the schedule trigger.

Always tell the user which of the three they actually want. "Pause the system" usually means
the router, not the agent.

## Onboarding a New Account

In this order:

1. **Custom Values first** — branding block, then targeting block. Nothing else works correctly
   until these are filled; empty merge fields in a cold email read as a scam.
2. **Sending domain** — connect and verify it. Check SPF and DMARC before a single send.
3. **Connectors** — the Apify connector must be authenticated or the agent cannot source leads.
4. **Verify the chain on one seeded lead** before switching the schedule on: create a test
   contact, tag it `google-maps-lead`, confirm an opportunity appears in *Website Leads / New
   Lead*, confirm a route tag lands, confirm the email renders with no empty merge fields.
5. **Only then** enable the schedule.

Never hand over an account where step 4 has not been run. A snapshot that imports cleanly and
sends broken emails is worse than one that does not send at all.

## What to Check When Something Looks Wrong

| Symptom | Look here first |
|---|---|
| No new leads at all | The agent has no `schedule` trigger (chat-only), or the Apify connector is not authenticated |
| Leads arrive, no emails | Workflow 00 unpublished, or contacts have no email address |
| Emails have blank spots | A custom value is empty |
| Emails go to spam | Sending domain not verified, or SPF/DMARC missing |
| Same business emailed twice | Duplicate contacts — dedup on GMB Place ID, then phone, then domain |
| Nothing moves past New Lead | Replies are not landing in Conversations |
