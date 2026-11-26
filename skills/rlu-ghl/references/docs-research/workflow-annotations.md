> Sources researched 2026-06-21; honest verification — capabilities not confirmed are marked UNVERIFIED or NO.

# Documenting GoHighLevel Workflows: Notes, Descriptions & Images

Research into whether you can add explanatory notes, descriptions, and images **inside the GHL workflow builder/editor** to document automations for other people. GHL has invested heavily here — most documentation capabilities **VERIFIED YES**.

---

## Quick verdict table

| # | Question | Verdict |
|---|----------|---------|
| 1 | Canvas "Note" / "Sticky Note" annotation element | **VERIFIED YES** |
| 2 | Workflow / action / folder free-text DESCRIPTION | **YES** (workflow + action notes); folder description **UNVERIFIED** |
| 3 | Images / rich content inside the editor for docs | **VERIFIED YES** |
| 4 | "Internal notification" action (what it is, fields, images/links) | **VERIFIED YES** |
| 5 | AI "explain / describe workflow" + export | **VERIFIED YES** (export = chat export, not a saved doc) |
| 6 | Workflow-level notes/description saved via API/backend | **UNVERIFIED** (saved in product; not exposed in public API) |

---

## 1. Sticky Notes / canvas annotation — VERIFIED YES

GHL has three distinct, official documentation features (NOT the contact "Add note" action):

- **Sticky Notes** — highly visible notes pinned to the builder canvas. Click the **"Sticky Notes"** icon in the sidebar, pick a colour, and the note populates on the canvas. They are **"visual only and do not affect automation logic"** — purely for documentation/organization. Toggle with the **"Hide Notes"** button.
- **Workflow Notes** — a workflow-level notes panel (see Q2).
- **Action Notes** — per-step notes (see Q2).

Originally exclusive to the **Advanced Builder**, sticky notes were rolled out to the **Standard Builder** as **"Sticky Notes 2.0."** Available in **both builders** now.

Sources:
- https://help.gohighlevel.com/support/solutions/articles/155000003914-workflow-notes-action-notes-sticky-notes
- https://ideas.gohighlevel.com/changelog/standard-builder-now-with-sticky-notes-20
- https://help.gohighlevel.com/support/solutions/articles/155000006635-advanced-builder-for-workflows

---

## 2. Free-text DESCRIPTION on a workflow / step / folder

**Workflow-level — VERIFIED YES.** A dedicated **"Notes"** panel, opened via the **Notes icon in the sidebar inside a workflow**. Holds free-text **"descriptions, context, or instructions relevant to the entire workflow,"** is **visible to all users**, and **saves automatically when the workflow is saved.** ("Admins can now add notes specific to each workflow.")

**Step/action-level — VERIFIED YES (Action Notes).** Hover any action → a **notes icon** appears top-right of the action. Add a note and the icon stays **permanently visible** as a flag that context exists. Action Notes keep a **history of additions** (track discussions/updates/feedback). Every user can add them.

**Folder-level description — UNVERIFIED.** Workflows can be organized into **folders** for organization, but no official source confirms a free-text *description* field on a workflow folder. Treat as not confirmed.

Sources:
- https://help.gohighlevel.com/support/solutions/articles/155000003914-workflow-notes-action-notes-sticky-notes
- https://help.gohighlevel.com/support/solutions/articles/155000002288-getting-started-with-workflows

---

## 3. Images / rich content inside the editor — VERIFIED YES

Sticky Notes support a **rich text editor** for formatting, **colour-coding**, and **attaching/embedding images or logos** (and links). Per the Advanced Builder UI/UX upgrades and Sticky Notes 2.0: *"add images/logos, color-code branches, and leave rich annotations directly inside your workflows… Add text, choose a color, and optionally embed an image or logo."* This is the canonical way to place images for documentation inside the editor.

Sources:
- https://help.gohighlevel.com/support/solutions/articles/155000003914-workflow-notes-action-notes-sticky-notes
- https://ideas.gohighlevel.com/changelog/standard-builder-now-with-sticky-notes-20

---

## 4. "Internal Notification" action — VERIFIED YES

A workflow action that sends alerts to **team members** (users/roles/teams) inside the account — **not** to external contacts. Multi-channel.

**Channels:** Email, In-App, SMS, WhatsApp.

**Config fields:**
- Common: **Action Name**, **Notification Type** selector (Email/In-App/SMS/WhatsApp), **To User Type** (All Users / Specific Users / Assigned User / roles / teams).
- **Email:** From Name/Email (dynamic-field support), CC/BCC, Subject, templates or custom message body, **attachments supported**, **"Write with AI."**
- **In-App:** Title (dynamic values), Message body, **Redirect Page** (where the user lands on click), To User Type.
- **SMS:** templates or custom message, **attachments via URL links**, test-phone capability, "Write with AI."
- **WhatsApp:** approved templates required, custom message with dynamic personalization.

**Images/links:** Email/SMS/WhatsApp support **attachments** (SMS via URL link); all channels support **custom values / dynamic fields** via tag insertion. No dedicated inline-image picker is documented — images travel as attachments/URLs.

**Assigned User logic:** if a contact exists and has an assigned user → send; else skip. Now works in **contactless** scenarios (no contact enrolled), but contact-dependent dynamic fields won't populate.

**Difference vs contact-facing Send Email/SMS:** recipients are internal **team members**, not the enrolled contact. Use it for "new lead" alerts, hand-off pings, etc.

> Note: Internal Notification is a **runtime alerting** action, NOT a canvas documentation tool. For documenting the workflow itself, use Sticky/Workflow/Action Notes (Q1–Q3).

Sources:
- https://help.gohighlevel.com/support/solutions/articles/155000003202-workflow-action-internal-notification
- https://ideas.gohighlevel.com/changelog/internal-notifications-contactless-triggers-support

---

## 5. AI "explain workflow" / description generation / export — VERIFIED YES

The **Workflow AI Assistant** has a **"Describe this Workflow"** button that generates a detailed plain-language overview of the workflow start-to-finish, including details about individual steps. Stated use cases: you forgot the workflow's purpose, onboarding new team members, or showing a customer a snapshot.

- It does **not** save a standalone description document.
- You can preserve the output via a separate **"Export Chat"** button (downloads the full AI conversation incl. the description).
- The broader **Workflow AI Builder** also *generates* full workflows from a natural-language prompt (triggers + actions), and can scan for improvement tips — but that's generation, not documentation.

No official "share-as-PDF/doc" export of a workflow exists; closest is the AI **Export Chat** of the describe output.

Sources:
- https://help.gohighlevel.com/support/solutions/articles/155000003970-workflow-ai-assistant
- https://help.gohighlevel.com/support/solutions/articles/155000006100-workflow-ai-builder
- https://ideas.gohighlevel.com/changelog/ai-builder-in-workflows-now-more-powerful

---

## 6. Workflow-level notes/description saved via API/backend — UNVERIFIED

Workflow Notes, Action Notes, and Sticky Notes are clearly **persisted in the product** (they auto-save with the workflow and have edit history), so the data exists in GHL's backend. **However**, no official public-API source confirms a `description`/`notes` field on the workflow object. The public Workflows API is **list/read-oriented** (the project's own findings: public API cannot create/edit workflows). Whether the **internal** (Tier-2) workflow payload carries a `notes`/`description` field is **not confirmed by docs** — it would have to be verified by capture-and-replay against the user's own session. **Marked UNVERIFIED; do not assume an API field.**

Sources:
- https://marketplace.gohighlevel.com/docs/ (developer portal; Stoplight being deprecated)
- https://help.gohighlevel.com/support/solutions/articles/155000003914-workflow-notes-action-notes-sticky-notes

---

## Recommended way to "document a workflow with notes/images so people understand it"

The native features are present and strong — use them in this priority:

1. **Sticky Notes** for visible, image-rich canvas annotations grouping/explaining sections (rich text + embedded images/logos + colour-coding). Best for "explain this branch."
2. **Workflow Notes** (sidebar Notes panel) for the overall purpose/owner/change-log of the whole workflow — visible to all users, auto-saved.
3. **Action Notes** (hover → notes icon) for per-step "why this exists" context, with edit history for team discussion.
4. **Descriptive naming conventions** on triggers/actions for at-a-glance clarity (especially collaborative accounts).
5. **AI "Describe this Workflow" → Export Chat** to generate and download a plain-language summary for onboarding or handing to a client.

These cover notes, descriptions, AND images natively — no HTML-custom-value hack is needed for in-builder documentation.
