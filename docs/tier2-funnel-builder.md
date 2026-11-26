# Tier-2 Reference — GHL Funnel / Website Builder (internal API)

Reverse-engineered from a live capture of the user's own logged-in session
(Rocket Launcher Master Snapshot, location `<MASTER_SNAPSHOT_LOCATION_ID>`).
All endpoints are on `backend.leadconnectorhq.com`. The page **builder app** itself is a
separate SPA served from `page-builder.leadconnectorhq.com` and embedded as an iframe inside
`app.gohighlevel.com`. **Nothing here is public API — discover/health-check at runtime; fall to
Tier 3 on breakage.**

> Capture scripts: `scripts/capture-funnel-builder.mjs`, `scripts/drive-funnel-builder.mjs`,
> `scripts/probe-builder-model.mjs`, `scripts/probe-code-element.mjs`.
> Raw artifacts (gitignored secrets): `~/.rlu-ghl/sessions/default/explore/funnel-builder/`.

---

## 0. Authentication (IMPORTANT — different from the workflow Tier-2 client)

Funnel/builder endpoints do **NOT** use `Authorization: Bearer`. They use:

| Header     | Value                                   |
|------------|-----------------------------------------|
| `token-id` | SSO/Firebase session token (harvested as `custom-firebase-token` in Tier-3) |
| `channel`  | `APP`                                   |
| `source`   | `WEB_USER`                              |
| `version`  | `2021-07-28`                            |
| `content-type` | `application/json`                  |

So a new `src/tier2/funnels.ts` needs a `token-id` auth path distinct from
`src/tier2/client.ts` (which sends `Authorization: Bearer`). The Tier-3 harvest already captures
`custom-firebase-token`; wire that as `token-id`.

---

## 1. Funnel + Step + Page lifecycle (the "blank funnel → first step → editor" flow)

### List funnels / pages / folders
```
GET /funnels/funnel/list                 → { funnels: [...], count }
GET /funnels/funnel/folder/list
GET /funnels/funnel/folder/entities
GET /funnels/page/list
GET /funnels/funnel/fetch/{funnelId}
GET /funnels/page/{pageId}               → page metadata (NOT the element model)
```

### Create a blank funnel
```
POST /funnels/funnel/create
body: { "locationId": "...", "name": "My Funnel", "type": "funnel" }
→ 201 { "ok": true, "id": "<funnelId>", "name": "..." }
```
`type` is `"funnel"` for Funnels, `"website"` for Websites (same builder).

### Create the first step (auto-creates its page)
```
POST /funnels/funnel/create-step
body: {
  "step": {
    "id": "<client-generated UUID v4>",
    "name": "Home",
    "url": "",
    "pages": [],
    "type": "optin_funnel_page",
    "split": false,
    "control_traffic": 100
  },
  "funnelId": "<funnelId>"
}
→ 201 { "page": { ...firestore funnel_pages/<pageId>... }, "ok": true }
```
- The **step id is generated client-side** (UUID v4) and echoed back.
- The server auto-creates a page in Firestore collection `funnel_pages/<pageId>`
  (project `highlevel-backend`) with `template_type: "optin_funnel_page"` and a slug url
  like `/home-page-520647`.
- The new page has **empty content** until the editor applies a template ("Create from blank").

### UI path to the editor
Funnel steps view → step CONTROL card → **"Create from blank"** (initializes blank page content)
→ **"Edit"** opens the builder iframe at:
```
page-builder.leadconnectorhq.com/location/{locationId}/page-builder/{pageId}
```
(That URL returns the SPA shell; the page model is fetched separately, below.)

---

## 2. The page model (what the builder loads + saves)

### Load the element model
```
GET /funnels/builder/page/data?pageId={pageId}
→ 200 {
  "sections": [ ... ],     // the page content
  "settings": {...}, "general": {...}, "pageStyles": "...", "trackingCode": {...},
  "fontsForPreview": [], "popups": [...], "popupsList": [],
  "funnelId", "stepId", "locationId", "pageId"
}
```
Also seen on load:
```
GET /funnels/builder/redis-key-data/{pageId}        → draft cache ({data:null} when none)
GET /funnels/builder/funnel-share-details/{funnelId}
GET /funnels/builder/prebuilt-section                → block/section catalog
GET /funnels/builder/prebuilt-section/{cat}/template/{a}/{b}
GET /funnels/builder/section-template
GET /funnels/custom-fonts , /funnels/domain/ , /custom-data/funnels
```

### Save the page — **authoritative endpoint**
```
POST /funnels/builder/autosave/{pageId}
body: {
  "funnelId": "<funnelId>",
  "pageData": { sections, settings, general, pageStyles, trackingCode, fontsForPreview, popups, popupsList },
  "pageVersion": <int, increments each save>,
  "pageType": "draft",
  "manualSave": true,        // true on explicit save, false on autosave tick
  "integrations": { "videoBackground": false, "blogMeta": {...}, "customCode": <count>, "popup": false }
}
→ 201 {
  "pageDataUrl": "funnel/{funnelId}/page/{pageId}/page-data-<uuid>",
  "pageDataDownloadUrl": "https://firebasestorage.googleapis.com/.../page-data-<uuid>..."
}
```
Large page models are stored as a blob in Firebase Storage; the response returns its URL.

### Other save/sync endpoints (observed)
```
POST /funnels/builder/prebuilt-section/sync/changes   { pageData, locationId, write, isPublished, pageId }
POST /funnels/builder/element-template/sync/changes    { locationId, pageData, write, pageId }
POST /funnels/builder/global-sections/{funnelId}       { version, sectionData }
POST /funnels/funnel/onunload-builder                  (best-effort save on tab close)
```
`sync/changes` requires a non-empty `pageData` object (422 "pageData should not be empty"
otherwise). `write:false` = sync draft; `write:true` = commit. For programmatic writes prefer
**`autosave`** (clean, single, authoritative).

---

## 3. `pageData` schema (the content model)

```
pageData = {
  sections: [ Section ],
  settings:  { typography{fonts,colors}, background{bgImage,backgroundColor}, percentWidth[...] },
  general:   { colors[ {label,value} ], rootVars{ "--primary":..., ... }, fontsForPreview[], customFonts[] },
  pageStyles: "<compiled CSS string: :root{--primary:..} + base CSS>",   // global/custom CSS surface
  trackingCode: { headerCode: "<head HTML/JS/CSS>", footerCode: "<body-end HTML/JS/CSS>" },
  fontsForPreview: [], popups: [Popup], popupsList: []
}
```

### Section (`c-section`)
```jsonc
{
  "id": "section-XXXX",
  "metaData": {
    "id": "section-XXXX", "type": "section", "tagName": "c-section", "meta": "section",
    "title": "Section", "child": [],
    "class": { "width": { "value": "fullSection" } },
    "styles": { padding*, margin*, backgroundColor, background, border*, boxShadow, borderRadius ... },
    "extra": { sticky, visibility{hideDesktop,hideMobile}, bgImage{mediaType,url,videoUrl,...},
               allowRowMaxWidth, customClass, elementScreenshot },
    "wrapper": {}, "mobileStyles": {}, "mobileWrapper": {}
  },
  "elements": [ Row ],                 // nested content lives here
  "sequence": 0,
  "pageId", "funnelId", "locationId",
  "general": { colors, rootVars, sectionStyles: "<compiled CSS for this section>", customFonts }
}
```

### Nesting: section → row → column → element
- Row: `{ type:"row", meta:"row", tagName:"c-row", child:[Column] }`
- Column: `{ type:"col", meta:"col", tagName:"c-column", noOfColumns, child:[Element] }`
- Dropping an element into an empty section auto-creates the row+column wrappers.

---

## 4. Custom code — THREE injection surfaces ⭐

This is the "bring in custom CSS / entire websites" capability.

### (a) Custom Code **element** (`c-custom-code`) — embed HTML/CSS/JS as a block
```jsonc
{
  "id": "custom-code-XXXX", "type": "element", "meta": "custom-code",
  "tagName": "c-custom-code", "title": "Custom Code", "tag": "", "child": [],
  "extra": {
    "nodeId": "ccustom-code-XXXX",
    "customCode": { "value": "<!-- ENTIRE HTML/CSS/JS WEBSITE STRING GOES HERE -->" },
    "visibility": { "value": { "hideDesktop": false, "hideMobile": false } },
    "customClass": { "value": [] }
  },
  "class": {}, "styles": {}, "customCss": [],
  "wrapper": { marginTop/Bottom/Left/Right, width{value:"auto"}, height{value:"auto"} }
}
```
👉 **`extra.customCode.value`** holds the arbitrary HTML/CSS/JS. Drop one (or more) into a
section's column to embed a full self-contained site/widget. Found in the Insert-Element catalog
as **"Code"** (Elements category).

### (b) Page **Tracking Code** (head / body-end) — site-wide scripts/styles
Toolbar `</>` icon → "Tracking Code" modal (Header / Footer tabs).
Persisted as `pageData.trackingCode = { headerCode, footerCode }`.
Use for global `<script>`, `<style>`, meta tags, analytics, fonts.

### (c) Page **custom CSS** — `pageData.pageStyles`
A compiled CSS string (`:root{--primary:..}` + base rules). Append custom CSS rules here for
page-wide styling.

**Recipe — "deploy an entire website into a GHL funnel page":**
1. `create funnel` → funnelId
2. `create-step` (blank `optin_funnel_page`) → pageId
3. Build `pageData` = one `c-section` → `c-row` → `c-column` → `c-custom-code` whose
   `extra.customCode.value` = your full HTML document (or split: CSS/JS into `trackingCode`).
4. `POST /funnels/builder/autosave/{pageId}` with `manualSave:true`.
5. Publish (below) or connect a domain.

---

## 5. Insert-Element catalog (the "blocks")

Left **Quick Add** panel (toolbar `+`), with a search box. Categories + sidebar:
`Quick Add · Sections · Rows · Elements · Prebuilt Sections · Saved Assets · Widget Marketplace
· Buttons · Forms And Surveys · Social Media Icons · Countdown Timers · Images · Progress Bar`.

- **Rows:** 1–6 Column layouts.
- **Text:** Headline, Sub-Headline, Paragraph, Bullet list, Rich Text.
- **Form:** Button, Form.
- **Blog:** Blog Posts, Category Navigation, Social Share, Subscribe.
- **Media:** Image Slider, Video, Image, FAQ, Photo Gallery, Logo.
- **Advanced:** **Code**, Survey, Calendar, Map, SVG, Reviews, Number Counter.
- **Timers:** Countdown, Minute Timer, Day Timer.
- **Misc:** Navigation Menu, Divider, Progress Bar, Image Feature, Social Icons.
- **Commerce:** 2 Step Order, 1 Step Order, Order Confirmation.
- **Prebuilt Sections:** server-served section templates (`/funnels/builder/prebuilt-section...`).

---

## 6. AI in the builder

The builder embeds three AI micro-frontends (served from `appcdn.leadconnectorhq.com`):
`ai/copilot`, `crm/content-ai`, and a funnel-ai service. Endpoints observed:
```
GET  /funnel-ai/sessions/pages/{pageId}/active           (404 when no active session)
GET  /funnel-ai/copilot/assist-preference/{pageId}
GET  services.leadconnectorhq.com/copilot/ask-ai/locations/{loc}/users/{user}/sessions
GET  services.leadconnectorhq.com/copilot/ask-ai/scheduled-tasks , /dictation/info
GET  services.leadconnectorhq.com/ai-wrapper/plan/location , /ai-wrapper/plan/company
GET  backend.leadconnectorhq.com/saas-billing-v2/billing-config/LOCATION/{loc}/funnelAI
GET  .../billing-config/LOCATION/{loc}/contentAI
```
UI surfaces: the **"Ask AI"** side panel (Assist + Build tabs; fields: Name, Business Niche,
Goal, Target Audience, Offer → Generate/Customize), the canvas **"Generate with AI"** button,
and **"Build with AI"** at funnel-creation time. A funnel-ai *session* is created first
(`/funnel-ai/sessions/...`), then generation streams into it. (Exact generate POST body not yet
captured — needs an active billing/session; capture next pass. As a robust Tier-3 fallback,
drive the in-UI AI builder with a prompt instead of reconstructing internal JSON.)

---

## 7. Publish / preview / domain
- Preview (no domain): `https://sites.leadconnectorhq.com/preview/{pageId}`
- Publish: builder **Publish** button (does a full save + publish; pageType flips off `draft`).
- Domains: `GET /funnels/domain/`, builder "Connect Domain".

---

## 8. Proposed CLI capabilities (`src/tier2/funnels.ts`)
Wrap the above as typed functions (each = one capability, reused by CLI + MCP + skill):
- `listFunnels(loc)`, `createFunnel(loc, name, type)`, `fetchFunnel(funnelId)`
- `createStep(funnelId, {name,type})` (generates the step UUID)
- `getPageData(pageId)` , `savePage(pageId, funnelId, pageData, {manualSave})` → autosave
- High-level: `injectCustomCodePage(loc, {funnelName, html, css?, js?})` →
  create funnel → create step → assemble `pageData` (c-custom-code + trackingCode/pageStyles) →
  autosave. The headline "build any website inside GHL" capability.
- All writes go through the global `--dry-run` + safe-mode gate (use `previewRequest`-style preview).
- Auth: `token-id` header from the harvested `custom-firebase-token`.

---

## 9. ✅ CONFIRMED LIVE (2026-06-27, pass #2) — full element catalog + rename + proven build

Everything below was executed end-to-end against the user's own Master Snapshot
(funnel `dCBpIGTOhX9E6xK9D4Mv` "RLU Recon Super Test", page `Fl8Ft3pNlnK1S5N6wPci`).
All calls run in-session (Playwright harvests the live `token-id`, then `fetch`es
`backend.leadconnectorhq.com` from inside the page). Driver scripts:
`scripts/build-site.mjs`, `scripts/rename-probe.mjs`, `scripts/ui-rename.mjs`,
`scripts/learn-builder.mjs`, `scripts/learn-gaps.mjs`, `scripts/preview-shot.mjs`,
`scripts/ghl-api.mjs` (reusable in-session backend caller).

### 9.1 ⭐ Build an entire website with ZERO drag-drop — PROVEN
The page ships with one empty `c-custom-code` element. Set its `extra.customCode.value` to a
full self-contained HTML/CSS/JS document and autosave — it renders live. No UI automation needed
beyond harvesting the token.
```
GET  /funnels/builder/page/data?pageId={pageId}              → model
   find the element where tagName==='c-custom-code'
   set el.extra.customCode = { value: "<full HTML/CSS/JS site>" }
POST /funnels/builder/autosave/{pageId}
   body { funnelId, pageData:{sections,settings,general,pageStyles,trackingCode,
                              fontsForPreview,popups,popupsList},
          pageVersion:1, pageType:"draft", manualSave:true,
          integrations:{ videoBackground:false, blogMeta:{}, customCode:<count>, popup:false } }
   → 201 { pageDataUrl, pageDataDownloadUrl }   // model stored as a Firebase Storage blob
VERIFY  GET page/data again → custom-code value persisted
RENDER  https://sites.leadconnectorhq.com/preview/{pageId}   → site renders (no Publish needed)
```
**`pageVersion` finding (IMPORTANT — confirmed):** saves are **highest-version-wins**. A fresh
draft accepts `pageVersion:1`. After the in-app builder has autosaved a few times its internal
counter climbs (≈2,3,4…); a programmatic save with a *lower or equal* version returns 201 but is
silently discarded (stale-loses). **To reliably overwrite, send a very high `pageVersion`
(e.g. `1000000`)** — it always wins and the builder simply continues from there. `redis-key-data`
did not expose the live counter, so don't depend on reading it; just send a high number.
Built site: `assets/supertest-site.html` (hero + animated stats + feature grid + gradient CTA +
footer), 9.8 KB, verified rendering at the preview URL. Cleanup/overwrite proven by
`scripts/finalize-site.mjs` (reduced 3 sections → 1 pristine website section with pv=1000000).

### 9.2 ⭐ Rename a funnel / set funnel-level settings — `update-settings`
Public-API guesses (`PUT/POST /funnels/funnel/{id}`, `/update`, `/update/{id}`) all 404. The real
endpoint (captured from the Settings UI):
```
POST /funnels/funnel/update-settings
body: {
  locationId, funnelId,
  funnelName: "RLU Recon Super Test",     // ← the rename
  funnelPath: "/rlu-recon-delete-me",     // URL slug (independent of name; not auto-updated)
  domainId: "", faviconUrl: "",
  headTrackingCode: "", bodyTrackingCode: "",   // FUNNEL-wide tracking (vs per-page trackingCode)
  allowPaymentModeOption: true, paymentMode: true, chatWidgetId: "",
  imageOptimization: true, isGdprCompliant: false, isOptimisePageLoad: true,
  stopAllSplitTestsAndReset: null, requireCreditCard: true, storeCurrencyFormatting: false
}
→ 201   // verified: funnel/list now returns funnelName "RLU Recon Super Test"
```
Send the full settings object (echo current values for fields you're not changing). This one call
also controls favicon, custom domain binding, GDPR, payment mode, and funnel-wide tracking code.

### 9.3 ⭐ Native element schemas (captured by drag → GET-diff)
The page model is **flat per section**: `section.elements[]` is a flat list of nodes
(`c-row`, `c-column`, then the leaf elements); parent→child is by **string-id reference**
(`row.child=["col-…"]`, `col.child=["<elementId>"]`). To add a native element programmatically:
append the node to `section.elements` AND add its id to its parent column's `child` array.

Common element shape: `{ id, type:"element", tagName, meta, title, child:[], extra:{…}, class:{…animation},
styles:{…}, wrapper:{margins,width,height}, customCss:[] }`. The editable content lives in `extra`:

| Element | tagName | meta | Content field(s) in `extra` |
|---|---|---|---|
| Headline | `c-heading` | `heading` | `text.value` (HTML) — same shape as sub-heading, larger default font |
| Sub-Headline | `c-sub-heading` | `sub-heading` | `text.value`="<h2>…</h2>", `desktopFontSize`/`mobileFontSize`, `typography`="var(--headlinefont)", `inlineTypographies`, `icon` |
| Paragraph | `c-paragraph` | `paragraph` | `text.value` (HTML), `desktopFontSize`(15), `typography`, `inlineTypographies` |
| Button | `c-button` | `button` | `text.value`, `subText`, `action.value` (`openPopup`\|`visitWebsite`\|`downloadFile`\|`scrollToElement`\|`goToStep`\|`call`\|`email`\|sale/product), `visitWebsite.value{url,newTab}`, `phoneNumber`, `emailAddress`, `productId`, `popupId`, `iconStart`/`iconEnd` |
| Image | `c-image` | `image` | `imageProperties.value{url,altText,compression}`, `imageActions.value` (`none`\|link\|popup\|…), same action fields as button |
| Divider | `c-divider` | `divider` | `dividerProperties.value{width,height,borderStyle,align,color}` |
| Custom Code | `c-custom-code` | `custom-code` | `customCode.value` (full HTML/CSS/JS) ← §9.1 |

Text elements (`c-heading`/`c-sub-heading`/`c-paragraph`) carry rich `styles` (color
`var(--text-color)`, `fontWeight{value,desktop}`, alignment, line-height) and entrance-animation
keys under `class` (`entranceAnimation`, `animationScale/Duration/Delay/Easing`). All colors are
CSS vars resolved from `general.rootVars` / `pageData.settings.typography.colors`.
Full captured JSON: `~/.rlu-ghl/sessions/default/explore/funnel-builder/learn/{element-schemas,gap-schemas,final-model}.json`.

### 9.4 Builder UI map (left panel + top toolbar)
**LEFT panel** (toolbar `+` "Add Elements") — category rail + a search box, content grouped:
- Categories: `Quick Add · Sections · Rows · Elements · Prebuilt Sections · Saved Assets(New) ·
  Widget Marketplace · Buttons · Forms And Surveys(New) · Social Media Icons · Countdown Timers ·
  Images · Progress Bar`.
- Quick Add tiles: **Rows** 1/2/3/4/5/6 Column · **Text** Headline, Sub-Headline, Paragraph,
  Bullet list, Rich Text(New) · **Form** Button, Form · **Blog** Blog Posts, Category Navigation,
  Subscribe to Mailing List · **Media** Image Slider, Video, FAQ, Photo Gallery, Testimonials(New) ·
  **Advanced** Code, Survey, Map, SVG, Number Counter(New), QR Code(New) · **Timers** Countdown,
  Minute Timer · **Nav** Navigation Menu(New), Divider, Image Feature, Social Icons ·
  **Commerce** 2 Step Order, 1 Step Order.

**TOP toolbar** (icon row at y≈72, left→right) — x-coords are stable click targets:
| x | icon | opens |
|---|---|---|
| 24  | `+`     | Quick Add / Add Elements (left panel) |
| 56  | ✨ purple | Ask AI panel (Assist/Build) |
| 88  | layers  | Layers / element tree |
| 119 | doc     | Page list / templates |
| 152 | `</>`   | **Tracking Code modal** (Header/Footer tabs → `pageData.trackingCode{headerCode,footerCode}`) |
| 183 | present | Mobile/desktop section toggle |
| 215 | `T`     | Typography / theme fonts |
| 247 | droplet | Colors / theme palette |
| 279 | panel   | Section background |
| 311 | grid    | Spacing/layout |
| 343 | image   | Page background image |
| 375 | wheel   | Branding / global theme |
| 423 | split   | Toggle left sidebar |
| ~672| `Home ▾`| Page (step) selector |
| 760 / 793 | monitor / phone | Desktop / mobile preview toggle |
| 1363| keyboard| Shortcuts |
| 1429| clock   | Revision history |
| 1487/1519 | ↶ / ↷ | Undo / redo |
| 1570| sliders | Page settings (SEO, favicon, custom CSS/code) |

Top-right: 👁 preview · 💾 save · **Publish** (full save+publish, flips off `draft`).

### 9.5 The THREE custom-code surfaces (all confirmed in UI this pass)
1. **Element** `c-custom-code` → `extra.customCode.value` (renders inline as "Custom HTML/Javascript"
   block; in the edit canvas it shows a placeholder, renders fully in preview). ← best for full sites.
2. **Page Tracking Code** modal (`</>`) → `pageData.trackingCode{headerCode,footerCode}` (site-wide
   `<head>` / pre-`</body>` scripts & styles). Header code I injected persisted across the session.
3. **Funnel-wide tracking** → `update-settings` `headTrackingCode`/`bodyTrackingCode` (§9.2),
   applies to every page in the funnel.
Plus `pageData.pageStyles` (compiled CSS string) for page-wide CSS, and per-element
`styles`/`customCss[]` for scoped styling.

---

## 10. NATIVE-ELEMENT BUILD — render requires a builder compile (CONFIRMED LIVE 2026-06-27)

Goal: build pages from native GHL elements (c-heading/sub-heading/paragraph/button/image/
divider) via API, no `c-custom-code`. Findings (funnel `RLU Native Multi-Step Demo`
`nKaJwTmhQeMfYh8rgIKi`, page `yBcvPJKgeGFdxjhRWIjt`):

- **`create-step` returns the new pageId** directly: `resp.page._id` (also
  `resp.page._ref._path.segments[1]`). No need to re-fetch the funnel. New page also reports
  `_maxPageVersion` (was 30 here) — still overridden by our highest-wins 1000000.
- **A page created purely via API does NOT render in the preview**, even though
  `autosave` returns 201 and a re-GET shows the section/elements present. The preview at
  `sites.leadconnectorhq.com/preview/{pageId}` is a **Nuxt SSR app** that renders from a
  **server/client-COMPILED artifact** (its payload exposes `pageData.elements`), NOT from the
  raw builder `sections` JSON. Direct API autosave never triggers that compile → preview is blank.
- **The server does NOT compile `section.general.sectionStyles` on autosave.** Saving with
  `sectionStyles:""` re-GETs as `""` (length 0). So you cannot rely on the backend to generate
  the scoped CSS (`:root{vars} .hl_page-preview--content .<elId>{…}`) from element `styles`.
- **Why pass-#2 custom-code rendered but native didn't:** the recon page had already been
  compiled by the real builder; injecting into an existing `c-custom-code` element re-uses that
  compiled shell. A brand-new API page has no compiled artifact at all.
- ✅ **PROVEN HYBRID RECIPE (reliable):** (1) API-inject the native model — push
  section{metaData,elements:[row,col,…leaves],general} into `pageData.sections`, autosave
  `pageVersion:1000000`. (2) Open the page in the real builder (funnel → **Edit** →
  `page-builder.leadconnectorhq.com` iframe). The builder **loads the API-injected elements**
  (verified: canvas showed the injected `c-heading`). (3) Press **Ctrl+S** — the builder
  compiles client-side + uploads. (4) Preview now renders the native element (verified text:
  "Build Native. No Custom Code."). Driver: `scripts/builder-compile.mjs`; model builder:
  `scripts/native-build.mjs` (heading/row/col/section makers mirror captured schemas).
- **Implication for a pure-API path:** to render native pages WITHOUT touching the builder you
  must replicate the builder's CSS compiler (generate `sectionStyles` per element id + full
  theme `:root` vars) AND whatever flat `elements` artifact the SSR renderer consumes — fragile.
  The hybrid (API model + one builder Ctrl+S) is the dependable route today.

## 11. EMAIL SEND via PUBLIC API (Tier-1, CONFIRMED LIVE 2026-06-27)

Send any link/site to an email recipient through GHL (services.leadconnectorhq.com, Bearer PIT):
1. `POST /contacts/upsert {locationId, email, firstName}` → `contact.id`.
2. `POST /conversations/messages {type:"Email", contactId, subject, html, emailTo}` → 201
   `{messageId, emailMessageId, conversationId, msg:"Email queued successfully."}`.
3. Verify delivery: `GET /conversations/messages/email/{emailMessageId}` →
   `emailMessage.status` (saw `"sent"`, direction `outbound`, full html body echoed).
Note: `GET /conversations/messages/{id}` (non-email path) 400s for an email id — use the
`/email/` path. Script: `scripts/send-preview-email.mjs <toEmail> <url>` (redacts the PIT).
Proven: emailed `preview/Fl8Ft3pNlnK1S5N6wPci` to you@example.com, status `sent`.

## 12. AI PAGE GENERATION endpoint (CAPTURED LIVE 2026-06-27)

GHL "Build with AI" (funnels list → purple **Build with AI** button) auto-creates a funnel+step,
opens the builder with the **Ask AI** panel, which has two tabs: **Assist** (structured form) and
**Build** (free prompt, placeholder "Plan, build, modify anything…"). Switch to **Build**, type
the prompt (use real key events — `type()` not `fill()`), Send. Captured calls, in order:
1. `POST /funnels/funnel/create {locationId,name,type}` and `POST /funnels/funnel/create-step …`
2. `POST /funnel-ai/copilot/build-mode/tags {query, locationId}` — classifies the prompt.
3. **`POST /funnel-ai/copilot/create-page`** — the generator. Body:
   `{message, locationId, funnelId, pageId, versionId:null, locale:"en_US", pageData:{
   elements:[{id:"hl_main",child:[]}], selectedElementId:"", general:{colors[],fontsToLoad[],
   pageStyles:"",customFonts[]}, typographySettings:{fonts{headlineFont,contentFont},colors},
   cssVariables:{--inter,--space-grotesk,--headlinefont,…}, backgroundSettings}}`.
   Host `backend.leadconnectorhq.com`, `token-id` auth. It generates native sections (assembled
   from prebuilt sections, see below) into the page → renders. Programmatic path:
   create funnel+step, then POST create-page with the message + a base pageData/cssVariables seed.
   Driver (UI/Tier-3): `scripts/ai-buildtab.mjs`. Tags+plan: `/ai-wrapper/plan/company` is
   billing/promo only (not generation).

**Prebuilt sections library** (styled native sections, ship WITH compiled CSS — no compiler
needed): `GET /funnels/builder/prebuilt-section?locationId=` → list of templates (Welcome, About,
Team, Testimonials, Footer, hero, …) each with `_id`. `GET /funnels/builder/section-template?
locationId=&limit=&offset=` → saved sections. These are the cleanest pure-API route to styled
native pages.
