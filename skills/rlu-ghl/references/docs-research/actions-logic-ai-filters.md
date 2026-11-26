> Sources researched 2026-06-21; grounded in official HighLevel docs where cited.

# GoHighLevel Workflow Actions — Logic, Control-Flow, Data & AI + Filters/Conditions

This reference documents the **logic, control-flow, data, and AI** half of GoHighLevel (HighLevel / LeadConnector) workflow actions, plus the **filters / conditions** system used in If/Else and triggers. Communication actions (Send SMS/Email, etc.) and CRM-object actions (contacts, opportunities, appointments, payments) are out of scope here.

Master action list: https://help.gohighlevel.com/support/solutions/articles/155000002294-what-are-workflow-actions-complete-list-

---

## Internal / Control-Flow Actions

### If/Else
Routes contacts down different branches based on conditions evaluated against contact/CRM data. Each If/Else creates one or more named condition branches plus an automatic **None (Else)** branch that runs when nothing matches (cannot be removed). Conditions combine with **AND/OR** logic. See the dedicated **Filters & Conditions** section below for the operator table.
Source: https://help.gohighlevel.com/support/solutions/articles/155000002471-workflow-action-if-else

### Wait
Pauses a contact at this step until a time or event condition is met. Seven modes (verbatim):
1. **A Set Period of Time** — fixed duration (seconds/minutes/hours/days), supports dynamic values + advance windows.
2. **A Specific Date and Time** — wait until an exact date/time; proceed on / before / after, with fallback if the date has passed.
3. **A Recurring Schedule** — wait until the next occurrence of a weekly / monthly (nth weekday or date) / yearly pattern.
4. **An Upcoming Appointment or Booking** — wait relative to a scheduled appointment, service booking, or invoice due date (before / at / after).
5. **The Contact to Reply** — wait for a reply on SMS/Email, with optional timeout.
6. **The Contact to Take an Action** — wait for email open / click / bounce / trigger-link click, with optional timeout.
7. **Specific Conditions to be Met** — wait until a custom segment (AND/OR across any fields) evaluates true.
Source: https://help.gohighlevel.com/support/solutions/articles/155000002470-workflow-action-wait

### Goal Event
Tracks a milestone (link click, form submit, appointment confirmed, payment, etc.). When a contact already in the workflow hits the goal, they **skip ahead** to the Goal step, bypassing intermediate actions.
Source: https://help.gohighlevel.com/support/solutions/articles/155000003328-workflow-action-goal-event

### Split (A/B)
Sends contacts down two or more pathways for split-testing, distributed by configurable **percentages** or **random distribution**. Used to test message variants or distribute workload across teams.
Source: https://help.gohighlevel.com/support/solutions/articles/155000003304-workflow-action-split

### Go To
Redirects a contact into another step of the workflow (or another workflow). **Constraint:** can only be added as the **last step** of a workflow or a branch — never between actions.
Source: https://help.gohighlevel.com/support/solutions/articles/155000003377-workflow-action-go-to

### Update Custom Value
Dynamically updates a location-level **custom value** during a workflow run, so later steps (and other workflows) read the new value.
Source: https://help.gohighlevel.com/support/solutions/articles/155000002294-what-are-workflow-actions-complete-list-

### Set Event Start Date/Time
Defines a specific date/time to serve as the **reference point** for subsequent steps (e.g. Wait "before/after the event"). Useful for scheduling reminders relative to a defined moment.
Source: https://help.gohighlevel.com/support/solutions/articles/48001202723-workflow-action-set-event-start-date

### Add to Workflow / Remove from Workflow
**Add to Workflow** enrolls the contact into another workflow. **Remove from Workflow** exits the contact from one or more workflows (or the current one).
Sources: https://help.gohighlevel.com/support/solutions/articles/155000002554-action-add-to-workflow-workflow-action-add-to-workflow • https://help.gohighlevel.com/support/solutions/articles/155000002294-what-are-workflow-actions-complete-list-

### Drip (Drip Mode)
Throttles the rate at which contacts progress, processing them in **batches at predefined intervals** instead of all at once — prevents overload on bulk sends.
Source: https://help.gohighlevel.com/support/solutions/articles/155000003360-workflow-action-drip

### Math Operation
Performs a single arithmetic or date calculation; result stored via **Update Field**.
- Numeric/monetary fields: **Addition, Subtraction, Multiplication, Division**.
- Date fields: **add or subtract days, months, or years**.
- Inputs: Date Fields (Current Date, DOB), Custom Fields, or Custom Values (static numbers); dynamic values via the Tag Icon.
- **Limitation:** no PEMDAS/BODMAS order-of-operations in one action — chain multiple Math steps via intermediate fields.
Source: https://help.gohighlevel.com/support/solutions/articles/155000003356-workflow-action-math-operation

### Number Formatter
Formats/generates numeric values: convert text→number, format numbers, format phone numbers, format currency, generate random numbers.
Source: https://help.gohighlevel.com/support/solutions/articles/155000003355-workflow-action-number-formatter

### Date/Time Formatter
Reformats a date or date-time into a desired format, and **compares** dates/date-times within the workflow.
Source: https://help.gohighlevel.com/support/solutions/articles/155000003354-workflow-action-dare-time-formatter

### Array Formatter
Operates on arrays (lists of data) — manipulate, filter, and extract items from data arrays. Now **free** (no longer premium).
Source: https://help.gohighlevel.com/support/solutions/articles/155000001466-workflow-action-array-formatter

### Text Formatter
Manipulates text via a chosen action type. Config is centered on a **Select Field** plus action-specific fields. Operations (verbatim):

| Operation | Description | Key config fields |
|---|---|---|
| Upper Case | Converts all text to uppercase | Select Field |
| Lower Case | Converts all text to lowercase | Select Field |
| Title Case | Capitalizes the first letter of each word | Select Field |
| Capitalize | Capitalizes only the first letter of the opening word | Select Field |
| Default Value | Fallback value when input is empty | Select Field, Default Value |
| Trim | Shortens text to a character count | Select Field, Max Length |
| Remove Characters From Beginning | Removes characters from the start | Select Field |
| Ellipses | Truncates and adds "..." | Select Field |
| Trim Whitespace | Removes leading/trailing spaces | Select Field |
| Replace Text | Swaps one phrase for another | Select Field, Find, Replace |
| Find | Returns position of a value (-1 if absent) | Select Field, Find |
| Word Count | Counts words | Select Field |
| Length | Counts characters | Select Field |
| Split Text | Splits by delimiter, returns a segment | Select Field, Separator, Segment |
| Remove HTML Tags | Strips HTML to plain text | Select Field |
| Extract Email | Returns first email found | Select Field |
| Extract URL | Returns first URL found | Select Field |

Source: https://help.gohighlevel.com/support/solutions/articles/155000003361-workflow-action-text-formatter

### Custom Code (deep dive)
Executes user JavaScript inside the workflow and returns data for use in later steps.

- **Language:** JavaScript only — "Currently, no other languages are supported."
- **Inputs:** key-value pairs under **"Property To Include In Code"** (mandatory). The *key* becomes the variable name; the *value* is hardcoded or dynamically mapped from prior steps (contact fields, opportunity/pipeline data, form/survey submissions, webhook payloads, other workflow variables, static strings). Reference in code as `inputData.<key>` — e.g. key `number1` → `inputData.number1`.
- **Outputs / return:** the code must **return a JavaScript object or array of objects** (e.g. `output = { result: sum }`). Each property of the returned object becomes an **output variable** usable in subsequent steps (contact fields, notes, task descriptions, branching conditions).
- **Mandatory test:** you **must run a test** of the code first; until it is tested, the outputs cannot be referenced in downstream steps.
- **Documented fields:** Action Name, Language, Property To Include In Code, Code (all mandatory).
- **UNVERIFIED:** the official article does **not** document runtime limits — timeout, memory cap, available NPM packages/libraries, or whether outbound `fetch`/network calls are permitted. Treat these as unknown; for guaranteed outbound HTTP use the Custom Webhook action instead.

Sources: https://help.gohighlevel.com/support/solutions/articles/155000003362-workflow-action-custom-code • AI-generated variant: https://help.gohighlevel.com/support/solutions/articles/155000004709-workflow-action-custom-code-ai

---

## Send Data Actions

### Webhook (Outbound)
Sends an automated request from the workflow to a destination URL. At the step, HighLevel packages contact + trigger data into a **payload** and POSTs it (POST is default).
- **HTTP method:** selectable (POST most common).
- **URL:** the destination endpoint (most critical field).
Source: https://help.gohighlevel.com/support/solutions/articles/155000003299-workflow-action-webhook-outbound-

### Custom Webhook (deep dive — Premium / LC Premium)
A full HTTP client action with auth, dynamic mapping, and response capture.

- **HTTP methods:** **GET** (use query params; body usually ignored), **POST** (create; JSON/form body), **PUT** (update; ID in path + JSON body), **DELETE** (remove; ID in path).
- **URL / path params:** dynamic variables allowed, e.g. `https://api.example.com/contacts/{{contact.id}}`.
- **Headers:** arbitrary key-value, e.g. `Authorization: Bearer {{location.api_token}}`, `Content-Type: application/json`, `X-API-Key: {{location.external_api_key}}`.
- **Query parameters:** key-value with dynamic values, e.g. `lead_id={{contact.id}}` (avoid secrets in query strings unless required).
- **Body / payload:** flat or nested JSON with dynamic field mapping (`{{contact.email}}`, arrays, nested objects). Autocomplete suggests all custom values incl. inbound-webhook variables.
- **Authentication methods:** **No Auth** (custom headers only), **Basic Auth** (username/password), **Bearer Token**, **API Key** (custom header), **OAuth2** (pre-configured in Global Workflow Settings). Secrets can be stored as **masked secret keys** (Basic, Bearer, API key) to prevent accidental exposure.
- **Response handling / mapping back into custom values:** there is a **"Save response from this Webhook (optional)"** toggle. When saved, the response is captured and its fields can be referenced as variables in later steps (so a returned key can populate a custom value / custom field downstream). The official article is **light on the exact response-mapping UI** — it confirms saving the response but does **not** fully document the field-extraction path (treat the precise mapping steps as partially UNVERIFIED; confirm in-app).
- **Failure behavior:** a non-success response from the target API marks the action **Failed (then skipped)** or **Retry with exponential backoff**, and is reflected in the contact's workflow execution log.
- **Secure credentials:** see https://help.gohighlevel.com/support/solutions/articles/155000005047-custom-webhook-action-secure-credential-management

Sources: https://help.gohighlevel.com/support/solutions/articles/155000003305-workflow-action-custom-webhook • https://help.gohighlevel.com/support/solutions/articles/48001238167-guide-to-custom-webhook-workflow-action

### Google Sheets
Native (no third-party) read/write to a connected Google Sheet. Functions: **Create** (append a row), **Lookup** (find a row), **Update** (update a specified row — needs the row number, usually from Lookup), **Delete**, and **Lookup or Create** (update if found, else append). Setup: add the Google Sheets action → link/authenticate Google account → select Spreadsheet + Worksheet → map fields.
Sources: https://help.gohighlevel.com/support/solutions/articles/155000003294-workflow-action-google-sheets • https://help.gohighlevel.com/support/solutions/articles/48001238162-guide-to-google-sheets-premium-workflow-action

---

## AI Actions

### Workflow AI / GPT (Powered by OpenAI) — External AI Models
Calls an external OpenAI model with a prompt and exposes the response to later steps.
- **Model selection:** GPT 5, GPT 5.1, GPT 5 Mini (default), GPT 5 Nano, GPT 4o, GPT 4 Turbo, GPT 4o Mini.
- **Prompt:** the AI task; supports dynamic variables (`{{contact.first_name}}`, `{{message.body}}`).
- **Temperature (advanced):** 0.1–1.0 (higher = more random/diverse, lower = more focused).
- **Output:** accessed via `{{chatgpt.1.response}}` — usable in custom fields, email/SMS, Slack, or webhook steps.
Source: https://help.gohighlevel.com/support/solutions/articles/155000000209-workflow-action-gpt-powered-by-openai

### AI Actions — Translate / Summarize / Intent Detection / Decision Maker / Extract Data
A family of premium one-purpose AI actions.

- **AI Translate** — natural translation preserving tone/context. Source: https://help.gohighlevel.com/support/solutions/articles/155000005892-workflow-action-ai-translate
- **AI Summarize (Summarize Text)** — condenses long input into a concise summary; you set desired length + input text. Source: https://help.gohighlevel.com/support/solutions/articles/155000005886-workflow-action-ai-summarize
- **AI Intent Detection** — analyzes **Input Text** (Static Value or Dynamic Variable like `{{message.body}}`) and returns sentiment, auto-creating **three branches: POSITIVE / NEGATIVE / NONE**. Replaces legacy intent detection in If/Else. ~$0.01 per execution. Source: https://help.gohighlevel.com/support/solutions/articles/155000005885-workflow-action-ai-intent-detection
- **AI Decision Maker** — routes contacts via **plain-English** routing rules instead of If/Else. Fields: **Instructions** (natural-language conditions with `{{...}}` variable picker), **Additional Context** (business rules/segmentation). Branches: a locked **Default Branch** fallback + custom branches via **"+ New Branch"** (name + description). Premium / per-execution charge. Source: https://help.gohighlevel.com/support/solutions/articles/155000005649-workflow-action-ai-decision-maker
- **Extract Data** — extracting structured data/action items is handled by the **AI Agent** (and the structured **JSON output mode** of GPT/AI Agent); there is no standalone "Extract Data" action page in current docs (treat a dedicated "Extract Data" action as **UNVERIFIED** — use AI Agent JSON output or Custom Code). Source: https://help.gohighlevel.com/support/solutions/articles/155000007600-workflow-action-ai-agent

### AI Agent (BETA)
Autonomous multi-step agent driven by natural-language instructions + selected tools.
- **Instructions/Prompt:** role statement, trigger-data context, step-by-step plan, if/then decision logic, messaging guidelines, constraints.
- **Tools:** up to **10** actions the agent may call (e.g. Search Knowledge Base, Update Custom Value, Send SMS, Update Contact Field). Per tool: "Let AI decide all field values" or set values manually.
- **Model selection:** choose a model (GPT-5.2 Low thinking recommended).
- **Context:** *Conversation Memory* (optional rolling summary of past runs for the same contact on this step) + *Conversation History* (default; cross-channel SMS/Email/WhatsApp/Instagram/Facebook/TikTok + call transcripts).
- **Output Format:** **None** (actions only), **Text** (free-response), or **JSON** (structured properties — used for structured data extraction).
Source: https://help.gohighlevel.com/support/solutions/articles/155000007600-workflow-action-ai-agent

### Agent Studio — "Invoke Agent"
A separate **"Invoke Agent Studio Agent"** workflow action exists to call an Agent built in Agent Studio. It is referenced from the AI Agent docs but **not fully documented** in the official action article reviewed — config fields are **UNVERIFIED** here; confirm in-app.
Source (reference only): https://help.gohighlevel.com/support/solutions/articles/155000007600-workflow-action-ai-agent

### Conversation AI (Beta) — workflow action
Sends an AI-generated message, collects the reply, and routes the workflow on the reply.
- **Capabilities/modes:** targeted outreach (ask a question), smart routing (match reply to conditions), prompt-aware replies (uses bot personality/instructions/training/history), multi-channel.
- **Config fields:** **Question** (message sent), **Channel** (single: SMS / Facebook / Instagram / WhatsApp / Live Chat), **Timeout** (minutes/hours/days), **Bot responses limit** (max AI messages before routing to "No Condition Met"), **Wait time in seconds** (collect window), **Skip if answered**.
- **Routing:** auto branches **"Time Out"** + **"No Condition Met"**, plus user-defined matching branches.
Source: https://help.gohighlevel.com/support/solutions/articles/155000001358-workflow-actions-conversation-ai

### Conversation AI Flow Builder — sub-actions (capture info, book appointment, splitter, message, end)
A visual flow builder for structured AI conversations, embeddable in workflows:
- **Capture Information** — collects/qualifies data; can **loop** until the objective is met or an exit condition is reached.
- **Book Appointment** — books on a calendar (often after qualifying questions).
- **AI Splitter** — does **not** send messages or collect info; only **analyzes previously collected information** to branch.
- **Message** / **End Conversation** — send a message / terminate the conversation.
Sources: https://help.gohighlevel.com/support/solutions/articles/155000006515-conversation-ai-flow-builder • https://help.gohighlevel.com/support/solutions/articles/155000003467-appointment-booking-conversation-ai-workflow-action

### Voice AI Outbound Call
Workflow action that places an automated AI phone call: select a **Voice AI agent**, choose a **phone number**, and the workflow schedules/places the call. Triggered by events like contact-added-to-list, tag-added, or specific date/time.
Sources: https://help.gohighlevel.com/support/solutions/articles/155000006598-voice-ai-outbound-calling • https://help.gohighlevel.com/support/solutions/articles/155000008039-voice-ai-flexible-outbound-calling-framework

---

## Filters & Conditions

The same condition engine powers **If/Else branches**, **Wait → Specific Conditions**, and segment-style filters. A condition = **Field → Operator → Value**. Multiple conditions combine into **AND/OR groups**, and a branch fires when its group evaluates true.

### How it works
- **Field:** pick what to test (see data sources below).
- **Operator:** the comparison (table below). The available operators depend on the field's data type.
- **Value:** static text/number/date, a dropdown **option ID** (not display name — important for select fields), or a dynamic `{{...}}` value.
- **AND / OR groups:** combine conditions; AND = all must match, OR = at least one. Branches are evaluated top-down.
- **Branches:** each If/Else can have multiple named branches plus an automatic **None / Else (Default) branch** that runs when nothing matches and **cannot be deleted**.

### Data sources / fields a condition can test
- **Contact fields** (standard) and **Custom fields** (text, number, date, dropdown, checkbox/multi-select).
- **Tags** (Includes / Does not include).
- **Custom values** (location-level).
- **Opportunity** data (pipeline, stage, status, monetary value).
- **Appointment** data (start/end date, status, rescheduled true/false).
- **Trigger data** (form/survey submissions, webhook payloads, message body) and **prior workflow-step outputs**.
- Newly available fields include **Contact Engagement Score**, **Attribution Medium ID**, **Note created by (Name)**, **Task ID**.

### Operator table
Operators verbatim from official docs; availability varies by field type.

| Operator | Applies to | Notes |
|---|---|---|
| **is** | text, number, date, dropdown, appointment | Exact match / equals |
| **is not** | text, number, date, dropdown, appointment | Negated exact match |
| **contains** | text | Substring match |
| **does not contain** | text | Negated substring (shown in filter dropdowns) |
| **starts with** | text | Prefix match |
| **greater than** | number, score, monetary | Numeric comparison |
| **is empty** | any | Field has no value |
| **is not empty** | any | Field has a value |
| **Includes** | tags, multi-option custom fields (checkbox/dropdown) | Value present in the list |
| **Does not include** | tags, multi-option custom fields | Value absent from the list |
| **Today** | date | Date-unit relative operator |
| **Tomorrow** | date | Date-unit relative operator |
| **Yesterday** | date | Date-unit relative operator |
| **After** / **Is after** | date | Selected date is after input (for hours, counts from the next hour) |
| **Before** / **Is before** | date | Selected date is before input |
| **Date** | date | Manual date selection for comparison |
| **True** / **False** | boolean (e.g. appointment "Rescheduled") | Boolean filter |

**Notes / partially verified:** docs explicitly confirm `is, is not, contains, starts with, greater than, is empty, is not empty, Includes, Does not include` and the date operators `is / is not / is empty / is not empty / Today / Tomorrow / Yesterday / After / Before / Date / True / False`. Operators commonly present in the UI but **not individually quoted** in the articles reviewed — **`ends with`, `less than`, `greater than or equal`, `less than or equal`, `is one of`** — should be treated as **UNVERIFIED** until confirmed in-app. Select/dropdown conditions require the **option ID**, not the visible label.

Sources: https://help.gohighlevel.com/support/solutions/articles/155000002471-workflow-action-if-else • https://help.gohighlevel.com/support/solutions/articles/155000001641-workflow-action-if-else (404 at fetch time; superseded) • https://help.gohighlevel.com/support/solutions/articles/155000004050-if-else-workflow-action-appointment-filter-options

### Trigger filters (narrowing when a workflow runs)
Distinct from If/Else: **trigger filters** are **optional** criteria attached to a trigger so the workflow only **starts** for matching events (e.g. only when a form submission has a given field value). You can apply **multiple filters** and combine them with **And / Or** — there is no strict limit. Recommended to keep workflows precise, but an over-narrow filter is a common cause of a workflow never firing.
Sources: https://help.gohighlevel.com/support/solutions/articles/155000002288-getting-started-with-workflows • https://help.gohighlevel.com/support/solutions/articles/155000003974-workflows-advanced-filters-smart-list

---

## Summary

- **Internal/control-flow:** If/Else, Wait (7 modes), Goal Event, Split (A/B), Go To, Update Custom Value, Set Event Start Date, Add to Workflow, Remove from Workflow, Drip, Math Operation, Number Formatter, Date/Time Formatter, Array Formatter, Text Formatter (17 ops), Custom Code.
- **Send data:** Webhook (Outbound), Custom Webhook (full HTTP + auth + response capture), Google Sheets (Create/Lookup/Update/Delete/Lookup-or-Create).
- **AI:** GPT/External models, AI Translate, AI Summarize, AI Intent Detection, AI Decision Maker, AI Agent (BETA), Agent Studio Invoke Agent, Conversation AI action + Flow Builder sub-actions (Capture Information, Book Appointment, AI Splitter, Message, End Conversation), Voice AI Outbound Call.
- **Filters/Conditions:** Field → Operator → Value with AND/OR groups, auto Else/Default branch, and a verified operator set (see table). Trigger filters narrow workflow entry.
