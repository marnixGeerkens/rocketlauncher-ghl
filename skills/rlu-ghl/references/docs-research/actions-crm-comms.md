> Sources researched 2026-06-21; grounded in official HighLevel docs where cited.

# GoHighLevel Workflow Actions — CRM & Communication Reference

Developer reference for HighLevel (LeadConnector) **workflow actions**: what each action does and how to fill its configuration fields. Field names are quoted verbatim from official `help.gohighlevel.com` articles. Where a field/behavior is not in the official article, it is marked **(not documented)** or **UNVERIFIED** — never invented.

Master list: https://help.gohighlevel.com/support/solutions/articles/155000002294-what-are-workflow-actions-complete-list-

**Merge-field / custom-value note:** most text-input action fields accept dynamic values via the `{}` (custom value) picker and the trigger-link icon, e.g. `{{contact.first_name}}`, `{{appointment.start_time}}`, `{{inboundWebhookRequest.<param>}}`. Support is called out per action below where the official article states it.

---

## Contact Actions

### Create Contact / Update Contact
- **Purpose:** Creates a new contact, or updates the existing record if a duplicate is detected (effectively create-or-update). Most often paired with Inbound Webhook / Marketplace-app triggers.
- **Fields:** **Action Name**; **Standard Fields** (First Name, Last Name, Email, Phone, Address); **Custom Fields** (any account-specific field).
- **Duplicate handling:** matches on **email or phone** to update rather than duplicate.
- **Merge fields:** not documented in the official article — UNVERIFIED.
- **Gotchas:** behavior is geared toward webhook/app entry points.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000002685-workflow-action-create-contact

### Update Contact Field
- **Purpose:** Writes new values to (or clears) standard/custom contact fields at the point the workflow runs.
- **Fields:** **Action Name**; **Action type** = "Clear the existing information" or "Update the information"; **Field selector** (City, Country, Phone, any custom field); **Add field** (multiple fields per action); **Publish** toggle.
- **Merge fields:** Yes — **Dynamic Values** resolve at runtime per contact (from earlier step outputs or stored fields).
- **Gotchas:** referencing a non-existent field may **fail silently**; ensure the field exists first.
- Sources: https://help.gohighlevel.com/support/solutions/articles/155000002688-workflow-action-update-contact-field ; https://help.gohighlevel.com/support/solutions/articles/48001214441-workflow-action-update-contact-field

### Find Contact
- **Purpose:** Pulls a contact into the workflow by search criteria and branches on the result.
- **Fields:** **Action Name**; **Search criteria** (standard + custom fields, incl. external-reference fields like "Stripe Customer ID"); **"Include additional emails or phone numbers"** checkbox.
- **Branching:** **Contact Found** / **Contact Not Found** paths. Multiple criteria use **AND** logic (all must match).
- **Merge fields:** Yes — criteria can be populated dynamically (e.g. webhook `queryParams`).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000002686-workflow-action-find-contact

### Add Contact Tag
- **Purpose:** Adds one or more tags to the contact for segmentation/automation.
- **Fields:** **Action Name**; **Tags** (searchable multi-select; type a new name + **Add New Tag** to create inline); **Tag Mode** (three-dot menu) = **Standard** or **Dynamic** (generates tags from workflow data).
- **Merge fields:** Yes via **Dynamic** tagging mode (exact syntax not documented).
- **Gotchas:** tags are **case-sensitive** ("Facebook" ≠ "facebook"); this action only adds.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003111-workflow-action-add-contact-tag

### Remove Contact Tag
- **Purpose:** Removes selected tags, or all tags, from the contact.
- **Fields:** **Action Name**; **Tags** ("Select a tag" multi-select, mandatory unless removing all); **Remove All Tags** toggle (strips every tag; hides/disables the Tags field — mutually exclusive).
- **Merge fields:** not documented.
- **Gotchas:** no pattern-based removal; one contact per execution.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003266-workflow-action-remove-contact-tag

### Assign to User
- **Purpose:** Assigns the contact to one or more users, with single, round-robin, or weighted distribution.
- **Fields:** **Action Name**; **Select the Users**; distribution = **Single User** / **Multiple Users** (round-robin); **Split Traffic — Equally** or **— Unevenly** (weighted ratios, e.g. 5:2); **Only Apply To Unassigned Contacts** toggle; **Standard vs Dynamic** mode (Dynamic = enter user IDs / merge tags).
- **Merge fields:** Yes in Dynamic mode (user IDs via merge tags; IDs from Settings → My Staff).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003300-workflow-action-assign-to-user

### Remove Assigned User
- **Purpose:** Unassigns the current user from the contact.
- **Fields:** **Action Name** only (no user dropdown / conditions).
- **Gotchas:** assignment history preserved in logs; often paired with a follow-up Assign To User.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003268-workflow-action-remove-assigned-user

### Disable/Enable DND (DND Contact)
- **Purpose:** Enables/disables Do-Not-Disturb across all or specific channels, inbound or outbound.
- **Fields:** **Direction** (Inbound/Outbound); **Enable/Disable**; **Channels** = **Selected** (specific) or **All Channels**.
- **Gotchas:** workflow-driven changes appear as "DND Enabled/Disabled by Workflows" in logs (distinct from user/contact-initiated).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003270-workflow-action-dnd-contact

### Add Note (Add to Notes)
- **Purpose:** Inserts a note into the contact's record.
- **Fields:** **Action Name**; **Note Content** (Rich Text — bold/italic/lists/hyperlinks); **Note Title** (optional); **Note Color** (optional).
- **Merge fields:** Yes — **Custom Values** picker + **Trigger Links**.
- **Gotchas:** note title/color are **not** supported for custom-object notes (contact-based only).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003143-workflow-action-add-to-notes

### Add Task
- **Purpose:** Creates a task attached to the contact (or a contact-less task).
- **Fields:** **Title** (req); **Assign To** (req); **Due In** (req — e.g. days, or "Now"); **Description** (opt); **Due Time** (opt); **Exclude Weekends** (opt); **Due Date Preview**.
- **Merge fields:** not documented (assignment limited to user list).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003375-workflow-action-add-task

### Copy Contact (Copy Contact to Sub-Account)
- **Purpose:** Copies the contact into another sub-account.
- **Fields:** **Select an Account** (req); **Add Tags to Sub-Account** (opt); **Copy Tags** toggle; **Copy Custom Fields** toggle; **Update Contact if it Already Exists** toggle.
- **Gotchas:** **premium/billable** per execution; does **not** transfer files/documents between sub-accounts.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003272-workflow-action-copy-contact-to-sub-account

### Edit Conversation
- **Purpose:** Changes a conversation's read/archive state.
- **Fields:** **Mark as Read / Unread / None**; **Archive / Unarchive / None**.
- **Gotchas:** if both = None, no-op; no star/favorite option.
- Source: https://help.gohighlevel.com/support/solutions/articles/48001214153-workflow-action-edit-conversation

### Delete Contact
- **Purpose:** Permanently deletes the active contact and all associated data.
- **Fields:** **None** (no settings).
- **Gotchas:** place at **end** of workflow (terminates execution; later actions won't run). Restorable within **2 months**. Consider "Remove from Workflow" if you only want to stop progression.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003423-workflow-actions-delete-contact

### Modify Contact Engagement Score
- **Purpose:** Increases/decreases the contact's engagement score.
- **Fields:** **Add / Subtract** dropdown; **Points** (numeric).
- **Merge fields:** not documented. Min/max bounds not documented — UNVERIFIED.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003424-workflow-actions-modify-contact-engagement-score

### Add Contact Follower
- **Purpose:** Adds one or more users as followers of a contact for shared team visibility.
- **Fields:** **Action Name**; **Follower(s)** dropdown. (Exact labels beyond the dropdown not enumerated — partially UNVERIFIED.)
- Sources: https://help.gohighlevel.com/support/solutions/articles/155000003425-workflow-actions-add-contact-follower ; https://help.gohighlevel.com/support/solutions/articles/155000002109-workflow-adding-and-removing-followers-for-contacts

### Remove Contact Follower
- **Purpose:** Removes selected followers, or all, from a contact.
- **Fields:** **Action Name**; **Remove All Followers** toggle; or specific **Follower selection list**.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003426-workflow-actions-remove-contact-follower

### Merge Contact
- **Purpose:** Merges the enrolled record into a matching duplicate while the workflow runs.
- **Fields:** **Action Name**; **Match By** (req) = **Email** / **Phone Number** / **Email and Phone Number** (strictest).
- **Survival logic:** **newer contact merges into the older** (older record survives).
- **Gotchas (significant):** can break Goals, Wait-for-Reply, email-event waits and trigger-link tracking due to retained IDs; if the surviving contact is already in the same workflow the merged execution **terminates**; test before production.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000007464-workflow-action-merge-contact

### Email Verification
- **Purpose:** Validates a contact's email (syntax, domain, mailbox, catch-all/disposable risk) before sending. Best placed before a Send Email.
- **Branches:** **Valid** / **Risky** / **Invalid**; exposes conditional param **`isEmailVerified`** for If/Else.
- **Gotchas:** must be **enabled for the sub-account**; **skipped** if no email or contact is excluded; per-action cost is in a separate article — UNVERIFIED here.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000007749-workflow-action-email-verification

---

## Communication Actions

### Send Email  ⭐
- **Purpose:** Sends an automated email to the contact when the workflow reaches this step (confirmations, follow-ups, nurture).
- **Fields:**
  - **Action Name** (mandatory).
  - **From Name** — sender name shown to the recipient (e.g. "My Company").
  - **From Email** — sending address (e.g. "mycompany@email.com").
  - **Subject Line** — email subject.
  - **Templates** — optional pre-built template dropdown; if none chosen, compose in the body.
  - **Email Body** — composition area; supports merge fields / custom values.
  - **CC / BCC** — revealed by clicking the cc/bcc buttons.
  - **File Attachments** — attach files (confirmations, invoices, etc.).
  - **Test Emails / Send Test Mail** — preview/send a test before activation.
- **Merge fields:** Yes — e.g. `{{contact.first_name}}`, `{{appointment.start_time}}` in subject and body.
- **Gotchas:** CC/BCC recipients do **not** appear in email stats and aren't validated by test emails; invalid CC/BCC addresses are silently skipped; merge fields render blank when the trigger context lacks data; deliverability depends on valid sender-domain setup.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000002472-workflow-action-send-email

### Send SMS  ⭐
- **Purpose:** Sends an automated, personalized text message to the contact (reminders, promotions).
- **Fields:**
  - **Action Name** (mandatory).
  - **Templates** — optional pre-designed SMS template.
  - **Message** (mandatory) — SMS body.
  - **Add Attachment (URLs)** — no direct file attachments; include URLs to files/maps/tickets (link-based MMS).
  - **Test Phone Number** — preview/send a test before enabling.
- **Merge fields:** Yes — `{{contact.first_name}}`, `{{appointment.start_time}}`, custom fields.
- **Gotchas:** URLs only (no direct attachments); character limits / segment counts and opt-out/compliance handling are **not** in the article (UNVERIFIED); fires only when the workflow actually reaches the step.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000002474-workflow-action-send-sms

### Send Internal Notification  ⭐
- **Purpose:** Alerts internal team members (not the contact) about a workflow event, across channels.
- **Top-level fields:** **Action Name**; **Type of Notification** = **Email** / **In-App Notification** / **SMS** / **WhatsApp** (determines fields below).
- **Email type:** **From Name** (dynamic), **From Email** (defaults to system), **To User Type** (admins / assigned user / roles / specific users), **CC / BCC** (each a separate email), **Subject**, **Templates**, **Message** (formatting + dynamic values), **Add Attachment**.
- **In-App type:** **Title** (dynamic), **Message**, **Redirect Page** (destination on click), **To User Type**.
- **SMS type:** **To User Type**, **Templates**, **Message** ("Write with AI" + custom values), **Add Attachment / Add Files via URL**, **Test Phone Number** (with country code).
- **WhatsApp type:** **To User Type**, **Templates** (approved WhatsApp template required), **Message** (dynamic values).
- **Merge fields:** Yes across channels (From Name/Email, Subject, Title, Message).
- **Gotchas:** **rate limit 500 notifications / user / 5 min**; in-app works without a contact, email/SMS may fail silently with no contact; users on DND may not receive even though the action "executed"; **deduplication** — a user listed in multiple recipient fields gets one notification; missing phone / no WhatsApp integration blocks delivery but does not stop the workflow.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003202-workflow-action-internal-notification

### Send Slack Message
- **Purpose:** Sends a message to a connected Slack account as a DM or into a private/public channel. **Premium** action.
- **Fields:** **Choose an Account** (req); **Event** = Send Direct Message to a User / Send Private Channel Message / Send Public Channel Message (req); channel/user selection (shown per Event); message body.
- **Merge fields:** Yes (dynamic message content).
- **Gotchas:** **premium — billed per execution**; exact labels for channel-selection and message fields not specified (partially UNVERIFIED).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003273-workflow-action-slack-message

### Call
- **Purpose:** Initiates an outbound call connecting the assigned user (or company number) to the contact, optionally with a whisper before connecting.
- **Fields:** **Action Name** (req); **Call Whisper** (opt — message played to the receiver; supports custom values); **Call Timeout (s)** (req); **Disable Voicemail Detect** (opt); **Connect Call After Keypress** (opt).
- **Merge fields:** Yes in the Call Whisper (e.g. `[Contact Name]`, `[Appointment Time]`).
- **Gotchas:** whisper uses TTS billed at **$0.00084 / 100 chars**; disabling voicemail detect with "Stop On Reply" stops the workflow on both answer and voicemail pickup.
- Sources: https://help.gohighlevel.com/support/solutions/articles/155000003274-workflow-action-call ; https://help.gohighlevel.com/support/solutions/articles/155000006910-workflow-setting-stop-on-response-call-action-disable-voicemail-detect

### Voicemail
- **Purpose:** Drops a pre-recorded voicemail to the contact (ringless-style).
- **Fields:** **Action Name** (default "Voicemail"); **Drop Your File** — upload the pre-recorded audio (with playback to verify).
- **Gotchas:** no From-number field, format/codec, or size limits documented — UNVERIFIED (handled at system level).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003275-workflow-action-voicemail

### Manual SMS
- **Purpose:** Creates a task for a team member to manually review and send an SMS (human-in-the-loop).
- **Fields:** **Action Name** (req); **Templates** (opt); **Message** (req — custom values + trigger links); **Add Attachment** (URL); **Test Phone Number** (opt, with country code); **Assign To** (Advanced — overrides default contact owner).
- **Advancement:** task appears under **Conversations → Manual Actions**; workflow progresses once the SMS is sent.
- **Gotchas:** assignment fallback — user without contact access falls back to contact owner; none assigned → contact owner; else Unassigned.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003289-workflow-action-manual-sms

### Manual Call (Manual Action — Call)
- **Purpose:** Creates a task prompting a team member to manually call the contact; the workflow pauses until handled.
- **Fields:** **Action Name**; **Assign To** (Advanced — overrides default contact-owner assignment).
- **Advancement:** task appears under **Conversations → Manual Actions**; the workflow only progresses when the task is **explicitly deleted** from that tab (calling elsewhere does NOT advance it).
- **Gotchas:** assignment fallback as Manual SMS; can block later steps if users forget to clear the task.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003376-workflow-action-manual-call

### Review Request (Send Review Request)
- **Purpose:** Sends a review request to the contact (e.g. Google/GMB reviews) using content defined in Reputation Settings.
- **Fields:** **Action Name** (default "Send Review Request"); **Review Type** — E-mail confirmed; SMS referenced. Message content lives in **Reputation Settings**, not inline.
- **Merge fields:** not detailed in this article — UNVERIFIED.
- **Gotchas:** to send Google review links you must integrate **GMB** first (or use a third-party link).
- Sources: https://help.gohighlevel.com/support/solutions/articles/155000003291-workflow-action-review-request ; https://help.gohighlevel.com/support/solutions/articles/48001222668-how-to-send-review-requests

### GMB Messaging (Google My Business)
- **Purpose:** Sends a message to the contact through Google My Business messaging.
- **Fields:** **Action Name** (default "GMB", req); **Message** (req — text + custom values via `{}` + trigger links).
- **Gotchas:** requires GMB connected; messaging-window / character limits not documented — UNVERIFIED.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003290-workflow-action-gmb

### Messenger (Facebook Messenger)
- **Purpose:** Sends a personalized one-way Facebook Messenger message to a contact who recently engaged with your page.
- **Fields:** **Action Name** (req); **Templates** (opt); **Message** (req); **Add Attachment** (opt); **Add files through URL** (opt); **Test Phone Number** (opt).
- **Merge fields:** Yes in Message.
- **Gotchas:** Meta **24-hour messaging policy** — contact must have messaged the page within 24h or delivery fails; the "Test Phone Number" label is misleading for a Messenger action.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003292-workflow-action-messenger

### Instagram DM
- **Purpose:** Sends a personalized one-way Instagram DM to a contact who recently engaged.
- **Fields:** **Action Name** (req); **Templates** (opt); **Message** (req); **Add Attachment** (opt); **Add files through URL** (opt).
- **Merge fields:** Yes.
- **Gotchas:** strict **24-hour recency** — only contacts who messaged you first within 24h can receive it; attachments subject to Instagram restrictions.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003293-workflow-action-instagram-dm

### Conversation AI
- **Purpose:** Sends one AI-generated message, waits for a reply, and branches the workflow on the response (composed from bot personality/instructions, training data, history).
- **Fields:** **Question** (the prompt; supports custom values); **Channel** (one of SMS / Facebook / Instagram / WhatsApp / Live Chat — one per action); **Timeout** (min/hr/day); **Skip if answered**; **Bot responses limit**; **Wait time in seconds**; Advanced: **Personality**, **Additional Instructions**.
- **Branches:** always-present **Time Out** and **No Condition Met**, plus custom condition branches.
- **Gotchas:** one channel per action; unmatched replies follow "No Condition Met"; hitting the responses limit also routes to fallback.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000001358-workflow-actions-conversation-ai

### Facebook Interactive Messenger
- **Purpose:** Automates Messenger replies with interactive elements (buttons, quick replies, files); can convert a public comment into a private DM.
- **Fields:** **Reply type** = **Reply to Comment via DM** / **Reply to DM**; **Message body** (custom values + trigger links); **File attachments** (upload/URL); **Buttons** (max **3**, persistent; types: Open Website / Call Number / Perform Action = workflow branch); **Quick Replies** (max **13**, **20 chars** each, disappear after selection); **Wait Step** (timeout delay).
- **Gotchas:** Meta **24-hour** policy; **Quick Replies cannot be combined with attachments** (Buttons + Files can coexist).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004661-workflow-action-facebook-interactive-messenger

### Instagram Interactive Messenger
- **Purpose:** Automates Instagram DM responses to comments/DMs with interactive elements.
- **Triggers:** requires **Instagram Comment on Post** or **Customer Reply (Instagram)**.
- **Fields:** **Reply type** = Reply to Comment via DM / Reply to DM; **Message body** (custom values + trigger links); **Single attachment** (upload/URL); **interactive controls (one of)** Buttons or Quick Replies; **Wait Step** (default 1 min → Default Timeout branch).
- **Gotchas:** **24-hour** Meta window; **Quick Replies cannot coexist with attachments**; Instagram-specific button/quick-reply counts and char limits not documented — UNVERIFIED.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004662-workflow-action-instagram-interactive-messenger

### Reply in Comments
- **Purpose:** Posts a public reply under a Facebook/Instagram post comment; can optionally "like" the comment.
- **Fields:** **Comments** — up to **10** replies, chosen **randomly** at runtime (text + dynamic content via tag icon); **Like Comments** toggle.
- **Triggers:** **Facebook/Instagram Comment(s) On A Post**.
- **Gotchas:** reply selection is **random** (can't map a reply to a specific comment without AI/If-Else/separate workflows); a Wait step can delay the reply.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003302-workflow-action-reply-in-comments

### WhatsApp
WhatsApp's behavior centers on the **Customer Service Window**: a customer's inbound message opens a **24-hour** window during which **free-form** messages are free/unlimited; once closed, only **pre-approved templates** can re-initiate. Free Entry Point (Click-to-WhatsApp) conversations extend to **72 hours**.

- **Send Message action:** **Action name**; **Message type** = template-based or **None – Free Form Message** (free-form only deliverable inside the open 24h window). Merge fields supported (`{{contact.first_name}}`, `{{appointment.date}}`). Requires WhatsApp set up and approved templates. — https://help.gohighlevel.com/support/solutions/articles/155000003531-workflow-action-whatsapp
- **Customer Service Window Check action:** branches **Open** (send free-form) vs **Closed** (send approved Marketing/Utility template to re-engage). — https://help.gohighlevel.com/support/solutions/articles/155000003533-workflow-action-whatsapp-customer-service-window-check
- **Media:** select FROM number, media type, upload file, add caption. Limits: Images JPEG/PNG 5 MB; Video MP4/3GP 16 MB; Audio (AAC/AMR/MP3/M4A/OGG) 16 MB; Documents (TXT/PDF/DOC(X)/PPT(X)/XLS(X)) 100 MB. Media only sendable inside the open window; captions for image/video/document **not audio**; outbound media accessible 30 days, inbound 7 days. — https://help.gohighlevel.com/support/solutions/articles/155000005235-how-to-send-whatsapp-media-images-videos-audio-document-via-workflow
- **Interactive messages (one type per message):** **Quick Reply Buttons** (max 3, 20-char titles), **List Messages** (sections/rows, each row needs a title), **Location Messages**, **Contact Cards** (one per message). Body ≤ 1024 chars, footer ≤ 60 chars; timeouts 5 min–2 days. Cannot combine buttons AND lists; requires open 24h window. — https://help.gohighlevel.com/support/solutions/articles/155000006082-interactive-whatsapp-messages

### Send Live Chat Message
- **Purpose:** Sends a direct (non-AI) reply on the website Live Chat channel.
- **Fields:** **No dedicated official article exists** — only a one-line description in the master list ("Responds to live chat messages"). Field schema **UNVERIFIED**. Typically paired with Customer Replied / New Chat Message triggers (Reply Channel / Chat Type = Live Chat). Distinct from Conversation AI (AI-powered, multi-channel).
- Sources: https://help.gohighlevel.com/support/solutions/articles/155000002046-how-to-use-live-chat-triggers-and-actions ; https://help.gohighlevel.com/support/solutions/articles/155000003216-conversation-ai-live-chat-channel-in-workflow-action

### Book Appointment
- **Purpose:** Automatically creates an appointment on a selected calendar when a trigger fires.
- **Fields:** **Calendar** (req); **Team Member assignment** = Calendar Default / Specific member; **Date & Time** = Standard (fixed) / Dynamic (mapped from trigger data); **Override Availability** = Off (checks availability) / On (books without checks); **Action Name** + optional **Action Description**.
- **Dynamic time formats:** e.g. `MM-DD-YYYY HH:MM` (`12-21-2021 08:30 AM`), `DD-MMM-YYYY HH:MM` (`21-OCT-2021 08:30 AM`); insert a **Date/Time Formatter** first if data doesn't match.
- **Branching:** If/Else on **"Appointment booked successfully"** (True/False).
- **Gotchas:** **recurring calendars cannot be selected**; with Override Availability Off, booking fails when no slot is free; broader merge-field support beyond dynamic time is not documented — partially UNVERIFIED.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004209-workflow-action-book-appointment

### Log External Call
- **Purpose:** Logs calls made/received in third-party tools into the CRM so they appear in the contact's Conversations; can attach recordings.
- **Fields:** **Direction**, **Date**, **To**, **From**, **Call Status**, **Attachment** (e.g. recording). (No Duration field documented.)
- **Value mapping:** designed to pair with the **Inbound Webhook Trigger** — populate each field via `{}` → Inbound Webhook payload. Typical flow: webhook → If/Else on Direction → Create Contact (map Phone to From inbound / To outbound) → Log External Call.
- **Gotchas:** webhook trigger is a prerequisite; needs directional If/Else; contact must exist first.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000002930-workflow-action-log-external-call

---

## Opportunity Actions

### Create/Update Opportunity
- **Purpose:** Creates a new opportunity or updates an existing one in a pipeline (one action does both).
- **Fields:** **Action Name** (req); **In Pipeline** (req); **In Pipeline Stage** (req); **Opportunity Name** (req); **Opportunity Source** (req); **Status** (req — e.g. open, closed); **Lead Value** (opt); **Allow Opportunity to Move to Any Previous Stage** toggle; **Allow Duplicate Opportunities** toggle.
- **Merge fields:** not stated in the article — UNVERIFIED (UI supports custom-value picker on text fields).
- **Gotchas:** no owner field here (use Add Owner action); without "Allow Duplicate", re-running updates the matching opportunity instead of creating a new one.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000002476-workflow-action-create-update-opportunity

### Remove Opportunity
- **Purpose:** Deletes opportunities tied to the contact.
- **Fields:** **"Remove all opportunities for the contact in the pipeline"** (delete every opportunity in a chosen pipeline) OR remove the **triggered/found** opportunity only.
- **Gotchas:** recoverable within **2 months** but only individually (not bulk); precise removal needs an opportunity trigger or a preceding Find Opportunity.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003365-workflow-action-remove-opportunity

### Add Owner to Opportunity
- **Purpose:** Assigns a user as owner of the in-context opportunity.
- **Fields:** **Action Name** (req); **User** (req — owner dropdown); **Only Apply to Unassigned Opportunities** toggle.
- **Gotchas:** requires an opportunity in context (trigger or Find Opportunity), else skipped; overwrites existing owner unless the toggle is on; with owner-sync enabled, contact owner updates too.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004754-workflow-action-add-owner-to-opportunity

### Remove Owner from Opportunity
- **Purpose:** Clears the assigned owner of the in-context opportunity.
- **Fields:** **Action Name** (req); operates on the in-context opportunity (no manual selector).
- **Gotchas:** requires opportunity in context; with owner-sync enabled may also remove the contact owner; Find Opportunity result takes precedence over a trigger opportunity; no-op if already unassigned.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004755-workflow-action-remove-owner-from-opportunity

### Add Follower(s) to Opportunity
- **Purpose:** Adds one or more users as followers of the in-context opportunity.
- **Fields:** **Action Name** (req); **Followers** (req — user multi-select).
- **Gotchas:** requires opportunity in context; deduplicated (won't add an existing follower or the assignee).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004756-workflow-action-add-follower-s-to-opportunity

### Remove Follower(s) from Opportunity — partially verified
- **Purpose:** Removes specified users as followers of an opportunity.
- **Status:** existence confirmed via the Add Follower(s) article's Related Articles, but no dedicated article URL was retrievable; by symmetry expected fields are **Action Name** + **Followers** multi-select — field list **UNVERIFIED**.
- Source (existence only): https://help.gohighlevel.com/support/solutions/articles/155000004756-workflow-action-add-follower-s-to-opportunity

### Find Opportunity
- **Purpose:** Locates an existing opportunity for the contact and stores it in context for later opportunity actions; enables found/not-found branching.
- **Fields:** **Action Name** (req); **Opportunity to be Found** (req — "Earliest" or "Latest" match); **Filters** (req — standard/custom opportunity fields, AND logic, no count limit).
- **Merge fields:** filters can reference contact data; for contact-less (webhook) workflows, map filters to webhook parameters.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004751-workflow-action-find-opportunity

---

## Appointment Actions

### Update Appointment Status
- **Purpose:** Updates the status of the triggering appointment (or the contact's most recent appointment if not appointment-triggered).
- **Fields:** **Action Name** (req); **Status** (req) = **New / Confirmed / Cancelled / Showed / No-show / Invalid** (note the hyphenated "No-show").
- **Gotchas:** changing to Showed/No-show does **not** push an external-calendar (Google/Outlook/iCloud) update; trigger from appointment events to guarantee the right appointment is targeted.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003364-workflow-action-update-appointment-status

### Create Appointment Note
- **Purpose:** Adds an internal note to an appointment; the note surfaces on the Contact, Opportunity, and Conversation records.
- **Fields:** **Action Name** (req); **Note Body** (req, max 5000 chars); **appointmentId** (required only for Inbound Webhook triggers).
- **Merge fields:** for webhook triggers — `{{inboundWebhookRequest.appointmentId}}` and `{{inboundWebhookRequest.body}}`. For appointment-based triggers, enter the note directly (no ID needed).
- **Gotchas:** notes are internal and sync across records; webhook payloads must include both appointmentId and body.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004580-create-appointment-note-workflow-action

### Generate One-Time Booking Link
- **Purpose:** Generates a unique scheduling link that expires once used to book (single-use per contact).
- **Fields:** **calendar** selection (req). No other fields documented.
- **Output:** exposes the custom value **"One Time Link"** for use in a later email/SMS step.
- **Gotchas:** expiry is event-based ("expires upon booking"); no time-based validity period documented — UNVERIFIED. Must pair with a communication action to deliver the link.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003461-workflow-action-generate-one-time-booking-link

---

## Payment Actions

### Stripe One-Time Charge
- **Purpose:** Charges a predefined amount via Stripe each time the workflow reaches this step, against an existing Stripe Customer ID.
- **Fields:** **Customer ID** (req — Stripe customer identifier the charge runs against); **Amount** (req — supports custom variables via tag icon); **Currency** (req — dropdown); **Description** (opt).
- **Merge fields:** Yes — **Amount** supports custom variables (variable billing).
- **Gotchas:** designed for **agencies charging sub-account admins**, not sub-accounts charging contacts; one-time only (no subscriptions); Stripe must be connected; no in-workflow failure handling (errors only in Stripe history); no payment-method selector — relies on the Customer ID's stored method.
- Source: https://help.gohighlevel.com/support/solutions/articles/48001202784-workflow-action-stripe-one-time-charge

### Send Invoice
- **Purpose:** Generates and delivers a one-time invoice from a chosen template.
- **Fields:** **From User**; **Invoice Template**; **Payment Mode** = Live / Test; **Channel** = Email / Text / Email & Text (default).
- **Gotchas:** invoice **name and due date come from the template**, not the action; requires an existing template; contact must have the chosen channel(s); no conditional template selection in one action.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003494-workflow-action-send-invoice

### Send Estimate
- **Purpose:** Builds an estimate from a template, auto-fills available contact/opportunity data, and sends it.
- **Fields:** **From User**; **Estimate Template**; **Payment Mode** = Live / Test; **Sending Mode** = Create as Draft / Send Directly; **Channel** = Email / Text / Email & Text (default).
- **Gotchas:** requires payments + connected processor, verified email domain, SMS compliance; contact needs a valid email/phone for the channel.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003705-workflow-action-send-estimate

### Send Documents & Contracts
- **Purpose:** Generates a document/contract from a template and drafts or sends it for signing.
- **Fields:** **Action Name**; **From User** (sender); **Template** (must be saved); **Sending Mode** = Create as Draft / Send Directly; **Channel** = Email / Direct; **Assign Sender Fields To** = From User / Template Owner (for "to be signed by → Sender" fields — sets the internal signer dynamically).
- **Gotchas:** contact needs a valid email; document status is evaluated **only at workflow entry** (later changes aren't re-evaluated); Draft mode routes to Documents & Contracts for review.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000004887-workflow-action-send-documents-contracts

### Send Recurring Invoice (Subscription)
- **Purpose:** Creates a recurring/subscription invoice from a template on a schedule, optionally auto-charging the saved card after the first successful payment.
- **Fields:** **Action Name**; **From User**; **Invoice Template** (req); **Start Date** = Action Date / Fixed Date; **Stop** = Never / After X Occurrences; **Frequency** = Daily/Weekly/Monthly/Yearly (+ interval); **Days in Advance** (send before due date); **Payment Mode** = Test / Live; **Enable Auto-Payment** toggle; **Channel** = Email / Text / Email & Text.
- **Gotchas:** Auto-Pay requires Stripe-connected sub-accounts; card is stored **only after a successful manual payment**, so auto-charge engages after the first successful payment, not the very first invoice.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000005627-workflow-action-send-recurring-invoice

---

## Marketing Actions

### Add to Google Analytics
- **Purpose:** Sends an event (form submission, purchase, etc.) to a GA property server-side. Supports GA4 and Universal Analytics.
- **Fields:** **Action Name**; **Action Type** = Google Analytics 4 / Universal Analytics; **Measurement ID** (GA4 data stream); **Event Name** (must follow Google's naming rules); **API Secret** (GA secret key); **Event Value** (opt).
- **Gotchas:** GA must be configured; **no leading/trailing space** when pasting the API Secret or the action fails.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003367-workflow-action-add-to-google-analytics

### Add to Google Ads (AdWords)
- **Purpose:** Reports an online/offline conversion to a connected Google Ads account, attributed via the contact's click ID.
- **Fields:** **Action Name**; **Conversion** (must match Google Ads exactly or it's skipped); **Currency**; **Conversion Value** (accepts merge fields); **Custom Mapping** toggle (map GCLID / GBRAID / WBRAID).
- **Gotchas:** requires connected Google Ads + an existing conversion action; contact needs a valid GCLID/GBRAID/WBRAID; only fires from Form Submission / Order Purchase / Number Pool Calling / Survey Submission / Chat Widget triggers; ~5 min to populate.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003368-workflow-action-add-to-google-ads

### Add to / Remove from Custom Audience (Facebook)
- **Purpose:** Adds/removes the contact to/from a Facebook Custom Audience for ad targeting.
- **Fields:** **No dedicated field-level article** — implied required field is the **audience selection**. Underlying API: `PUT /ad-publishing/facebook/custom-audience/:audienceId/member`. Field-level config **UNVERIFIED** at official-docs level.
- **Gotchas:** requires a connected Facebook integration with audiences available.
- Sources: https://help.gohighlevel.com/support/solutions/articles/155000002294-what-are-workflow-actions-complete-list- ; https://marketplace.gohighlevel.com/docs/ghl/ad-publishing/fb-add-custom-audience-member/

### Facebook / Meta Conversion API (CAPI)
- **Purpose:** Sends server-side conversion events to Meta (no pixel/cookie reliance) for attribution/optimization.
- **Fields:** **Connection Type** = Integrations (manual pixel ID + token) / Ad Manager (auto pixels + token); **Event Type** = Funnel Events / Lead Events / Instagram DM Events; **Stage Name** (Lead Events — match Pipeline + Stage); **Value** + **Currency** (only when Stage Name = Purchase; Value accepts custom-field mapping); **Custom Mapping** (FBCLID / Facebook Lead ID → contact fields).
- **Gotchas:** eligible triggers vary by event type — Lead Events only with "Facebook Lead Form Submission" + "Pipeline Stage Change"; offline triggers require an existing fbclid on the contact.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003691-how-to-send-a-meta-conversion-api-action-for-ad-manager-

### Generate Marketing Audit Report
- **Purpose:** Generates a Marketing Audit Report for a contact (listings, website, GBP, SEO, reputation) for lead qualification/outreach.
- **Fields:** no configurable fields — auto-pulls **Business Name, Website URL, Address, Email, Phone Number** from the contact profile. Custom values are **NOT** available in this action.
- **Gotchas:** requires the **Prospecting Tool** enabled; best with "Contact Created" trigger; place **before** messaging steps; duplicate reports auto-prevented; reports appear under Marketing → Prospecting Tool.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000007392-workflow-action-generate-marketing-audit-report

---

## Affiliate Actions

### Add to Affiliate Manager
- **Purpose:** Converts a contact into an affiliate (status **Active by default**).
- **Fields:** **Action Name** only (status auto-set to Active).
- **Gotchas:** commonly paired with a Contact Tag trigger to auto-enroll.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003227-workflow-action-add-to-affiliate-manager

### Update Affiliate
- **Purpose:** Updates an affiliate's status to Active or Inactive.
- **Fields:** **Action Name**; **Status** = Active / Inactive.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003229-action-update-affiliate-workflow-action-update-affiliate

### Add to / Remove from Affiliate Campaign
- **Purpose:** Adds (or removes) a contact to/from a specific affiliate campaign as an active affiliate.
- **Fields:** **Action Name**; **Affiliate Campaign** dropdown. (Complementary "Remove From Affiliate Campaign" exists in the same folder.)
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003228-workflow-action-add-to-affiliate-campaign

### Add Affiliate Leads (Add Leads under an Affiliate)
- **Purpose:** Assigns leads to a specific affiliate within a campaign for accurate crediting.
- **Fields:** **Assignment Method** = Manual Assignment / Auto-Track Affiliate via Attribution / Custom Mapping.
  - Manual: **Campaign** then **Affiliate** dropdowns.
  - Auto-Track: **Attribution Source** = First / Latest Attribution.
  - Custom Mapping: **Mapping Source** (e.g. `{{contact.custom_field.am_id}}`, `{{workflow.am_id}}`).
- **Merge fields:** Yes in Custom Mapping; recognizes the `am_id` URL param (`?am_id=1234`).
- **Gotchas:** a lead can belong to only ONE affiliate per campaign; no match → workflow completes without assignment.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003429-workflow-action-add-leads-under-an-affiliate

### Add Manual Sales (for an Affiliate)
- **Purpose:** Records a manual sale/revenue for an affiliate so commission is computed per the campaign defaults.
- **Fields:** **Affiliate Campaign** (req); **Affiliate** (req unless auto-tracking); **Revenue** (req); **Event Date** (opt); **Event ID** (opt); **Auto-Track Affiliate via Attribution** toggle with **Attribution Type** = First / Latest.
- **Gotchas:** commissions auto-computed from campaign defaults; no Product field; per-field merge support not documented — UNVERIFIED.
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003459-workflow-action-add-manual-sales-for-an-affiliate

---

## Membership / Courses Actions

### Course Grant Offer
- **Purpose:** Grants a contact course access by enrolling them in a pre-created Offer.
- **Fields:** **Action Name**; **Select the Offer** (pre-existing offer from Memberships → Offers).
- **Gotchas:** offers must exist beforehand (can't be created in-workflow); re-enrolling does NOT duplicate access; contacts do NOT auto-receive login details (add a separate email step).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003378-workflow-action-course-grant-offer

### Course Revoke Offer
- **Purpose:** Removes a contact's course access when conditions are met (expired subscription, failed payment, completion).
- **Fields:** **Action Name**; **Offer Selection** (offer to revoke from). Pairs with a revocation trigger/condition (e.g. tag change).
- **Gotchas:** single-offer selection per step (multi-select revoke is a pending idea).
- Source: https://help.gohighlevel.com/support/solutions/articles/155000003382-workflow-action-course-revoke-offer

---

## Could NOT verify at field level (flagged, not invented)
- **Send Live Chat Message** — no dedicated official article; field schema UNVERIFIED.
- **Add to / Remove from Custom Audience (Facebook)** — no field-level article; only audience selection implied.
- **Remove Follower(s) from Opportunity** — existence confirmed (Related Articles), no dedicated URL; fields inferred by symmetry, UNVERIFIED.
- **Create Contact / Create-Update Opportunity** — merge-field support on text fields not stated in the articles.
- **Voicemail** — From-number, audio format/codec, size limits not documented.
- **Modify Contact Engagement Score** — points min/max bounds not documented.
- **Review Request** — SMS review-type detail and merge-field support not documented.
- **GMB Messaging** — messaging-window / character limits not documented.
- **Instagram Interactive Messenger** — Instagram-specific button/quick-reply counts and char limits not documented.
- **Book Appointment** — merge-field support beyond dynamic date/time not documented.
- **Generate One-Time Booking Link** — time-based expiry (if any) not documented.
- **Add Manual Sales (affiliate)** — per-field merge support not documented.
