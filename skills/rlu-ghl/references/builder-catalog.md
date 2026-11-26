# Workflow builder — complete action / trigger / filter catalog

> **Authoritative source = the builder's own front-end bundle.** `scripts/extract-builder-catalog.mjs`
> downloads the workflow builder micro-frontend's public JS (`client-app-automation-workflows`) and
> deterministically extracts the WHOLE catalog — resolving string consts and TS-enums. It needs **no
> login or token** (it's the same JS every browser loads) and is **reproducible** (re-run any time;
> it discovers the content-hashed bundle name itself and fails loudly if the structure shifts).
>
> This replaces the old "we only have 64 actions" picture. Current extract:
> **72 actions · 56 triggers · 33 filter/condition operators** (+ the sticky-note API).
>
> Generated data (committed, machine-usable by the injector + CLI):
> - `src/tier2/data/action-catalog.json` — every action: `type`, `category`, `cat`
>   (actions/transitions/multi-path/conditions), `icon`, `beta`, and `attributes` (field schema)
>   for the 58 with a known one.
> - `src/tier2/data/trigger-catalog.json` — every trigger `type` + title/description keys.
> - `src/tier2/data/condition-operators.json` — the If/Else + filter operators (UI labels +
>   backend values + value types) and the sticky-note endpoints.
> - Human-browsable copies under `references/catalog/{actions,triggers,operators}.json`.
>
> **Semantics (what each does / how to fill fields / webhooks)** are grounded in official HighLevel
> docs under `references/docs-research/`: `triggers-semantics.md`, `actions-crm-comms.md`,
> `actions-logic-ai-filters.md` (incl. the full filter operator table), `workflow-annotations.md`.
>
> **Browse from the CLI:** `rlu-ghl workflow catalog | actions [filter] | triggers [filter] |
> describe <type> | filters`. **Key vocabulary note:** the injectable `type` is the catalog key —
> e.g. Send Email = **`email`** (not `send_email`), Send SMS = `sms`. Always `describe <type>` or
> grep the catalog rather than guessing a key.
>
> **Premium / per-account actions** (Voice AI, Communities, Agent Studio, AI Actions, WhatsApp, plus
> every installed marketplace app — Notion, Klaviyo, …) are loaded by the app at **runtime**, not in
> the static bundle. Enumerate them live with `rlu-ghl apps actions` (each action's `key` = the
> injectable `type`). The DOM-scraped UI surface below is the cross-reference for those.

---

## UI surface (Tier-3 DOM scrape — cross-reference, incl. premium/app categories)

> Scraped from the workflow builder's own pickers in this account. Broader display grouping than the
> static bundle; use it to discover premium/app categories whose exact keys come from `apps actions`.

## ACTIONS (by category, as shown in the picker)
- **Apps** — marketplace/integration actions (per-account: e.g. Notion, Typeform, Monos AI). *Expand in UI to enumerate.*
- **Contact** — Create / Find / Update field / Add+Remove tag / Assign+Remove user / DND / Add note /
  Copy / Edit conversation / Add task / Delete contact / Modify engagement score / Add+Remove followers /
  Merge contact / Email verification
- **Custom objects** — Create / Update / Clear fields of Associated Record for Contact
- **Communication** — Send email / SMS / Slack / Call / Voicemail / Messenger / Instagram DM /
  Manual SMS / Manual call / GMB messaging / Internal notification / Review request / Conversation AI /
  FB+IG interactive messenger / Reply in comments / WhatsApp (service-window check, send flows, media,
  interactive) / Send live chat message / Appointment-booking conversation AI bot (BETA) / Update
  conversation AI bot / Book appointment / Log external call / TikTok interactive messenger
- **Send data** — Webhook / Custom webhook / Google Sheets
- **Internal** — If/else / Wait / Goal event / Split / Update custom value / Go to / Date-time formatter /
  Number formatter / Math operation / Set event start date / Add+Remove from workflow / Array formatter /
  Drip / Text formatter / Custom code / Workflow AI / **AI Agent (BETA)**
- **External AI models** — GPT powered by OpenAI
- **Eliza** — Eliza AI appointment booking / Send to Eliza agent platform
- **Appointments** — Update status / Create appointment-booking note / Generate one-time booking link
- **Opportunity** — Create/update / Remove / Add+Remove owner / Add+Remove follower(s) / Find / Create / Update
- **Payments** — Stripe one-time charge / Send invoice / estimate / documents & contracts / recurring invoice
- **Marketing** — Google Analytics / Google Ads / Facebook custom audience (add/remove) / Meta conversion API /
  Generate marketing audit report
- **Affiliate** — Add to manager / Update / Add+Remove campaign / Add leads / Add manual sales
- **Membership** — Course grant / revoke offer
- **IVR** — Gather input / Say or play / Connect to call / End call / Record voicemail
- **Certificates** — Issue certificate
- **Agent Studio** — **Invoke agent in agent studio** (call an AI agent from a workflow!)
- **AI Actions** — AI translate / summarize / intent detection / decision maker / extract data (BETA)
- **Associations** — Add+Remove associated records to/from workflow
- **Communities** — Smart push notification / Grant+Revoke group access / Grant+Revoke private channel /
  Grant leaderboard points
- **Company** — Create+associate / Update associated / Clear associated fields
- **Conversation AI** — AI capture info / Book appointment / End conversation / AI splitter / AI message /
  Custom message / Transfer bot / Continue conversation
- **Services booking**
- **Voice AI** — Voice AI outbound call (BETA)

## TRIGGERS (by category, as shown in the picker)
- **Apps** — marketplace/integration triggers (per-account; e.g. Typeform submitted).
- **Contact** — Birthday reminder / Contact changed / created / DND / tag / Custom date reminder /
  Note added+changed / Task added+reminder+completed / Contact engagement score
- **Events** — Inbound webhook / Scheduler / Call details / Email events / Customer replied / Inbound email /
  Conversation AI trigger / Custom trigger / Form submitted / Survey submitted / Trigger link clicked /
  Facebook lead form / TikTok form / Video tracking / Number validation / Messaging error (SMS) /
  LinkedIn lead form / Funnel/website pageview / Quiz submitted / New review / Prospect generated /
  Click-to-WhatsApp ads / External tracking event
- **Appointments** — Appointment status / Customer booked / Service booking / Rental booking
- **Opportunities** — Status changed / Created / Changed / Pipeline stage changed / Stale opportunities

## Installed marketplace apps (this account, 23) — live from the marketplace API
ClickUp · **Notion** · Google Contacts · Airtable · BaseCamp · **Typeform** · Asana · Google Forms ·
Google Slides · Monday.com · OpenRouter · **Manus** · Fathom · Apify · **Mistral AI** · Linear ·
Cal.com · HubSpot · Klaviyo · Browse AI · Housecall Pro · Calendly · Jira
(plus core action groups exposing app-style actions: Vapi.ai (voice, 8) · Agent Studio · Google Tasks ·
Todoist · AI Actions · Voice AI · Communities · Email ISV.)  ("Monos AI" ≈ **Manus**.)

### App actions API (the key to wiring apps)
- `GET /workflows-marketplace/integration-apps?locationId={loc}` → installed apps.
- `GET /workflows-marketplace/location/{loc}/assets?workflowTypes=default,contacts` → **every app
  action**, grouped by app. Each action has a **`key`** (= the workflow action `type`, e.g.
  `notion_create_database_item`) and **`inputs[]`** (the attribute schema: `field, title, fieldType,
  required`). E.g. Notion exposes 12 actions, Klaviyo 17, BaseCamp 19, Monday.com 14, Housecall Pro 14.

### CLI
```
rlu-ghl apps list                 # installed integration apps
rlu-ghl apps actions [appName]    # app actions: key (= action type) + input schema. Filter by app.
```

### Wiring an app action into a workflow
Use the action's **`key`** as the step `type` and fill `attributes` per its `inputs`. Example:
`rlu-ghl workflow inject '{"name":"Notion log","steps":[{"type":"notion_create_database_item",
"attributes":{"database_id":"<id>"}}]}' --yes`. App actions are beta and may need an
`executionConfig`/marketplace-mapping the core injector doesn't set yet — verify by opening the
result; if the step shows unconfigured, capture one configured instance to learn the extra fields.
