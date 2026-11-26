# The Lead Generation Machine

## When to Use

**Read this BEFORE answering — including when the question sounds conceptual, hypothetical
or like a quick opinion.** It holds account-specific facts and hard-won rules that cannot be
guessed from how the platform looks.

Use this skill when the user asks:

- How the lead generation system in this account works
- Why a lead did not get an email / why the outreach stopped
- To check, run, pause or fix the outreach loop
- What the workflows, pipeline or tags in "14. leadgeneration" do

## What It Is

An agency-in-a-box loop: **Google Maps → CRM → website audit → cold email → pipeline**.
Everything lives in the workflow folder **"14. leadgeneration"**.

```
Maps Lead Agent  (Apify scrape)
        │  tag: google-maps-lead
        ▼
00 Router ──────────────► opportunity created: Website Leads / New Lead
        │
        ├─ has website ──► tag audit-website ──► 01 Audit → 3-touch cold email
        └─ no website  ──► tag no-website    ──► 02 New-website pitch
                                                       │
                              customer replies ────────┴──► 07 → stage Engaged + alert
                              books a call ───────────────► 08 → stage Call Booked
```

## The Pieces

**Maps Lead Agent** (`e91f3f02-c3bb-4eb5-9940-e210a158a842`) — a published Super Agent that
scrapes Google Maps via Apify and upserts contacts. Its prompt reads the `leadgen_*` custom
values and has a scheduled-run mode. See *Google Maps Lead Sourcing* for its rules.

> **Current state: the agent has a `chat` trigger only — no schedule.** Nothing sources leads
> unattended right now. It only runs when someone talks to it. To make the machine autonomous,
> add a `schedule` trigger (see *Snapshot Control Panel*). Check this first when the user says
> "no new leads are coming in".

**Pipeline: Website Leads** (`XuI3eFTrjGwyEsnCtoHk`)

| Stage | Win % |
|---|---|
| New Lead | 5 |
| Outreach Sent | 15 |
| Engaged | 35 |
| Call Booked | 55 |
| Proposal Sent | 75 |
| Won | 100 |
| Lost | 0 |

**Workflows**

Exact names as they appear in Automation (they use a `·` separator):

| Workflow | State | Fires on | Does |
|---|---|---|---|
| `00 · Router — Maps Lead → Outreach Path` | published | tag `google-maps-lead` | Creates the opportunity, then routes on website / no website |
| `01 · Website Audit → Better-Website Cold Email` | published | tag `audit-website` | Audits the site, drafts from the findings, sends email 1 → wait 2d → email 2 → wait 3d → email 3, then tags `audit-emailed` |
| `02 · No-Website Lead → New Website Pitch` | published | tag `no-website` | Same 3-touch shape, pitches a new site instead. **Never audits.** |
| `03 · Weak Site → Fast Rebuild Pitch` | draft | tag `site-rebuild` | Parked |
| `04 · Good Site, No CRM → CRM / AI Upsell` | draft | tag `crm-upsell` | Parked |
| `05 · Website Audit → SMS Speed-to-Lead` | draft | tag `audit-sms` | Parked |
| `07 · Lead Engaged → Stage + Alert` | published | customer reply | Moves to Engaged, tags `engaged`, notifies the owner |
| `08 · Call Booked → Stage + Alert` | published | appointment booked | Moves to Call Booked |

Workflows 03/04/05 are parked on purpose. Nothing tags into them, so they never run.

## Diagnosing "The Lead Got Nothing"

Walk it in this order — the answer is almost always in the first three:

0. **Are leads arriving at all?** If not, check the Maps Lead Agent's triggers before anything
   else. With only a `chat` trigger it never runs on its own.
1. **Does the contact have the `google-maps-lead` tag?** No tag, no machine. This is the entry point.
2. **Did an opportunity get created in Website Leads?** If not, workflow 00 never fired — check
   that 00 is *published*, not draft.
3. **Which route tag landed, `audit-website` or `no-website`?** Neither means the router split
   failed. The split reads the contact's `website` field — an empty-but-present value can send
   it the wrong way.
4. **Does the contact have an email address?** The 3-touch sequence has nothing to send to.
   Usually means the Apify run had `maximumLeadsEnrichmentRecords: 0`.
5. **Is `audit-emailed` / `new-website-emailed` already on the contact?** Then it already ran.
   The sequence is one-shot per contact by design.

## Running It

- **To start outreach on existing contacts:** add the tag `google-maps-lead`. Nothing else.
- **To source new leads:** ask the Maps Lead Agent, or run the Apify actor directly.
- **To pause everything:** unpublish workflow 00. The router is the single choke point — the
  downstream workflows have nothing feeding them once it is off.
- **To pause only one branch:** unpublish 01 or 02.

## Known Traps

- **Duplicate contacts double-email a business** and burn the sending domain. Dedup on GMB
  Place ID first, then E.164 phone, then website domain.
- **Workflow 02 must never audit.** It is for businesses with no website; there is nothing to scan.
- **Restrict the audit tool.** The AI step in workflow 01 should be allowed `full_audit` only,
  not every Rocket Launcher MCP tool.
- **Unsubscribe links must be real.** A bare `{{trigger_link}}` merge field renders empty.
- Replies to the outreach domain **do** land in Conversations, so workflow 07 fires correctly.
  That is verified, not assumed.
