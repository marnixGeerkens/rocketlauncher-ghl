> Sources researched on 2026-06-21; grounded in official HighLevel docs where cited.

# GoHighLevel Workflow Triggers — Semantics Reference

A precise, grounded reference of every workflow **trigger** in the GoHighLevel (HighLevel /
LeadConnector) workflow builder: what it does, when it fires, and how to configure its
filters. Field/operator names are quoted from the cited `help.gohighlevel.com` articles. Where
a trigger's specifics are not documented in an official article, the section is marked
**UNVERIFIED** rather than invented.

**Master list source:**
[A List of Workflow Triggers](https://help.gohighlevel.com/support/solutions/articles/155000002292-a-list-of-workflow-triggers)

**General notes that apply to most triggers:**
- A trigger only fires for events that occur **after** the workflow is published/active (not
  retroactive).
- Most triggers fire **once per qualifying event**; rapid repeat events can cause duplicate
  runs. Use in-workflow conditions, cooldowns, or the workflow's **Allow Re-Entry** setting to
  control re-enrollment.
- Multiple filters on a single trigger generally combine with **AND** logic unless the article
  states otherwise.

---

# Contact

#### Birthday Reminder
- **Purpose:** Sends automated birthday greetings/offers based on a contact's stored
  date-of-birth field.
- **Fires when:** Runs daily (default 8 AM, account timezone), scanning contacts; fires when a
  contact's birthday matches the current date or the configured offset.
- **Filters & fields:** `Before Number of Days`, `After Number of Days`, `Day Is`, `Month Is`.
- **Gotchas:** Only fires for contacts with a valid birthdate (empty/malformed skipped).
  Default fire time is fixed at 8 AM account-time — shift effective send time via filters +
  in-workflow delays, not the trigger time directly.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002670-workflow-trigger-birthday-reminder

#### Contact Changed
- **Purpose:** Runs a workflow whenever a contact's details are updated (tags, custom fields,
  assigned user, DND, contact type).
- **Fires when:** A tracked change occurs — Tags Added/Removed, Contact Type Changed, Custom
  Field updates, Assigned User change, or DND status change.
- **Filters & fields:** `Custom Field`, `Tags`, `DND`.
- **Gotchas:** Detects new/updated values but does **not** track removed values directly (use
  conditional logic for tag-removal cases). Can fire repeatedly on every tracked change —
  mitigate with conditions/time delays.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002477-workflow-trigger-contact-changed

#### Contact Created
- **Purpose:** Starts a workflow whenever a new contact is added to the CRM (welcome sequences,
  lead assignment).
- **Fires when:** Contact added manually, via form, via API, or via integration.
- **Filters & fields:** `Tag` (operators: `Equals to`, `Not equals to`, `Any of`, `None of`;
  multiple Tag filters combine with AND), `Custom Fields`.
- **Gotchas:** **Bulk imports do NOT trigger it** (intentional). A re-added contact detected as
  a duplicate and merged won't re-trigger. Fires once per unique creation event.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002486-workflow-trigger-contact-created

#### Contact DND
- **Purpose:** Runs a workflow when a contact's Do Not Disturb status changes.
- **Fires when:** A contact's DND status changes, regardless of cause (workflow-, user-, or
  contact-initiated).
- **Filters & fields:** `DND Direction` (Inbound/Outbound); `DND Flag` (`Disabled DND for All
  Channels`, `Disabled DND for Specific Channels`, `Enabled DND for All Channels`, `Enabled
  DND for Specific Channels`); `Specific Channels` (SMS, Email, Phone Calls, Google My Business
  Messages, Facebook Messages); Tag filters (`Equals to`/`Not equals to`/`Any of`/`None of`).
- **Gotchas:** `Specific Channels` appears only after choosing a "Specific Channels" `DND Flag`
  option. Inbound DND applies only to Calls and SMS. Multiple Tag filters use AND.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002673-workflow-trigger-contact-dnd

#### Contact Tag
- **Purpose:** Automates workflows when a tag is added to or removed from a contact
  (segmentation).
- **Fires when:** After a tag add/remove is actually applied (and only after the workflow is
  active).
- **Filters & fields:** `Trigger Type` = `Added` or `Removed`; Tag selection (existing tags or
  `+ Add New Tag`).
- **Gotchas:** Not retroactive. All workflows sharing the same tag trigger fire simultaneously
  — avoid duplicate tags to prevent overlaps.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002482-workflow-trigger-contact-tag

#### Custom Date Reminder
- **Purpose:** Automates reminders based on a custom date field (anniversaries, renewals,
  policy/appointment dates).
- **Fires when:** Before, on, or after a selected custom date field value.
- **Filters & fields:** `After Number of Days`, `Before Number of Days`, `Has Tag`, `Day Is`,
  `Month Is`, `Match on Year Along with Day and Month`. Selectable date field is account-
  specific (examples: Birthday, Policy Expiry Date, Policy Purchase Date, Proposed Appt Time).
- **Gotchas:** Won't activate for contacts with no value in the chosen field. Available date
  fields depend on workflow type (Contact/Custom Object/Company). Multiple date reminders need
  separate workflows.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002674-workflow-trigger-custom-date-remimder

#### Note Added
- **Purpose:** Runs a workflow when a new note is attached to a contact (notifications,
  tagging, task creation).
- **Fires when:** A new note is added to a contact.
- **Filters & fields:** `Has Tag`, `Doesn't Have Tag`.
- **Gotchas:** Fires once per note added (rapid notes can cause redundant runs). Deleting a
  note does **not** trigger. No content/keyword filtering at the trigger — only tag filters.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003248-workflow-trigger-note-added

#### Note Changed
- **Purpose:** Runs a workflow when an existing note on a contact is modified.
- **Fires when:** An existing note is edited (distinct from Note Added).
- **Filters & fields:** `Has Tag`, `Doesn't Have Tag`.
- **Gotchas:** Fires only on modification, not creation; deleting a note does not trigger.
  Tag-based filters only — no content filtering.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003249-workflow-trigger-note-changed

#### Task Added
- **Purpose:** Automates actions when a new task is created on a contact (notify assigned user,
  follow-ups).
- **Fires when:** A new task is added to a contact's record.
- **Filters & fields:** `Assigned User` (optional; supports multiple users).
- **Gotchas:** No mandatory filter fields; no other documented constraints.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003260-workflow-trigger-task-added

#### Task Reminder
- **Purpose:** Automates actions before/after a task's due date.
- **Fires when:** A set number of days before or after a task's due date.
- **Filters & fields:** `Before no. of days`, `After no. of days`.
- **Gotchas:** Requires a task with a due date. Deleted tasks won't fire; completed tasks still
  fire if conditions match. Changing the due date auto-recalculates reminder timing. The
  trigger itself does not notify users — add notification actions.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003261-workflow-trigger-task-reminder

#### Task Completed
- **Purpose:** Automates follow-up actions when a task is marked complete.
- **Fires when:** A task assigned to a user is marked completed.
- **Filters & fields:** `Assigned User`, `Business Niche`, `Description` (all optional).
- **Gotchas:** Filters optional; no advanced conditional logic documented. Note: two help
  articles exist for this trigger (`155000003495` and `155000001166`); fields above are from
  `155000003495`.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003495-workflow-trigger-task-completed

#### Contact Engagement Score
- **Purpose:** Enrolls contacts based on engagement score (and optional attributes) for
  follow-up/segmentation.
- **Fires when:** A contact matches the specified engagement-score threshold plus any optional
  attribute filters.
- **Filters & fields:** `Score` (**mandatory**), `Business Niche` (optional). Operators:
  `Equals to`, `Greater than`, `Greater than or Equal to`, `Less than`, `Less than or Equal
  to`, `Is empty`, `Is not empty`, `Contains Phrase`, `Does not contain Phrase`.
- **Gotchas:** `Score` is mandatory — can't configure on `Business Niche` alone.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003496-workflow-trigger-contact-engagement-score

---

# Events

#### Inbound Webhook  ★ (advanced — see full webhook section below)
- **Purpose:** Starts a workflow when an external system POSTs/GETs/PUTs data to a unique
  HighLevel webhook URL — the integration entry point for Zapier, Make, payment processors,
  custom APIs.
- **Fires when:** A POST / GET / PUT request hits the unique Webhook URL generated for that
  trigger.
- **Filters & fields:** Unique auto-generated Webhook URL; sample-request capture +
  field-mapping (Mapping Reference) of incoming JSON to workflow fields/custom values.
- **Gotchas:** See the dedicated **Inbound Webhook (deep dive)** section below for payload
  rules, mapping, and auth model.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003147-workflow-trigger-inbound-webhook
  (premium variant: https://help.gohighlevel.com/support/solutions/articles/48001237383-how-to-use-the-inbound-webhook-workflow-premium-trigger)

#### Scheduler
- **Purpose:** A **contactless** trigger that starts a workflow on a defined schedule (no
  contact enrollment) — daily summaries, syncs, webhook pings.
- **Fires when:** At the scheduled times, while published. Missed runs are **not** backfilled.
- **Filters & fields:** Interval — Custom (nth weekday + times), Daily, Weekly (days + time),
  Monthly (day 1–31 or "Last"), Every N days, one-off date/time, or **cron expression**. Plus
  `Skip Weekends`, `Stop On` (final date/time), and account `Timezone`.
- **Gotchas:** Contactless — steps needing a contact are skipped. Cron expressions that run
  more than once per hour are not permitted. Best paired with webhooks, Google Sheets, Slack,
  internal notifications (not contact SMS/email).
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000006653-workflow-trigger-scheduler

#### Call Details
- **Purpose:** Starts a workflow when call-related info updates (status, direction, numbers,
  number pools, custom dispositions).
- **Fires when:** Only when the selected call details match the conditions — not for every
  call. Can fire multiple times across separate qualifying calls.
- **Filters & fields:** Call Direction (incoming/outgoing/both), Call Status (no answer,
  voicemail, busy, completed, etc.), In Number Pool, In Phone Number, Custom Disposition.
- **Gotchas:** Filters use AND logic. Pair with **Call Connect** (agent must press a key before
  a call is marked "Completed") for accurate connected-call triggering. Related: "Call Status"
  trigger article `155000002552`.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/48001212511-workflow-trigger-call-details

#### Email Events
- **Purpose:** Activates a workflow when a specific email event occurs, automating responses to
  email interactions.
- **Fires when:** Recipient triggers a selected event: **Opened, Clicked, Bounced,
  Unsubscribed, Complained (Spam)**.
- **Filters & fields:** Trigger Name; Event filter (one or multiple of the above); "In
  Workflow" filter to restrict to specific workflows.
- **Gotchas:** Per the article the trigger supports **opened, clicked, bounced, unsubscribed**
  (and "Complained (Spam)") — a **"delivered" event is NOT documented as supported**
  (**UNVERIFIED**; do not add a `delivered` value without live confirmation). Cannot build
  "unopened email" reminders alone — needs separate logic.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002678-workflow-trigger-email-events

#### Customer Replied
- **Purpose:** Starts a workflow when a contact replies to a message across allowed channels.
- **Fires when:** A contact replies to a message.
- **Filters & fields:** `Contains Phrase`, `Exact Match Phrase`, `Has Tag`, `Doesn't Have Tag`,
  `Intent Type` (NLP categorization), `Replied to Workflow`, `Reply Channel` (SMS, email,
  social messaging, chat, or All-in-One Chat). With `Reply Channel = All-in-One Chat`,
  sub-filters appear: `Chat Type is` (Chat Widget or Live Chat) + specific widget.
- **Gotchas:** Distinguishing Chat Widget vs Live Chat replies requires separate workflows.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002677-workflow-trigger-customer-replied

#### Inbound Email
- **Purpose:** Automates actions when a new email is received on your mailboxes, including
  **cold emails from brand-new senders** not yet in the CRM.
- **Fires when:** An inbound email is received (cold/unknown, warm/existing, optionally
  replies). By default fires for all replies in a thread; "Trigger Only for New Email
  Conversations" limits to initial messages.
- **Filters & fields:** `Email Sent To/Mailbox`, `From`, `CC`, `Subject`, `Body` (plain text),
  `Has Attachments`, `Replied to Workflow`, `Contact Tag`. Operators include Equals / Is any of
  / Contains / Does not contain / Has tag / Does not have tag.
- **Gotchas:** Capturing **cold** inbound email requires an LC Email or Mailgun **dedicated
  domain**; two-way sync (Gmail/Outlook) and shared domains only capture existing contacts.
  Each sub-account needs a unique dedicated subdomain. Filters can overlap with Customer
  Replied — review to avoid conflicts.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000007650-workflow-trigger-inbound-email

#### Conversation AI Trigger
- **Purpose:** Lets the Conversation AI bot launch a selected workflow when a defined condition
  emerges mid-conversation (e.g. customer wants to book/subscribe). Configured **inside the
  Conversation AI bot**, not the standard "Add Trigger" panel.
- **Fires when:** The AI detects that the conversation matches the natural-language trigger
  condition you described.
- **Filters & fields:** `Action Name`; `Select a Published Workflow` (dropdown); `When to
  Trigger a Workflow` (descriptive condition the AI matches).
- **Gotchas:** Do **not** point this at a workflow already published with the same trigger in
  Workflow Automation — it executes twice. AI prioritization decides order when actions share
  conditions.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000004098-trigger-a-workflow-within-conversation-ai

#### Custom Trigger
- **Purpose:** Generic/custom event entry point for non-standard use cases. In practice the
  GHL UI's "custom" inbound path maps to the **Inbound Webhook** trigger (see that section and
  the deep dive below).
- **Fires when:** When the external/custom event is delivered to its webhook URL.
- **Filters & fields:** As per Inbound Webhook (unique URL + payload mapping).
- **Gotchas:** Validation rules, rate limits, and payload-size restrictions are **not**
  documented (**UNVERIFIED**).
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003147-workflow-trigger-inbound-webhook

#### Form Submitted
- **Purpose:** Activates when a specified HighLevel form is submitted (data collection,
  notifications, follow-up tasks).
- **Fires when:** Each time the form is submitted.
- **Filters & fields:** `Form Is` (select the specific form); trigger/workflow name. Form data
  available via merge tags (e.g. `{{contact.name}}`).
- **Gotchas:** Fires on **every** submission — repeated submissions cause repeated actions; use
  conditions/cooldowns. Works with CRM-built forms; external forms need an integration/webhook.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002550-workflow-trigger-form-submitted

#### Survey Submitted
- **Purpose:** Initiates a workflow when a contact submits a survey (follow-up, tagging, lead
  qualification).
- **Fires when:** When a contact submits a survey.
- **Filters & fields:** `Survey is` (specific survey or blank = any; not required);
  `Disqualified` (is true / is false; not required); descriptive trigger name (required).
- **Gotchas:** The trigger does **not** evaluate answer content — branch on custom fields/tags
  applied by the survey instead.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003259-workflow-trigger-survey-submitted

#### Trigger Link Clicked
- **Purpose:** Starts a workflow when a contact clicks a specified trigger link (in email, SMS,
  etc.) for engagement/segmentation.
- **Fires when:** When a contact clicks the designated trigger link.
- **Filters & fields:** `Trigger link` (mandatory — select from dropdown); Workflow Trigger
  Name (required).
- **Gotchas:** Only the exact selected link initiates the workflow. Retry/rate-limit/multi-link
  behavior **UNVERIFIED**.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003263-workflow-trigger-trigger-link-clicked

#### Facebook Lead Form Submitted
- **Purpose:** Initiates a workflow when a lead submits a Facebook instant form via a connected
  Page's Lead Ad (automatic lead capture).
- **Fires when:** In real time when a lead submits a form through your connected Facebook Page's
  Lead Ad.
- **Filters & fields:** `Page Is` (connected Page); `Form Is` (specific lead form, after a Page
  is chosen). Prerequisite: Facebook Form Fields Mapping under Settings > Integrations.
- **Gotchas:** No filters = fires across **all** connected pages/forms. Each filter supports
  only **one** form — use separate triggers for multiple forms. Field mapping is critical or
  name/email/phone may not sync.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003095-workflow-trigger-facebook-lead-form-submitted

#### TikTok Form Submitted
- **Purpose:** Starts a workflow when a TikTok Lead Ads form is submitted (lead capture,
  follow-up).
- **Fires when:** When someone submits a TikTok form; can narrow to a specific form.
- **Filters & fields:** Workflow Trigger Name; `In Form` (**mandatory** — which TikTok form).
- **Gotchas:** Requires TikTok Lead Ads integration. Other limitations not explicitly listed
  (**UNVERIFIED**).
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003262-workflow-trigger-tiktok-form-submit

#### Video Tracking
- **Purpose:** Initiates a workflow when a contact watches a tracked video up to a specified
  percentage (engagement-based follow-ups).
- **Fires when:** The viewer closes/completes the video. With a percentage set, fires when
  watched amount meets the operator/threshold; without one, fires on close/complete regardless.
- **Filters & fields:** `Funnel`, `Video`, `Video Duration (%)` (e.g. 25/50/75/100) — all
  optional. Operators include "Greater than or Equal to".
- **Gotchas:** Viewer must already be a CRM contact. Video must be encoded to appear in the
  Video filter. Disable the progress bar in video settings for accurate tracking.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003142-workflow-trigger-video-tracking

#### Number Validation
- **Purpose:** Automates workflows based on the result of phone-number validation (route/clean
  landline/invalid numbers before spending on SMS).
- **Fires when:** A contact is created and validation runs against the contact's number. Only
  fires during this initial contact-creation validation.
- **Filters & fields:** `Number is` (validation status). Not mandatory.
- **Gotchas:** Number validation must be enabled at the location level (Agency → Phone
  integration). Works off the validation feature's result, **not** Twilio/messaging error
  codes.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003163-workflow-trigger-number-validation

#### Messaging Error (SMS) — "Messaging Error Code - SMS"
- **Purpose:** Starts a workflow when an SMS ends undelivered with a specific carrier error
  code (react to failures, clean lists).
- **Fires when:** An SMS reaches an undelivered state and returns a selected error code.
- **Filters & fields:** `Trigger Name`; `Filters` selecting from a predefined error-code list.
  Documented codes include 30003 (Unreachable), 30004 (DND/blocked), 30005 (User
  Inactive/Invalid), 30006 (Landline/SMS-incapable), 30007 (Carrier Violation), 30023 (Daily
  Cap), 30032 (Toll-Free Not Verified), 30034 (A2P Registration Pending), plus others.
- **Gotchas:** Fires only for the **selected** codes — not all SMS failures universally.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003201-workflow-trigger-messaging-error-code-sms

#### LinkedIn Lead Form Submitted
- **Purpose:** Enrolls a contact into a workflow after they submit a connected LinkedIn Lead
  Gen form (instant follow-up, routing, opportunity creation).
- **Fires when:** A contact submits a connected LinkedIn Lead Gen form.
- **Filters & fields:** `Page` (optional — scope to a LinkedIn Page). Mapped custom fields can
  be filtered. Operators: Is (Exact Match), Contains Phrase, Does Not Contain Phrase, Is Empty,
  Is Not Empty. Multiple filters = AND.
- **Gotchas:** Cannot filter directly by a specific Lead Gen form — scope by Page or mapped
  custom fields. Re-submission behavior depends on Allow Re-entry. Allow a brief sync delay.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003497-workflow-trigger-linkedin-lead-form-submitted

#### Funnel/Website Page View
- **Purpose:** Automates a workflow when a contact visits a specified funnel/website page
  (behavior-based follow-ups, e.g. cart abandonment).
- **Fires when:** A contact visits the specified funnel/website page.
- **Filters & fields:** `Funnel/Website` (**mandatory**), `Page`, `Page Path`, `UTM Campaign`,
  `UTM Source`, `UTM Medium`, `UTM Content`. Operators: Is, Is any of, Is none of, Is empty, Is
  not empty.
- **Gotchas:** Only Funnel/Website is required. The visitor's contact details must exist/be
  associated with the session (ties the pageview to a known contact).
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003498-workflow-trigger-funnel-website-page-view

#### Quiz Submitted
- **Purpose:** Fires when a contact submits a published quiz (scored segmentation, personalized
  feedback, task assignment).
- **Fires when:** Immediately upon quiz completion/submission (published quizzes only).
- **Filters & fields:** `Quiz Name` (specific / Any / Is Not), `Overall Score` (e.g. greater
  than 80, or Between with bounds), `Category Score` (per-section), `Custom Field` (quiz score
  fields).
- **Gotchas:** Only published quizzes trigger it. System blocks invalid score ranges (min >
  max). AND/OR logic for combined filters not explicitly stated.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000004437-workflow-trigger-quiz-submitted

#### New Review (Review Received)
- **Purpose:** Automates responses when a new Google or Facebook review arrives (thank 5-star,
  escalate 1–2 star).
- **Fires when:** A new review is received from Facebook or Google.
- **Filters & fields:** `Review SPAM` (Yes/No), `Review Source` (Google or Facebook), `Review
  Rating` (1–5 stars). Review details can be passed to actions including a webhook.
- **Gotchas:** **Contactless** — reviews are not linked to a specific contact, so
  contact-dependent personalization has no contact to act on.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003873-how-to-setup-workflow-triggers-for-google-and-facebook-reviews

#### Prospect Generated
- **Purpose:** Automates actions when a new prospect is created via the Prospecting Tool (lead
  organization, pipeline assignment, outreach).
- **Fires when:** A new prospect is generated via In-App (manual), Widget (embedded), or
  Prospect AI (automatic).
- **Filters & fields:** `Prospect Source` (In-App / Widget / Prospect AI), `Conversion Rate`.
- **Gotchas:** Specific conversion-rate thresholds/field limits not documented. Requires the
  Prospecting Tool.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000004634-workflow-trigger-for-new-prospects-in-the-prospecting-tool

#### Click-to-WhatsApp Ads (Click to WhatsApp Ads & Facebook Page CTA)
- **Purpose:** Launches a workflow when someone reaches out via a Meta Click-to-WhatsApp ad or
  the WhatsApp button on a Facebook Page (instant lead engagement).
- **Fires when:** A customer clicks the ad/CTA and sends an initial WhatsApp message; HighLevel
  opens a conversation and launches the attached workflow. Only messages from Android/iOS
  devices trigger it.
- **Filters & fields:** `Ad ID`, `Post ID`, `Ad/Post URL`, `Headline`, `Source-Type`. Ad ID &
  Campaign names are passed into custom fields.
- **Gotchas:** Free entry-point conversation requires you to respond within 24 hours
  (responding opens ~72 hours of free messaging). The free entry-point conversation closes
  other open conversations and blocks new ones until it expires.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000005602-workflow-trigger-click-to-whatsapp-ads-facebook-page-cta

#### External Tracking Event
- **Purpose:** Connects external-website activity to HighLevel via a tracking script — fires on
  external pageviews and auto-captured third-party form submissions.
- **Fires when:** Two trigger points — **Page View** (visitor lands on a page carrying the
  tracking script, even anonymously) and **Form Submission** (a detected external form is
  submitted).
- **Filters & fields:** `Domain`, `Page path`, `External form name`, `UTM parameters`.
  Auto-detects supported forms (Gravity Forms, WPForms, custom HTML forms).
- **Gotchas:** Only DOM-based forms with valid `<form>` elements and named fields are
  supported — iframe/popup widgets without real form elements are **not** detected. Include an
  email field for best results. Unmapped fields are stored but require manual mapping before
  use.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000006092-tracking-external-forms-with-gohighlevel

---

# Appointments

#### Appointment Status
- **Purpose:** Automates workflows when an appointment is scheduled or its status changes
  (reminders, follow-ups, internal notifications).
- **Fires when:** An appointment's status updates to match the configured status filter(s).
  Rescheduled appointments are treated as **new entries**.
- **Filters & fields:** `Filter By Appointment Status` (New, Confirmed, Cancelled, Showed,
  No-show, Invalid); `Filter By Event Type` (Any, Normal, Recurring); `In Calendar` / `In
  Calendar Group` / `Only for Grouped Calendar` (Yes/No); `Filter By Tag`; `Modified By` (API,
  Customer, User, Workflow); `Workflow Enrollment` (Contact only [default], Contact and Guests,
  Guests only).
- **Gotchas:** Rescheduled = new entry. With "Contact and Guests," the workflow runs
  independently per participant. Filters combine with AND/OR logic.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002619-workflow-trigger-appointment-status

#### Customer Booked Appointment
- **Purpose:** Automates actions when a customer **self-books** via a booking link/online
  scheduler, without team intervention.
- **Fires when:** A customer books through a booking link/online scheduler. **Regular
  appointments only — not recurring.**
- **Filters & fields:** `Has Tag`; `In Calendar` / `In Calendar Group`; `Workflow Enrollment`
  (Contact only [default], Contact and Guests, Guests only); `Trigger Name`.
- **Gotchas:** Manually/staff-booked appointments do **not** fire this (use Appointment Status
  for those). Guests added after booking are not enrolled. No recurring support.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002675-workflow-trigger-customer-booked-appointment

#### Service Booking (Services v2)
- **Purpose:** Automates workflows at the **booking level** whenever a Service Booking (which
  may bundle multiple services/appointments in one checkout) is created or updated. Runs once
  per booking, not per appointment.
- **Fires when:** A new Service Booking is created via a Booking Page (self-booking) or by a
  User (staff), or its status updates.
- **Filters & fields:** `Appointment Status` (Unconfirmed, Confirmed, Showed, No Show,
  Cancelled, Invalid); `Created By` / `Modified By`; `Has Tag`; `In Service` / `In Service
  Category` / `In Service Location`.
- **Gotchas:** Only visible if **Services (v2)** is enabled. The "Order Submitted" trigger does
  not fire for service-booking orders unless you add an "Order Source = Calendar" filter. Book
  Appointment / Conversation AI Booking Bot / Eliza Booking actions are not supported within
  this trigger.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000006140-workflow-trigger-service-booking-services-v2-

#### Rental Booking
- **Purpose:** Automates actions when a rental reservation is booked (properties, vehicles,
  equipment) via HighLevel Rentals — confirmations, reminders, pre-arrival/check-in/post-
  checkout messaging.
- **Fires when:** A rental reservation is created, rescheduled, or cancelled. Rental booking
  statuses include **Unconfirmed** (received, not confirmed) and **Booked** (confirmed,
  scheduled, not yet started).
- **Filters & fields:** **PARTIALLY UNVERIFIED** — no dedicated trigger article exists; the
  exact filter/field set is not officially published. Expected to scope by status/tags/location
  similar to Service Booking, but **do not assume** it shares the Service Booking schema.
  Requires the Rentals feature enabled in the sub-account.
- **Gotchas:** No standalone trigger documentation found; only the master list confirms it. Set
  up via Automation → + Add New Trigger → "Rental Booking".
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000006624-creating-a-booking
  (booking statuses) and master list `155000002292` (trigger existence). Dedicated trigger doc:
  none found.

---

# Opportunities

#### Opportunity Status Changed
- **Purpose:** Automates processes when an opportunity's status changes (e.g. Open → Won/Lost).
- **Fires when:** Each time an opportunity's status changes and matches filters. Fires on
  **every** status change.
- **Filters & fields:** `Assigned To`; `Tag` (formerly "Has Tag"; operators `Equals to` /
  `Not equals to` / `Any of` / `None of`) and a `Doesn't Have Tag` variant; `In Pipeline`;
  `Pipeline Stage`; `Lead Value` (min/max); `Moved From Status`; `Moved To Status`; `Lost
  Reason`. Status values referenced: Open, Won, Lost (Closed Won, Reopened, Negotiation appear
  as examples; full enumerated list **UNVERIFIED**).
- **Gotchas:** Rapid successive status changes fire each time — the docs recommend
  conditions/cooldowns to avoid duplicate runs.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003252-workflow-trigger-opportunity-status-changed

#### Opportunity Created
- **Purpose:** Automates workflows when a new opportunity is created.
- **Fires when:** A new opportunity is created.
- **Filters & fields:** `Assigned To`; `Has Tag` (`Equals to` / `Not equals to` / `Any of` /
  `None of`); `In Pipeline`; `Lead Value`; `Lost Reason`; `Status`. General operators: Equals
  to, Greater than, Less than, Contains, Is Empty, Is Not Empty. Status examples: "New",
  "Open" (full set **UNVERIFIED**).
- **Gotchas:** Fires only on creation, not later edits (use Opportunity Changed for those).
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000003499-workflow-trigger-opportunity-created

#### Opportunity Changed
- **Purpose:** Broader than Status Changed — fires whenever an opportunity record is updated
  (lead value, stage, reassignment, custom fields).
- **Fires when:** Any tracked opportunity field changes (not just status).
- **Filters & fields (per-field operators):** `Assigned To` (Has Changed / Has Changed To /
  Equals); `Tag`; `In Pipeline` (Has Changed / Has Changed To / Equals); `Lead Value` (detects
  increase/decrease); `Lost Reason` (Has Changed / Has Changed To / Equals); `Status` (Is / Is
  Not / Has Changed / Has Changed To); Custom fields — Checkbox (Added / Removed / Equals),
  Radio/Dropdown single/multi (Has Changed / Has Changed To / Equals), Date (Has Changed / Has
  Changed To / Equals).
- **Gotchas:** Existing "Opportunity Changed" workflows keep prior behavior and are **not**
  affected by newer operators/date-field support unless manually re-saved.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000000886-workflow-trigger-opportunity-changed

#### Pipeline Stage Changed
- **Purpose:** Automates actions when an opportunity moves between pipeline stages.
- **Fires when:** Real-time stage transitions — including manual moves and regressions to an
  earlier stage — when filters are met.
- **Filters & fields:** `Assigned To`; `Tag`; `In Pipeline`; `Lead Value`; `Pipeline Stage`
  (the stage moved to); `Status` (Open, Won, Lost, Abandoned); `Lost Reason`.
- **Gotchas:** Real-time only — historical/retroactive movements aren't tracked. Operates
  independently from other opportunity triggers (can fire alongside them).
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002493-workflow-trigger-pipeline-stage-changed

#### Stale Opportunities
- **Purpose:** Fires when an opportunity sits inactive in a designated stage too long, for
  proactive re-engagement.
- **Fires when:** An opportunity has been "in the same stage for a set period without any
  progress or updates." Calculates staleness only after the trigger is activated (not
  retroactively). Moving the opportunity to a new stage or updating it **resets** the timer.
- **Filters & fields:** `Duration in Days` (days before marked stale, e.g. 2–10 by sales
  cycle), `In Pipeline`, `Pipeline Stage`. (Additional status/assigned-user filters not
  documented as trigger filters.)
- **Gotchas:** Not retroactive on historical data. Timer resets on any update/stage move.
- **Source:** https://help.gohighlevel.com/support/solutions/articles/155000002492-workflow-trigger-stale-opportunities

---

# Deep Dive: Inbound Webhook Trigger (most important for advanced users)

The single most important trigger for integrations. It exposes a unique URL that turns any
external HTTP POST/GET/PUT into a workflow enrollment, mapping incoming JSON into contact
fields and custom values.

**Sources:**
[Workflow Trigger - Inbound Webhook](https://help.gohighlevel.com/support/solutions/articles/155000003147-workflow-trigger-inbound-webhook)
and
[Inbound Webhook Premium Trigger](https://help.gohighlevel.com/support/solutions/articles/48001237383-how-to-use-the-inbound-webhook-workflow-premium-trigger)

### URL & auth model
- A **unique Webhook URL** is auto-generated per trigger. Copy it into your external app.
- **Auth:** the docs describe **no API-key/header/signature requirement** — the unique,
  hard-to-guess URL **is** the security boundary. If the URL is compromised, **delete the
  trigger and create a new one** to regenerate a different URL/ID. (Inbound auth model is
  effectively "secret URL only" — **no documented HMAC/signature verification**, treat as
  UNVERIFIED beyond the secret-URL model.)
- **Supported methods:** **POST, GET, or PUT.**

### Payload model & rules
- Only **JSON objects** are supported as the data format.
- **Key naming:** keys must be a **single string with no spaces** — use **CamelCase or
  snake_case** (no space-separated key names) or they won't compile into mappable fields.
- **Arrays:** you **can send** arrays in the request, but they are **not supported in custom
  values** and **cannot be used inside actions**.
- **Mandatory contact identifier:** providing an **Email or Phone** in the payload is
  **mandatory** when the workflow creates/updates a contact (the workflow needs contact info).
  - **Contactless exception:** the workflow can run without a contact identifier **if** you
    remove the Create/Update Contact action and use only contact-independent actions (Custom
    Webhook, Google Sheets, Slack, ChatGPT, internal tools).

Example payload (from the docs):
```json
{
  "customer_id": "CUST_001",
  "amount": 100,
  "currency": "USD",
  "status": "successful"
}
```

### Mapping incoming JSON → contact fields (the workflow)
1. **Copy the webhook URL** and send a **test request** (POST/GET/PUT) from your external app
   or an API client (e.g. Postman) with sample data.
2. Once the test is received, **select the sample data** from the received requests; copy the
   request's **unique ID** and locate the corresponding **Mapping Reference**.
3. **Map** incoming JSON fields to contact attributes / workflow custom values. Mapped values
   then plug into later actions as dynamic references (email, SMS, If/Else conditions, etc.).
- **If the payload structure changes**, you must **re-select the Mapping Reference** inside the
  Inbound Webhook Trigger setup so downstream actions reference the right fields.

### Gotchas
- Spaces in JSON keys break field mapping — enforce CamelCase/snake_case at the sender.
- Arrays are accepted on the wire but unusable in custom values/actions — flatten arrays before
  sending if you need their contents.
- The Mapping Reference is tied to a captured sample — schema drift requires re-capture +
  re-map.
- Rate limits, payload-size limits, and inbound-signature verification are **not documented**
  (**UNVERIFIED**).

---

# Deep Dive: Custom Webhook (outbound action — contrast with the inbound trigger)

> Note: in HighLevel, "Custom Webhook" is an **outbound workflow ACTION** (it sends an HTTP
> request to an external API), distinct from the **inbound** webhook **trigger** above.
> Documented here because advanced users conflate the two and because it shares the integration
> surface.

**Source:**
[Workflow Action - Custom Webhook](https://help.gohighlevel.com/support/solutions/articles/155000003305-workflow-action-custom-webhook)

- **Purpose:** Sends an HTTP request (with headers, params, body, and dynamic
  `{{...}}` values) to an external API.
- **URL model:** Supports variable insertion in paths, e.g.
  `https://api.example.com/contacts/{{contact.id}}`; `{{contact.email}}` etc. populate from the
  workflow record.
- **Methods:** GET (bodies ignored, use query params), POST (create), PUT (update, ID in path),
  DELETE (remove, ID in path).
- **Auth options:**
  - **Bearer Token** — `Authorization: Bearer {{...}}`.
  - **API Key** — usually a custom header (e.g. `X-API-Key: {{...}}`); query string only if the
    provider mandates it.
  - **Basic Auth** — username/password; HighLevel builds the `Authorization: Basic ...` header.
  - **OAuth2** — configure token in Global Workflow Settings → OAuth2/Manage Tokens, then select
    in the action (recommended where tokens auto-rotate).
  - **No auth + Custom Headers** — choose "No auth" then add bespoke headers (e.g.
    `X-Signature: <secret>`).
- **Body/payload:** Flat or nested JSON; arrays/nested objects supported; Content-Type
  `application/json` or `application/x-www-form-urlencoded`. Two UI modes: **CUSTOM** (raw JSON
  editor) or **POST** (key/value pairs).
- **Response:** "Save response from this Webhook" captures the response (mainly for
  troubleshooting); exact response-to-variable mapping details are **not** fully documented.
- **Gotchas:** No static IP allowlist — use header-based auth. 401/403 = bad credentials/auth
  type/expired token; 400/422 = mismatched Content-Type / missing fields / wrong types. Choose
  **CUSTOM** for JSON payloads and non-POST methods. Keep secrets in headers, not query
  strings.

---

# Verification summary

- **~45 triggers documented** across Contact (12), Events (22), Appointments (4),
  Opportunities (5), each with a dedicated `help.gohighlevel.com` source except where noted.
- **UNVERIFIED items (flagged inline, not fabricated):**
  - **Email Events "delivered"** event — not listed as supported in the official article; do
    not rely on a `delivered` value without live confirmation.
  - **Rental Booking** filter/field schema — no dedicated trigger article; only booking
    statuses (Unconfirmed/Booked) and trigger existence are officially confirmed.
  - **Opportunity status value enumerations** — only a partial set is officially published
    (clean confirmed set: Open / Won / Lost / Abandoned from Pipeline Stage Changed). Other
    values (Closed Won, Reopened, Negotiation) appear only as examples.
  - **Inbound Webhook** — no documented HMAC/signature verification (security = secret URL);
    rate limits and payload-size limits undocumented.
  - **Trigger Link Clicked / TikTok / Custom Trigger** — some edge-case behaviors not
    explicitly documented.
