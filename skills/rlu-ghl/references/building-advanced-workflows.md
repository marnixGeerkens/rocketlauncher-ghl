# Building advanced workflows — the complete playbook

This is the "build ANY workflow, however complex" guide. It ties the **complete catalog**
(72 actions · 56 triggers · 33 filter operators), the **filter/condition system**, the
**sticky-note documentation** layer, and the **grounded semantics** into one mental model. Pair it
with `builder-catalog.md` (the index) and `docs-research/*` (what each piece means).

## 0. Build from a description (the loop) ⭐
When a user says "build me a workflow that …", follow this exact loop — it turns a sentence into a
verified, live workflow:
1. **Understand** the intent: what fires it (trigger), what happens (actions), any conditions/filters,
   any external data (webhooks/Apify).
2. **Check templates first:** `rlu-ghl workflow templates`. If one fits, fill + build it in one step:
   ```bash
   rlu-ghl workflow template speed-to-lead --set tag=hot-lead --set sms="Welcome!" --inject --dry-run
   # then, after the user confirms:  … --inject --yes
   ```
   Templates: speed-to-lead, nurture-5touch, review-request, webhook-enrich, vip-gate, reactivation.
3. **Otherwise compose** from the catalog: `workflow actions [filter]` / `triggers` / `describe <type>`
   / `filters`. Use the **exact catalog key** (Send Email = `email`). Author the inject JSON; for
   conditions/webhooks use the verified shapes in §4–5.
4. **Validate:** `rlu-ghl workflow validate '<json>'` — fix every error (warnings are usually fine).
5. **Preview:** `rlu-ghl workflow inject '<json>' --dry-run` and show the user.
6. **Build on confirm:** `… --yes` → the result reports `✓ verified: steps persisted to Firebase`.
7. **Document it:** add a sticky note so the user (or their client) understands it —
   `workflow note add <id> "<b>What this does…</b>" --yes` (HTML; embed an image with `<img>`).
8. **Multi-branch?** Use `workflow build-ai "<describe the branches>"` (GHL's AI emits the correct
   branch markers), then refine step attributes with `workflow update`.

This loop is the product: *describe → validate → preview → build → verify → document.* Never inject
unvalidated; never `--yes` without showing the dry-run first.

## 1. Anatomy of a workflow
A workflow = **one or more triggers** + an **ordered linked list of steps** (each step links to the
`next`), optionally branching via condition/multi-path steps, optionally documented with **sticky
notes**.

```
triggers[]  ──▶  step(order 0) ──next──▶ step(order 1) ──next──▶ … ──▶ null
                   │ if_else / split / goto can branch to other steps
```

The injector (`rlu-ghl workflow inject`) builds this for you: you give `{name, triggers?, steps:[…]}`,
it assigns ids/order/`next`, merges each step's known field-schema defaults, persists via the
Tier-2 auto-save path, and verifies the steps landed in Firebase. See `internal-api.md`.

## 2. Find the right pieces (never guess keys)
```bash
rlu-ghl workflow catalog              # the whole surface at a glance
rlu-ghl workflow actions "tag"        # search actions by name/category/type
rlu-ghl workflow triggers "form"      # search triggers
rlu-ghl workflow describe email       # a piece's kind, category + field schema (defaults)
rlu-ghl workflow filters              # the condition/filter operators
rlu-ghl workflow validate '<json>'    # pre-flight a workflow def before injecting
rlu-ghl apps actions                  # per-account 3rd-party app actions (Notion, Klaviyo…)
```
`describe <type>` now also covers **GHL built-in premium actions** (Voice AI, Communities, AI
Actions, Conversation AI, Company, Associations — schemas in `app-action-catalog.json`). For the few
native actions without a machine schema, see field notes in `docs-research/native-action-fields.md`
(doc-sourced; keys flagged where unverified). **Always `workflow validate` before `inject`.**
**The injectable `type` is the catalog key.** Common gotchas: Send Email = `email`, Send SMS = `sms`,
If/Else = `if_else`, Wait = `wait`, Find Contact = `find_contact`, Webhook = `webhook` /
`custom_webhook`. App actions use their marketplace `key` (e.g. `notion_create_database_item`).

## 3. Steps with config
`describe <type>` prints the field schema (defaults) for the 58 actions that ship one. Override any
field in the step's `attributes`; merge-fields (`{{contact.first_name}}`, `{{custom_values.*}}`) are
supported by most text fields. For an action **without** a bundled schema (or an app action),
configure one instance in the UI once and read it back, or consult `docs-research/` for the fields.

```bash
rlu-ghl workflow inject '{
  "name":"Speed-to-lead",
  "triggers":[{"type":"form_submission"}],
  "steps":[
    {"type":"if_else","name":"Has phone?"},
    {"type":"sms","attributes":{"message":"Hi {{contact.first_name}}, got your request!"}},
    {"type":"wait","attributes":{"value":5,"unit":"minutes"}},
    {"type":"add_contact_tag","attributes":{"tags":["hot-lead"]}},
    {"type":"internal_notification","name":"Alert sales"}
  ]
}' --dry-run
```
Unknown types are **warned, not blocked** (they might be valid app actions) — verify with `describe`
/ `apps actions`.

## 4. Filters & branching (the "filter everything" surface)
Conditions (in `if_else`, multi-path, and trigger filters) test a field with an **operator** and a
value. The operator vocabulary (from `workflow filters` / `condition-operators.json`):

- **Existence:** `has_value`, `has_no_value`, `exists`, `does_not_exist`
- **Equality / compare:** `==`, `!=`, `exact`, `<`, `<=`, `>`, `>=`, `between`
- **Text:** `contains`, `contains-any`, `contains-none`, `string-contains-any-of`,
  `string-matches-any-of`, …
- **Set / array:** `is-any-of`, `is-none-of`, `is-in-array`, `is-not-in-array`,
  `array-matches-any-fragment`, …
- **Time / change:** `time-diff-now-gte`, `time-diff-now-lte`, `has-changed`
- **AI:** `matches_intent`

Value types: `text/input`, `text/select`, `text/date`, `text/phone`, `text/string`,
`boolean/select`. Conditions can test contact fields, tags, custom fields/values, opportunity,
appointment, and trigger payload data. See `docs-research/actions-logic-ai-filters.md` for the
grounded operator table and per-field guidance.

**Exact `if_else` attribute shape** (decoded from a real workflow's Firebase — `src/tier2/builder.ts`
emits this; unit-tested):
```jsonc
{ "currentRecipeType": "CUSTOM",
  "branches": [
    { "name": "Is VIP", "operator": "and",
      "segments": [ { "operator": "and", "conditions": [
        { "conditionType": "contact_detail", "conditionSubType": "tags",
          "conditionOperator": "index-of-true", "conditionValue": ["VIP"] } ] } ],
      "id": "<branch-uuid>" } ],
  "if": true, "operator": "and", "conditionName": "VIP check",
  "version": 2, "noneBranchName": "None" }
```
`conditionType` = data domain (`contact_detail`, `custom_field`, `opportunity`…), `conditionSubType`
= the field (`tags`, `email`, `phone`…), `conditionOperator` = a backend operator value above. The
`src/tier2/builder.ts` helpers (`buildCondition`, `buildIfElseAttributes`, `CONDITIONS.hasTag(...)`)
produce this exactly.

**Branching topology — use the AI builder.** GHL linearises multiple branches with hidden marker
steps (`{if:true}` / `{else:true}` nodes threaded into the `next` chain). A single condition GATE
injects cleanly (above), but for **multi-branch** workflows (different sub-chains per outcome) use
`workflow build-ai "<describe the branches>"` — GHL's AI builder emits the correct marker structure
— then refine step attributes with `workflow update`. Don't hand-roll multi-branch `next` wiring;
it won't render. (Honest limitation, verified by capture.)

## 5. Webhooks (inbound + outbound)
- **Inbound webhook trigger** (`inbound_webhook`): GHL gives you a unique URL; POST JSON to it to
  start the workflow and map fields onto the contact. Security = the secret URL (no documented HMAC).
- **Outbound** `webhook` / `custom_webhook` actions: POST/GET to any URL with headers/auth and
  mapped body; `custom_webhook` can **save the response** back into custom values for later steps —
  the backbone of advanced integrations. Deep-dive in `docs-research/triggers-semantics.md` and
  `actions-logic-ai-filters.md`.

**Exact `custom_webhook` attribute shape** (decoded from Firebase; `buildWebhookAttributes` emits it):
```jsonc
{ "event": "CUSTOM", "method": "POST", "url": "https://example.com/hook",
  "body": { "contentType": "application/json",
            "rawData": "{\n  \"email\": \"{{contact.email}}\"\n}", "keyValueData": [] },
  "headers": [], "parameters": [],
  "authorization": { "type": "NONE", "data": null },   // NONE | BASIC | BEARER | API_KEY …
  "saveResponse": false,                                // true → map the response into custom values
  "webhookResponse": { "selectedContact": "" } }
```
Inject it directly:
```bash
rlu-ghl workflow inject '{"name":"Enrich","triggers":[{"type":"contact_created"}],
  "steps":[{"type":"custom_webhook","attributes":{"event":"CUSTOM","method":"POST",
    "url":"https://api.you.com/enrich","body":{"contentType":"application/json",
    "rawData":"{\"email\":\"{{contact.email}}\"}","keyValueData":[]},"headers":[],"parameters":[],
    "authorization":{"type":"NONE","data":null},"saveResponse":true,"webhookResponse":{"selectedContact":""}}}]}' --dry-run
```

## 6. Document the workflow so people understand it (notes + images)
Pin **sticky notes** to the canvas — rich HTML `content` (embed an image with `<img src="…">`), a
colour, and position. Visual-only; perfect for explaining a build to a client or teammate.
```bash
rlu-ghl workflow note add <workflowId> \
  '<b>Speed-to-lead</b><br>Texts new leads in 5 min, tags hot, alerts sales.<br><img src="https://…/diagram.png" width="240"/>' \
  --color '#A0E7A0' --yes
rlu-ghl workflow note list <workflowId>
rlu-ghl workflow note rm <workflowId> <noteId> --yes
```
(GHL also has per-step **Action Notes** and a workflow **Notes panel** + an AI "Describe this
Workflow" button — see `docs-research/workflow-annotations.md`.) For runtime team alerts, use the
**`internal_notification`** action (email/in-app/SMS/WhatsApp to users — not the contact).

## 7. The natural-language path (for speed)
`rlu-ghl workflow build-ai "<prompt>"` drives GHL's AI builder to plan a workflow and persists it.
Use it for a fast first draft, then refine with `workflow update <id> '<json>'` using exact catalog
keys. For maximum control or unusual combinations, hand-author the `inject` JSON from this catalog.

## 8. Keeping the catalog fresh
Re-run `node scripts/extract-builder-catalog.mjs` to regenerate the catalog from the current live
bundle (GHL ships new actions/triggers over time). The script sanity-checks counts and overwrites
the data files; commit the diff.

## ai_agent steps: stepIndex required for output tokens

API-injected `ai_agent` steps that lack the top-level `stepIndex` field show as
"#undefined" in the builder's variable picker and their output token
`{{ai_agent.<n>.response}}` renders empty at runtime. The UI assigns `stepIndex`
(1-based per ai_agent step) when the action is saved in the builder. When injecting
via API, set it yourself in the template:

```json
{ "id": "…", "type": "ai_agent", "stepIndex": 1, "attributes": { … } }
```

Then `{{ai_agent.1.response}}` resolves in later steps. The runtime variable
`{{ai_agent_response}}` is an object ("[object Object]") — do not use it directly.
