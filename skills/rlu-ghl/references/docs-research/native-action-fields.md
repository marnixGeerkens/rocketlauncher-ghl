> Field notes for the 14 catalog actions without a machine schema. Keys marked (key unverified) are doc-sourced, not yet captured from a live config — confirm before relying on the exact key.

> ## ✅ VERIFIED UPDATE (2026-06-25, STAGE 19) — live capture corrected several guesses
> The machine-readable, account-safe ground truth is now **`references/catalog/live-action-shapes.json`**
> (44 action/trigger types captured from 147 real workflows via `scripts/capture-action-shapes.mjs`
> → sanitized → baked into `src/tier2/data/action-configs.json`). Where the live shape differs from a
> guess below, **the live shape wins**. Corrections found:
> | action | earlier guess (WRONG) | VERIFIED live key |
> |---|---|---|
> | `goto` | `targetStepId` | **`targetNodeId`** (+ `type:"goto"`) |
> | `voicemail` | `fileUrl` | **`attachment:{url,name,size}`** |
> | `internal_notification` | flat `fromName/subject/message` | **channel-nested `{type:"email", email:{html,from_name,from_email,to,userType:"custom_email",subject,cc,attachments,isCloned}}`** |
> | `add_to_affiliate_campaign` | `campaignId` | **`campaign_id`** (snake_case) |
>
> Newly decoded (were UNVERIFIED / unknown): `agent_studio_execution` = **`{message, agent_id}`** (the
> Agent Studio "Invoke Agent" action); `workflow_goal` = `{op, segments:[{conditions:[{goal_condition,
> extras, id}], op}], action}`; `workflow_split` = the **multipath** model `{cat:"multi-path",
> transitions:[{id,name,condition,conditionType:"default",isPrimaryBranch}], extras:{weightDistribution}}`;
> `update_contact_field` = `{actionType:"update_field_data", fields:[{field,value,title,type,date}]}`;
> `event_start_date` = `{event_start_type:"datetime", value}`; `dnd_contact` = `{dnd_contact:"enable_specific",
> specific_channels:[…]}`; `update_affiliate` = `{affiliate_state:"active"}`.
>
> Still NOT captured (not used anywhere in this account → need a UI capture): `ai_agent`, `gmb`,
> `manual-call`, `text_formatter`, `update_custom_value`, `create_custom_object`, `update_custom_object`,
> `clear_custom_object_fields`, `add_to_affiliate_manager`, `remove_from_affiliate_campaign`. The guesses
> for these (below) remain `(key unverified)`.
>
> **The multipath/`transition` system** (newer than `if_else`): 88 `transition` edge-records were seen.
> Many actions branch by carrying `convertToMultipath:true` + a `transitions[]` array + `toggle_branch`,
> rather than via a separate `if_else`. See `live-action-shapes.json` for `wait`, `workflow_split`,
> `find_opportunity`, `whatsapp_v2`, the interactive-messenger actions, etc.

# native-action-fields

Field-schema notes for 14 GoHighLevel (LeadConnector) workflow actions whose JSON `attributes` schema is NOT in our machine catalog. Grounded in the two docs-research files (`actions-crm-comms.md`, `actions-logic-ai-filters.md`) and confirming fetches against `help.gohighlevel.com`.

Important honesty note: HighLevel help articles document UI **labels**, not the internal JSON attribute keys POSTed to `backend.leadconnectorhq.com`. Therefore almost every *precise* key below is marked `(key unverified)` — the human-facing field name and its meaning ARE doc-grounded, but the literal attribute key must be captured from a live config (DevTools / our capture scripts) before being relied on. Where a key form is a common HighLevel convention it is offered as a best-effort guess, still flagged. Each `// inject example` is illustrative only.

---

## 1. internal_notification — Send Internal Notification

Purpose: alert internal team members (not the contact) about a workflow event across Email / In-App / SMS / WhatsApp.

Channel-independent fields:
- `name` / "Action Name" — label shown in the builder. string, required.
- "Type of Notification" (key unverified, likely `notificationType` / `channel`) — one of `Email | In-App Notification | SMS | WhatsApp`. Determines which channel block applies. enum, required.
- "To User Type" (key unverified) — recipient selector: admins / assigned user / specific roles / specific users. Present on all channels. required.

Email-type fields:
- "From Name" (key unverified) — sender name; accepts dynamic values. string, required.
- "From Email" (key unverified) — sender address; defaults to system. string, optional.
- "CC" / "BCC" (key unverified) — each a separate email recipient. string, optional.
- "Subject" (key unverified) — supports merge fields. string, required.
- "Templates" (key unverified) — optional email template. string, optional.
- "Message" / body (key unverified) — formatting + dynamic values. string, required.
- "Add Attachment" (key unverified) — file attachment(s). optional.

In-App-type fields:
- "Title" (key unverified) — supports dynamic values. string, required.
- "Message" (key unverified) — notification body. string, required.
- "Redirect Page" (key unverified) — destination opened on click. string, optional.

SMS-type fields:
- "Templates" (key unverified) — optional SMS template. optional.
- "Message" (key unverified) — body; supports custom values / "Write with AI". string, required.
- "Add Attachment / Add Files via URL" (key unverified) — URL-based media. optional.
- "Test Phone Number" (key unverified) — with country code; preview only. optional.

WhatsApp-type fields:
- "Templates" (key unverified) — an approved WhatsApp template is required. required.
- "Message" (key unverified) — supports dynamic values. string, required.

Gotchas: rate limit 500 notifications / user / 5 min; recipient deduplication (one notice even if listed in multiple fields); missing phone / no WhatsApp integration blocks delivery silently.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Notify assigned rep",
  "notificationType": "Email",        // (key unverified)
  "toUserType": "assigned_user",      // (key unverified)
  "fromName": "{{location.name}}",    // (key unverified)
  "subject": "New lead: {{contact.first_name}}", // (key unverified)
  "message": "Lead {{contact.full_name}} just entered the workflow." // (key unverified)
}
```

---

## 2. voicemail — Drop Voicemail (ringless-style)

Purpose: drop a pre-recorded voicemail to the contact.

Fields:
- `name` / "Action Name" — defaults to "Voicemail". string, required.
- "Drop Your File" (key unverified, likely an uploaded-media reference such as `fileUrl` / `mediaUrl` / `voicemailFileId`) — the pre-recorded audio file. media reference, required.

Unverified (not in docs): From-number, audio format/codec, size limits — handled at system level.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Voicemail",
  "fileUrl": "https://.../voicemail.mp3"  // (key unverified) — the "Drop Your File" upload
}
```

---

## 3. gmb — GMB Messaging (Google Business Profile message)

Purpose: send a message to the contact through Google Business Profile (Google My Business) messaging.

Fields:
- `name` / "Action Name" — defaults to "GMB". string, required.
- "Message" (key unverified, likely `message` / `body`) — text; supports custom values via the `{}` picker and trigger links. string, required.

Gotchas / unverified: requires GMB connected; messaging-window and character limits not documented.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "GMB",
  "message": "Hi {{contact.first_name}}, thanks for reaching out!" // (key unverified)
}
```

---

## 4. manual-call — Manual Call task

Purpose: create a manual-call task prompting a team member to call the contact; the workflow pauses until handled.

Fields:
- `name` / "Action Name" — string, required.
- "Assign To" (Advanced) (key unverified, likely `assignedTo` / `assignTo`) — overrides default contact-owner assignment. user reference, optional.

Advancement / gotchas: task appears under Conversations → Manual Actions; the workflow only progresses when the task is **explicitly deleted** from that tab (calling elsewhere does not advance it). Assignment fallback: user without contact access → contact owner; none assigned → contact owner; else Unassigned.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Call new lead",
  "assignedTo": "<userId>"  // (key unverified) — optional Advanced override
}
```

---

## 5. text_formatter — Text Formatter

Purpose: transform a text value via one of ~17 sub-operations; the result is stored for downstream steps.

Core fields (every operation):
- `name` / "Action Name" — string, required.
- "Select Field" (key unverified, likely `inputField` / `selectField` / `input`) — the source text/value (static, custom field, or dynamic `{{...}}`). required.
- "Action Type" / operation (key unverified, likely `operation` / `transformType` / `actionType`) — the transform to apply (table below). enum, required.

The ~17 operations (UI label → extra config fields):
- Upper Case — Select Field.
- Lower Case — Select Field.
- Title Case — Select Field.
- Capitalize — Select Field.
- Default Value — Select Field, **Default Value** (key unverified).
- Trim — Select Field, **Max Length** (key unverified).
- Remove Characters From Beginning — Select Field (count of chars — key unverified).
- Ellipses — Select Field.
- Trim Whitespace — Select Field.
- Replace Text — Select Field, **Find**, **Replace** (keys unverified).
- Find — Select Field, **Find** (key unverified); returns position (-1 if absent).
- Word Count — Select Field.
- Length — Select Field.
- Split Text — Select Field, **Separator**, **Segment** (keys unverified).
- Remove HTML Tags — Select Field.
- Extract Email — Select Field; returns first email.
- Extract URL — Select Field; returns first URL.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Normalize name",
  "operation": "title_case",            // (key unverified) — the "Action Type"
  "inputField": "{{contact.first_name}}" // (key unverified) — the "Select Field"
  // operation-specific keys (find, replace, separator, segment, maxLength, defaultValue) also unverified
}
```

---

## 6. update_custom_value — Update Custom Value

Purpose: set a location-level custom value during the run so later steps (and other workflows) read the new value.

Fields:
- `name` / "Action Name" — string, required.
- "Custom Value" (key unverified, likely `customValueId`) — which location custom value to update. required.
- "Current Value" — informational only (read-only display, not posted).
- "New Value" (key unverified, likely `value`) — static value or dynamic `{{...}}` variable. string, required.

Notes: one action updates exactly one custom value once; use multiple actions for more. Dynamic merge values supported (e.g. `{{contact.custom_field}}`).

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Set last-touch source",
  "customValueId": "<customValueId>",   // (key unverified)
  "value": "{{contact.last_attribution_source}}" // (key unverified)
}
```

---

## 7. goto — Go To

Purpose: redirect the contact into another step of the workflow (or another workflow). Can only be added as the **last step** of a workflow or a branch.

Fields:
- `name` / "Action Name" — string, optional.
- "Go To" target (key unverified, likely a target-step reference such as `targetStepId` / `goToStepId`, possibly with a `targetWorkflowId` when jumping to another workflow) — the destination step. required.

Note: docs describe the capability but expose no field keys; the target reference key must be captured live.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Loop back to nurture",
  "targetStepId": "<stepId>"  // (key unverified) — destination step within the workflow
}
```

---

## 8. ai_agent — AI Agent (BETA)

Purpose: invoke an autonomous multi-step Workflow AI agent driven by natural-language instructions plus selected tools.

Fields:
- `name` / "Action Name" — string, required.
- "Instructions" / Prompt (key unverified, likely `instructions` / `prompt`) — role statement, trigger-data context, step-by-step plan, if/then logic, messaging guidelines, constraints. string, required.
- "Tools" (key unverified, likely `tools[]`) — up to **10** actions the agent may call (e.g. Search Knowledge Base, Update Custom Value, Send SMS, Update Contact Field). Per tool: "Let AI decide all field values" or manual values. array, optional.
- "Model" (key unverified, likely `model`) — model selection (e.g. GPT-5.2 Low thinking recommended). enum, optional.
- "Conversation Memory" (key unverified) — optional rolling summary of past runs for the same contact on this step. boolean/option, optional.
- "Conversation History" (key unverified) — cross-channel history + call transcripts (default on). boolean/option, optional.
- "Output Format" (key unverified, likely `outputFormat`) — `None` (actions only) / `Text` (free response) / `JSON` (structured properties). enum, optional.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Qualify lead",
  "instructions": "You are an SDR. Review {{message.body}} and decide next step...", // (key unverified)
  "model": "gpt-5.2-low",        // (key unverified)
  "outputFormat": "JSON",         // (key unverified)
  "tools": [{ "type": "send_sms" }] // (key unverified) — up to 10
}
```

---

## 9. create_custom_object — Create Associated (Custom-Object) Record

Purpose: create a new custom-object record and associate it with the contact ("Create an Associated Record for Contact").

Fields:
- `name` / "Action Name" — defaults to "Create Associated Record for Contact". string, required.
- "Object Record to Create" (key unverified, likely the custom-object key/id such as `objectKey` / `schemaId`) — which custom object to instantiate. Must already exist in the sub-account. required.
- "Association Label" (key unverified, likely `associationLabelId` / `associationId`) — categorizes the contact↔record relationship; must be pre-established. required.
- Custom-object field values (key unverified, likely a `properties` / `fields` map of fieldKey → value) — one or more record fields; static, custom values, or merge fields. map, optional.

Note: the new record is auto-linked to the contact via the selected label.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Create Associated Record for Contact",
  "objectKey": "custom_objects.pet",          // (key unverified)
  "associationLabelId": "<assocId>",          // (key unverified)
  "properties": {                              // (key unverified) — field map
    "pet_name": "{{contact.first_name}}'s dog",
    "species": "Dog"
  }
}
```

---

## 10. update_custom_object — Update Associated (Custom-Object) Record

Purpose: modify fields on an existing custom-object record associated with the contact ("Update an Associated Record for Contact").

Fields:
- `name` / "Action Name" — string, required.
- "Object Record to Update" / object selector (key unverified, likely `objectKey` / `schemaId`) — which custom object. required.
- "Association Label" (key unverified, likely `associationLabelId`) — determines which associated record(s) are targeted. Can choose **"All associated records"** to update every linked record. required.
- Field values to set (key unverified, likely `properties` / `fields` map) — one or more fields; static, custom values, or merge fields. map, required (at least one).

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Update pet record",
  "objectKey": "custom_objects.pet",       // (key unverified)
  "associationLabelId": "<assocId>",       // (key unverified)
  "applyToAll": false,                      // (key unverified) — "All associated records"
  "properties": { "last_visit": "{{appointment.start_time}}" } // (key unverified)
}
```

---

## 11. clear_custom_object_fields — Clear Fields of Associated Record

Purpose: reset (clear) specific fields on a custom-object record associated with the contact, without deleting the record ("Clear Fields of Associated Record for Contact").

Fields:
- `name` / "Action Name" — string, required.
- "Object" selector (key unverified, likely `objectKey` / `schemaId`) — which custom object. required.
- "Association Label" (key unverified, likely `associationLabelId`) — determines which record(s) to clear. required.
- "Fields to clear" (key unverified, likely an array of field keys, e.g. `fieldsToClear[]` / `properties[]`) — one or more fields to reset; multi-select. array, required.

Note: clears only the selected fields; the record itself is kept.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Clear loyalty points",
  "objectKey": "custom_objects.loyalty",        // (key unverified)
  "associationLabelId": "<assocId>",            // (key unverified)
  "fieldsToClear": ["loyalty_points", "last_redemption_date"] // (key unverified)
}
```

---

## 12. add_to_affiliate_campaign — Add to Affiliate Campaign

Purpose: add the contact to a specific affiliate campaign as an active affiliate.

Fields:
- `name` / "Action Name" — string, required.
- "Affiliate Campaign" (key unverified, likely `campaignId` / `affiliateCampaignId`) — the campaign dropdown. required.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Add to Q3 affiliate campaign",
  "campaignId": "<affiliateCampaignId>"  // (key unverified)
}
```

---

## 13. add_to_affiliate_manager — Add to Affiliate Manager

Purpose: convert the contact into an affiliate; status is **Active by default**.

Fields:
- `name` / "Action Name" — string, required.
- (No other configurable fields — status auto-set to Active; there is no status selector on this action.)

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Make affiliate"
  // no further fields; affiliate status defaults to Active
}
```

---

## 14. remove_from_affiliate_campaign — Remove from Affiliate Campaign

Purpose: remove the contact from a specific affiliate campaign (complement of Add to Affiliate Campaign; lives in the same affiliate folder).

Fields:
- `name` / "Action Name" — string, required.
- "Affiliate Campaign" (key unverified, likely `campaignId` / `affiliateCampaignId`) — the campaign to remove the contact from. required.

```jsonc
// fields marked (key unverified) are best-effort from docs, confirm by configuring once in the UI
{
  "name": "Remove from Q3 affiliate campaign",
  "campaignId": "<affiliateCampaignId>"  // (key unverified)
}
```

---

## Verification status summary

- **Field LABELS + meanings:** doc-grounded for all 14 actions.
- **Exact JSON attribute KEYS:** unverified for every action — help articles expose UI labels, not the internal POST body keys. Capture from a live config / DevTools before relying on a literal key.
- **Notably thin in docs** (label-level too): `goto` target reference, `voicemail` file reference, `ai_agent` tool/model/output keys, and the custom-object `properties`/`fields` map shape (objects 9–11). Confirm these first.

Sources (help.gohighlevel.com): internal-notification 155000003202; voicemail 155000003275; gmb 155000003290; manual-call 155000003376; text-formatter 155000003361; update-custom-values 155000003353; go-to 155000003377; ai-agent 155000007600; create-associated-record 155000004586; update-associated-record 155000004588; clear-fields-of-associated-record 155000004589; add-to-affiliate-campaign 155000003228; add-to-affiliate-manager 155000003227; using-custom-objects-in-workflow-actions 155000004389.
