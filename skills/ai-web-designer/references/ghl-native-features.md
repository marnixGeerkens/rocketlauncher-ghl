# GHL Superpower Layer — native features to embed in every rebuild

This is what makes a GoHighLevel rebuild an **upsell** instead of just a prettier site. A Vibe site is a
React/Vite codebase we write to with **zero AI credits** (`vibe push` / `edit-code`), so we drop GHL-native,
**CRM-connected** widgets straight in. Lovable / Bolt / v0 / Framer can't match these — they have no CRM,
calendar, inbox, payments, courses, or automation behind the page. Every widget below auto-creates/updates a
**Contact** and can fire a **workflow** on the same account that hosts the site.

> Companion: the full decode + this account's real IDs live in `skills/rlu-ghl/references/ghl-native-embeds.md`.
> Generate ready snippets wired to real IDs with `rlu-ghl rebuild ghl-features <category>`.

## Embed hosts (verified)
| Feature | Pattern |
|---|---|
| Booking calendar | `<iframe src="https://api.leadconnectorhq.com/widget/booking/{calendarId}">` + `link.msgsndr.com/js/form_embed.js` |
| Lead form | `<iframe src="https://link.msgsndr.com/widget/form/{formId}">` + `form_embed.js` |
| Survey / quiz | `<iframe src="https://link.msgsndr.com/widget/survey/{surveyId}">` + `form_embed.js` |
| Chat / Conversation-AI | `<chat-widget location-id="{loc}">` + `widgets.leadconnectorhq.com/loader.js` (host is **plural** "widgets") |
| Voice AI (click-to-talk) | per-account `<script>` from `widgets.leadconnectorhq.com` (Get Code in Sites → Chat Widget → Voice AI) |
| Payments | order-form element / payment link `links.{whitelabel}/payment-link/{id}/` / text-to-pay |

> **White-label:** on a sub-account the agency link domain (e.g. `link.youragency.com`) replaces
> `link.msgsndr.com` / `api.leadconnectorhq.com` with identical `/widget/...` + `/js/form_embed.js` paths.

## How they get into a Vibe site (the mechanism)
- **iframe widgets** (calendar/form/survey): place the `<iframe>` in a React component's JSX (use
  `style={{…}}` objects in JSX), and load `form_embed.js` once in `index.html`.
- **script widgets** (chat / voice AI / pixels): add the `<script>` to `index.html` (`<head>` or end of
  `<body>`) — a `<script>` won't execute inside a React `<div>`.
- Then `vibe rebuild` → `vibe publish`. All of this is 0 AI credits.

## Business-category → recommended feature set
Pick the set that matches the prospect; **every** site gets the baseline. Frame it to the prospect as:
*"your site now books appointments, answers the phone with AI, and adds every lead to a CRM that follows up
automatically — that's the part the other builders can't do."*

| Category | Baseline (all) | Add for this category |
|---|---|---|
| **Baseline (every site)** | Booking calendar · CRM lead form · Web-chat/Conversation-AI bubble · Missed-call-text-back* | — |
| Dentist / medical / clinic | baseline | **Voice AI receptionist** · new-patient intake form · appointment reminders workflow |
| Hair / beauty / spa | baseline | Service-menu calendar · deposit **payments** · rebooking reminders |
| Trades (plumber/HVAC/electric/auto) | baseline | **Voice AI** for after-hours · quote/estimate form · click-to-call everywhere · text-to-pay |
| Restaurant / café / hospitality | baseline | Reservation calendar · menu · **payments** (deposits/gift cards) · waitlist form |
| Legal / accounting / professional | baseline | Consultation calendar · qualifying **quiz** (Conditional Logic v2) · Voice AI intake |
| Retail / e-commerce | baseline | **Store + products + order forms/payments** · affiliate · abandoned-cart workflow |
| Real estate | baseline | Viewing-booking calendar · valuation/lead form · Voice AI · listing alerts workflow |
| Coaching / info-product / B2B | baseline | Calendar · **memberships/courses** · qualifying quiz · payments · Voice AI |
| Gym / fitness | baseline | Class booking calendar · trial form · **payments** (memberships) |

\* Missed-call-text-back, review-velocity, and reminder workflows are **off-site GHL setup** (configured in the
account, not embedded in the page) — include them in the deliverables/off-site plan, not the site code.

## The 11 native features (one-line each, for §5 of the blueprint)
1. **Voice AI widget** — browser click-to-talk AI receptionist; books slots, fires workflows.
2. **Booking calendar** — appointment scheduling; every booking = a Contact + appointment + reminders.
3. **Payments** — order forms, recurring, payment links, text-to-pay (Stripe primary).
4. **Forms & surveys** — submit → Contact + `Form Submitted` workflow trigger.
5. **Chat / Conversation-AI** — web-chat into the GHL inbox; AI answers with full CRM context.
6. **Custom code / tracking** — head/footer pixels, GA, custom JS/CSS.
7. **Memberships / courses / communities** — gated content, Magic-Link login.
8. **Store + Affiliate Manager** — native e-commerce, CRM-native orders.
9. **Countdown timers / popups / sticky bars** — native urgency elements.
10. **Quiz Builder + Conditional Logic v2** — score / route / disqualify leads.
11. **The automation moat** — Form→Contact→Workflow, missed-call-text-back, webchat→SMS handoff.

## Snippet templates (placeholders → fill with real IDs from `rlu-ghl rebuild ghl-features`)
```html
<!-- Booking calendar -->
<iframe src="https://api.leadconnectorhq.com/widget/booking/{{CALENDAR_ID}}"
  style="width:100%;border:none;overflow:hidden" scrolling="no" id="{{CALENDAR_ID}}_cal"></iframe>
<script src="https://link.msgsndr.com/js/form_embed.js"></script>

<!-- CRM lead form -->
<iframe src="https://link.msgsndr.com/widget/form/{{FORM_ID}}"
  style="width:100%;height:560px;border:none" id="inline-{{FORM_ID}}"
  data-layout="{'id':'INLINE'}" data-form-id="{{FORM_ID}}" data-form-name="{{FORM_NAME}}"></iframe>
<script src="https://link.msgsndr.com/js/form_embed.js"></script>

<!-- Chat / Conversation-AI (in index.html) -->
<chat-widget location-id="{{LOCATION_ID}}"></chat-widget>
<script src="https://widgets.leadconnectorhq.com/loader.js"
  data-resources-url="https://widgets.leadconnectorhq.com/chat-widget/loader.js"></script>
```
Voice AI uses a **per-account** `<script>` (its `data-widget-id` is generated in the UI) — capture the real one
from the user's own account; **never fabricate it** (HARD RULE 8).
