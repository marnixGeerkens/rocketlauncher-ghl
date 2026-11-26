# Super Workflows — the Rocket Launcher MASTER snapshot library

30 advanced, genuinely-useful GoHighLevel workflows, ready to drop into any account as a snapshot.
Each is a real combination of **triggers + filters + multi-channel actions + waits + webhooks +
internal alerts**, written to be reusable: messages use GHL merge fields (`{{contact.*}}`) and account
**custom values** (`{{custom_values.*}}`) instead of hardcoded business specifics. Source of truth:
`src/tier2/super.ts` (machine-validated against the catalog in `tests/tier2.super.test.ts` — no
fabricated keys). Built on the verified Tier-2 injector + `if_else`/`custom_webhook`/`wait` shapes.

## Use it
```bash
rlu-ghl workflow super list                 # all 30, grouped by collection
rlu-ghl workflow super show <name>          # steps, triggers, setup, doc note (--json = inject-ready)
rlu-ghl workflow super deploy <name> --dry-run        # preview one
rlu-ghl workflow super deploy <name> --yes            # build one + pin its documentation note
rlu-ghl workflow super deploy-all --dry-run           # preview all 30
rlu-ghl workflow super deploy-all --yes               # create the "Super Workflows" folder + build all 30
rlu-ghl workflow super deploy-all --folder <id> --yes # deploy into an existing folder instead
```
`deploy-all` creates the folder once, injects each workflow (throttled to respect rate limits),
**verifies every one persisted to Firebase**, and pins a branded documentation sticky note to each
canvas. Each user runs it against THEIR OWN account with THEIR OWN token (`rlu-ghl auth refresh`
first if Tier 2 shows expired).

## The 8 collections (30 workflows)
- **Speed-to-Lead** — speed-to-lead-pro · missed-call-text-back · fb-lead-instant-response · lead-source-router
- **Appointments** — appointment-confirm-remind · no-show-recovery · post-appointment-review · reschedule-rescue
- **Sales Pipeline** — new-opportunity-fast-assign · stale-opportunity-rescue · won-deal-onboarding-kickoff · lost-deal-nurture · hot-lead-scoring-router
- **Nurture & Reactivation** — nurture-long-30day · cold-lead-reactivation · database-reactivation-drip · birthday-delight · email-engagement-rescore
- **Reputation & Referral** — five-star-review-funnel · referral-engine
- **E-commerce & Payments** — abandoned-checkout-recovery · payment-received-upsell · failed-payment-dunning · new-order-fulfillment
- **Onboarding & Membership** — course-signup-onboarding · client-onboarding-sequence
- **Ops / AI / Integrations** — webhook-enrich-and-route · hot-lead-slack-alert · survey-nps-router · ai-appointment-booking-bot

## Affiliate setup (set once, all 30 work)
Set these **custom values** in the sub-account (Settings → Custom Values), then activate the workflows
you want and pick each trigger's specifics (calendar, pipeline, form) in the UI:

| Custom value | Used by |
|---|---|
| `business_name` | most messages |
| `review_link` | review funnel, post-appointment, survey router |
| `booking_link` | appointment confirm/reminders, no-show, reschedule |
| `offer_link` | nurture, reactivation, birthday, abandoned cart, upsell |
| `business_phone` | misc |
| `referral_link` | referral engine |
| `intake_form_link` | client onboarding |
| `portal_link` | course onboarding |
| `update_payment_link` | failed-payment dunning |
| `accounting_webhook` / `fulfillment_webhook` / `ops_webhook` / `pm_webhook` / `enrich_endpoint` | the webhook-powered flows (point at your endpoints) |

Some workflows also expect the affiliate to set a **trigger filter** (e.g. appointment status =
no-show / cancelled / showed; invoice = failed; call = missed) and to add **reps** to the
assign/call/notification steps — surfaced per workflow in `workflow super show <name>` under "Setup".

## Notes
- Single-condition `if_else` **gates** only (filter to continue) — multi-branch trees are a known
  Tier-2 limitation, build those with `workflow build-ai`. See `building-advanced-workflows.md`.
- All workflows deploy as **draft** — review + publish each in GHL before going live.
- To bundle for affiliates: deploy into a sub-account, then create a GHL **Snapshot** of that account.
