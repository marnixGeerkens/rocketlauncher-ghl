# GHL Native Embeddable Elements — the "build inside GHL, not Lovable/Bolt" catalog

> **Strategic purpose.** A Vibe AI site ([[ai-studio]]) is a full Vite + React + TS + shadcn codebase
> we can write to with **zero AI credits** via `POST /vibe-ai/projects/{id}/edit-code`. That means we can
> drop **GHL-native, CRM-connected widgets** (booking, payments, voice AI, forms, chat, courses) straight
> into an AI-generated site. Lovable / Bolt / v0 / Framer **structurally cannot** match this — they emit a
> static/SPA site with **no CRM, calendar, inbox, payments, courses, or automation engine** behind it.
> Every element below auto-creates/updates a **Contact** and can fire a **workflow** on the same account
> that hosts the page. That is the entire "why GoHighLevel" argument, made concrete.
>
> Source confidence is flagged per item. Embed-host strings corroborated by GHL help docs + reputable
> agency sources; per-account script IDs (voice/chat `data-widget-id`) are generated in-UI — capture the
> real one from the user's own account, never fabricate (HARD RULE 8).

## How we inject these into a Vibe site (the mechanism)
1. `rlu-ghl vibe pull <projectId> <dir>` — get the React source.
2. Add the snippet. Two patterns:
   - **iframe widgets** (calendar/form/survey/payment-form): drop the `<iframe>` into a component's JSX
     (React needs `style={{…}}` objects + the `form_embed.js` loaded once, e.g. in `index.html`).
   - **script widgets** (chat / voice AI / tracking pixels): add the `<script>` tags to `index.html`
     (`<head>`/end-of-`<body>`), since a `<script>` won't execute inside a React `<div>`.
3. `rlu-ghl vibe push <projectId> <dir> --yes` → `vibe rebuild` → `vibe publish … --yes`. **0 AI credits.**

## Host cheat-sheet (verified)
| Purpose | Host / pattern |
|---|---|
| Calendar / booking iframe | `api.leadconnectorhq.com/widget/booking/{calendarId}` · `/widget/group/{groupId}` · `/widget/service-menu/{id}` |
| Form iframe | `link.msgsndr.com/widget/form/{formId}` |
| Survey iframe | `link.msgsndr.com/widget/survey/{surveyId}` |
| Companion resize JS (required) | `link.msgsndr.com/js/form_embed.js` |
| Chat / Voice-AI widget loader | `widgets.leadconnectorhq.com/loader.js` + `data-resources-url=https://widgets.leadconnectorhq.com/chat-widget/loader.js` |
| Chat custom element | `<chat-widget location-id="…">` |
| Payment link (hosted checkout) | `links.{white-label-domain}/payment-link/{linkId}/` |
| Vibe AI builder (internal) | `backend.leadconnectorhq.com/vibe-ai` → published `{slug}.vibepreview.com` |

> **White-label note.** On sub-accounts the agency's link domain (e.g. `link.youragency.com`) replaces
> `link.msgsndr.com` / `api.leadconnectorhq.com` with **identical `/widget/...` + `/js/form_embed.js`** paths.

## This account's live IDs (captured — `<YOUR_LOCATION_ID>`)
- **Calendar** `PJsRNSRxdqndxUz92qOr` — "RocketLauncher AI – Discovery & Strategy Meeting"
- **Forms** `9vPLhSvdgzKj6XstSz2V` ("Create your RocketLauncher AI account STEP 1"), `TRyiGsKJvD41v0kGq5gn`,
  `RW7a6bDvHRrSBTsxnzBc` ("Rocket Shop affiliate Program")
- **Surveys** `fKIPzL0XuDm4RS27pvJo` ("RocketLauncher"), `XnE9bS8TA4t4Eg9Y1AJY`
- **Products** 24 total — e.g. `RocketLauncher STARTER` `69f2233618fa6eeaf485b005`, `PRO` `69f224f30108ca32c99b63d0`,
  `UNLIMITED` `69f2281a866b2f4c0f025f37` (build payment links / order forms from these)

---

## 1. AI Voice Widget — browser click-to-talk "AI Employee"  *(confidence: process confirmed; per-account script ID must be captured)*
WebRTC voice agent: visitor clicks a mic and **talks to the AI live in the browser** — no phone number,
no download. The call, the contact, and the outcome land in the CRM; it can book a GHL calendar slot and
fire workflows. Display: Avatar or Visualiser; floating bubble or **inline/embedded**.
- **Add it:** Sites → **Chat Widget → + New → Voice AI chat** → Style → "Embedded / Inline" (or floating) →
  **Get Code** → per-account `<script>` from `widgets.leadconnectorhq.com` with a unique `data-widget-id`.
  Paste into **Settings → Header/Footer Tracking Code** or a **Code Block**.
- For a Vibe site: paste the captured `<script>` into `index.html`.
- *Note:* the in-browser widget's provider is **not** officially disclosed as Retell (that's a separate
  marketplace phone-call integration). Don't assert Retell for the web widget.
- Docs: help.gohighlevel.com/.../155000006924 (embedded voice widget), /155000006056 (voice widget).

## 2. Booking Calendar  *(confidence: high — literal snippet corroborated)*
Booking iframe; each booking auto-creates/updates a Contact + writes the appointment + can fire
confirmation/reminder workflows.
```html
<iframe src="https://api.leadconnectorhq.com/widget/booking/PJsRNSRxdqndxUz92qOr"
  style="width:100%;border:none;overflow:hidden;" scrolling="no"
  id="PJsRNSRxdqndxUz92qOr_1700000000000"></iframe>
<script src="https://link.msgsndr.com/js/form_embed.js" type="text/javascript"></script>
```
Paths: `/widget/booking/{calendarId}` · `/widget/group/{groupId}` · `/widget/service-menu/{id}`.
`form_embed.js` does postMessage auto-resize. (Calendars → Settings → ⋮ → Share → Embed Code.)

## 3. Payments — order forms, recurring, text-to-pay, payment links  *(confidence: high process; literal checkout host not published)*
Sell one-time/recurring with no external store; every payment ties to contact + conversation thread and
can trigger a "payment received" workflow. Order bumps, upsells, coupons, tax native.
- **Order form** builder element: One-Step Order Form, or the **Payment Element** (donations / user-defined
  amounts). Attach products, toggle Cart / Order-Bump / Coupon.
- **Payment Links** (hosted, no code): `https://links.{white-label-domain}/payment-link/{linkId}/`,
  prefill `?firstName=&lastName=&email=&phone=&redirectIn=&redirectUrl=`.
- **Text-to-Pay**: contact Conversations → SMS → **Request Payment ($)** → pick product → Send (link by SMS).
- A **payment-element form** embeds on any site via the standard `link.msgsndr.com/widget/form/{id}` iframe (#4).
- **Processors:** no native gateway — connect Stripe (primary), PayPal, NMI, Authorize.net, Square, Razorpay.

## 4. Forms & Surveys  *(confidence: high — literal snippet corroborated)*
On submit → Contact created/updated, source/UTM captured, **`Form Submitted`** / survey-submission
workflow triggers fire. Surveys add multi-page conditional qualification.
```html
<iframe src="https://link.msgsndr.com/widget/form/9vPLhSvdgzKj6XstSz2V"
  style="width:100%;height:500px;border:none;border-radius:4px"
  id="inline-9vPLhSvdgzKj6XstSz2V"
  data-layout="{'id':'INLINE'}"
  data-trigger-type="alwaysShow" data-trigger-value=""
  data-activation-type="alwaysActivated" data-activation-value=""
  data-deactivation-type="neverDeactivate" data-deactivation-value=""
  data-form-name="Create your RocketLauncher AI account STEP 1" data-height="500"
  data-layout-iframe-id="inline-9vPLhSvdgzKj6XstSz2V"
  data-form-id="9vPLhSvdgzKj6XstSz2V" title="Create your RocketLauncher AI account STEP 1"></iframe>
<script src="https://link.msgsndr.com/js/form_embed.js"></script>
```
Survey: same shape with `…/widget/survey/{surveyId}` (e.g. `fKIPzL0XuDm4RS27pvJo`).
`data-layout` = INLINE / Popup / Polite Slide-In / Sticky Sidebar; `data-trigger-type` = alwaysShow /
scroll% / after-seconds; `data-deactivation-type` includes "Deactivate Once Lead Is Collected".

## 5. Chat Widget / Web Chat / Conversation-AI  *(confidence: high — official doc snippet)*
Floating web-chat routing into the GHL Conversations inbox; visitor becomes a Contact. **Conversation AI**
answers in the widget with full CRM/contact context, can book appointments + trigger workflows.
```html
<chat-widget
  style="--chat-widget-primary-color:#97C8A2; --chat-widget-active-color:#97C8A2"
  location-id="<YOUR_LOCATION_ID>"></chat-widget>
<script src="https://widgets.leadconnectorhq.com/loader.js"
  data-resources-url="https://widgets.leadconnectorhq.com/chat-widget/loader.js"></script>
```
Host is **`widgets`** (plural). JS API: `window.leadConnector.chatWidget.{openWidget,closeWidget,isActive,
localizeWidget}()`; event `LC_chatWidgetLoaded`. (Newer / Voice-AI builds use a `data-widget-id` script form.)

## 6. Custom Code / Scripts / Tracking Code  *(confidence: high)*
Two surfaces: a draggable **Code element** (page-level inline HTML/JS + separate Custom CSS tab) and
**funnel/site + step-level Tracking Code** (head/footer) for pixels, GA, custom JS/CSS.
- **Gotchas:** a `<script>` **won't run inside a `<div>`** — place it as a sibling / in `index.html`. DOM
  edits must wait for the hydration event: `window.addEventListener('hydrationDone', …)`.
- **Tracking Code:** Funnel/Site → Settings → Head Tracking Code + Body/Footer Tracking Code (site-wide);
  per-step → Settings → Tracking Code → Footer Code.
- **Limitation (load-bearing):** tracking code is injected **client-side** — not in raw server HTML, which
  breaks static source scanners / server-render-time scripts.

## 7. Memberships / Courses / Communities  *(confidence: high)*
Course/membership/community sites with per-contact access driven by purchases + workflows (buy product →
workflow grants access). **Magic Links** = passwordless login.
- Runs on a dedicated portal/courses domain (e.g. `courses.yourdomain.com`); communities support a branded
  custom domain. Lessons embed video (GHL hosting / Vimeo / YouTube).
- **Limitation:** gated member content can't be iframed into a normal page — link out to the portal/course
  URL or use Magic Links. The Chat Widget can be embedded into the Client Portal.

## 8. Affiliate / Store / E-commerce  *(confidence: high)*
Native store in the website builder + **Affiliate Manager**; products/orders/commissions are CRM-native
(sales attach to contacts + fire workflows). Adding a store auto-creates 5 pages: Products List, Product
Details (PDP), Cart, Checkout, Thank You. Builder elements: Product List, Featured Product, Collections
List, Related/Upsell Product, Cart/Side-Cart, FAQ. Affiliate Manager supports external-website promotion.

## 9. Pop-ups, Countdown Timers, Sticky bars  *(confidence: high)*
Native urgency/conversion elements tied to funnel steps + CRM redirects.
- **Countdown Timers:** Fixed (to a date) / Recurring (interval reset) / **Dynamic-Evergreen** (per-contact,
  great for email). Settings: visitor time-zone adapt + **Redirect URL** on expiry; exportable as a **Code
  Block** for third-party sites.
- **Popup funnels/steps** (CTAs + timers in popups); **sticky headers/footers** (pinned "Book a Call" bar).
  Exit-intent is *not* a native element — custom-code it.

## 10. Quizzes / Smart Lists / AI-personalization  *(confidence: high)*
Native **Quiz Builder** + **Conditional Logic v2** — logic-jump quizzes that score, categorize, route, write
results to the contact, and trigger workflows. Logic actions: Redirect, Display message, Show/Hide fields/
slides, **Disqualify lead**, Jump to slide — by answer or computed score. Embeds via the form/survey iframe (#4).

## 11. The CRM-connected automation moat (the core argument)
Page + contact record + automation engine are **one system** — every interaction auto-creates/updates a
contact and can fire a workflow with **zero integration glue**. Concretely:
- **Form → Contact → Workflow:** submit fires `Form Submitted` (or `Contact Created`) → tags, SMS/email
  confirmation, internal notify, pipeline move, multi-day sequences.
- **Missed-Call Text-Back:** Settings → Phone System → Voice → Voicemail & Missed Call Text Back; auto-SMS
  within ~15s of an unanswered call.
- **Webchat → SMS handoff:** Live/Web Chat captures the number; the thread continues over SMS, replies fire
  `Customer Replied` with reply-channel branching.

---

### The combination play
A Vibe-built site can host **every element 1–10 at once** (drop the snippets via `edit-code`, 0 credits),
all wired to the same CRM that runs the automations in #11. That bundle — AI-generated design **plus** live
booking, payments, voice AI, courses, store, and CRM automation — is what Lovable/Bolt/v0/Framer cannot
ship. This catalog is the raw material for an `rlu-ghl vibe embed <calendar|form|survey|chat|payment>`
command set (build next): inject a chosen native widget into a Vibe project by ID, gated, 0 credits.
