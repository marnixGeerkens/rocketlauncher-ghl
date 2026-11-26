# Dashboards & Widgets — `reporting/dashboards` (Tier 2, internal)

> Decoded read-only from the user's own session (DevTools capture + direct token reads — NOT
> fabricated). Host: `backend.leadconnectorhq.com/reporting/dashboards`. Auth = harvested User
> JWT (`channel: APP`, `source: WEB_USER`, `version: 2021-07-28`). All list/get/widget-catalog
> reads are CONFIRMED live (HTTP 200). The create/save/delete WRITE endpoints are NOT yet
> captured — see "Writes (not yet captured)" — do **not** guess them.

## The data model (confirmed)
A **dashboard** is metadata + two parallel arrays returned by `GET /reporting/dashboards/{id}`:
- `data.dashboard` — `{_id, title, type, isShared, isDefault, isPrivate, hasCustomWidgets,
  pageOrder, themeConfig, quickFilters, widgetPreferences, locationId, companyId, ownerId, …}`
- `data.widgets[]` — the **widget definitions** (what each widget computes). Per widget:
  `{_id, identifier, module, moduleName, group, chartType, title, apiConfig:{path,method},
  options:{aggregations[], breakdowns[], dateProperty, dateRangeOverride, filters[]},
  savedOptionPairs[]}`.
- `data.dashboardWidgets[]` — the **layout/placement** linking a widget to a grid cell:
  `{_id, dashboardId, widgetId, layout:{x,y,w,h,minW,minH,cellHeight,noResize}}`.
- `data.widgetPreferences` / `data.dashboardPreferences` — per-user view prefs.

So: **dashboard = N widget configs (`widgets`) + N placements (`dashboardWidgets`)**, joined by
`widgetId`. A widget renders by POSTing its `options` (aggregations + filters + date range) to its
`apiConfig.path`; the response is the chart data.

## Read endpoints (CONFIRMED 200)
- `GET /reporting/dashboards?locationId={loc}` → `{data:{defaultDashboardId, dashboard[], sharedDashboards[]}}`
  (each: `{_id, title, isDefault, isFavorite}`).
- `GET /reporting/dashboards/{id}?locationId={loc}` → full dashboard (model above).
- `GET /reporting/dashboards/{id}/permissions?locationId={loc}` → share/permission info.
- `GET /reporting/dashboards/{id}/user/quick-filters?locationId={loc}` → saved quick filters.
- `GET /reporting/dashboards/widgets-definitions?locationId={loc}` → **the full widget catalog**
  (547 KB; structure below).
- `GET /reporting/dashboards/internal-ref/{users|calendars|pipelines|funnels|websites|tags|contacts|…}`
  → option sources for filter dropdowns.
- Widget DATA queries (POST, return chart data — one per data module, see below), e.g.
  `POST /reporting/dashboards/crm/contacts?locationId={loc}` body = the widget's `options`.

## Widget catalog (`widgets-definitions` → `data`)
Keys: `filters, advancedFilters, groups, aggregations, breakdowns, definitions,
objectWidgetDefinitions, dateProperty, dateRangeOverride, layoutProperties, tableColumns,
comparisonDateProperty, customObjectDefinitions, moduleHiddenScope`.

**`definitions`** — 21 data modules; each is an array of pre-built widget templates. Module → widget
count and its data endpoint (`POST /reporting/dashboards/dashboards/...`):

| module | widgets | data endpoint (POST) |
|---|---|---|
| crm-contacts | 17 | `/crm/contacts` |
| crm-opportunities | 17 | `/crm/opportunities` |
| crm-emails | 11 | `/crm/emails` |
| crm-sms | 5 | `/crm/sms` |
| crm-conversations | 12 | `/crm/conversations` |
| crm-conversations-sla | 4 | `/crm/conversations-sla` |
| automation-appointments | 18 | `/automations/appointments` |
| automation-appointments-services | 12 | `/automations/appointments/...-services` |
| automation-appointments-rentals | 10 | `/automations/appointments/...-rentals` |
| leadgen-funnel-stats | 13 | `/leadgen/funnel-stats` |
| leadgen-social-planner | 18 | `/leadgen/social-planner` |
| leadgen-payments-transactions | 8 | `/leadgen/payments/...-transactions` |
| leadgen-payments-subscriptions/orders/invoices/refunds | 2/2/3/2 | `/leadgen/payments/...` |
| revex-calls | 13 | `/revex/calls` |
| automation-admanager-fb-ads | 16 | `/automation/admanager/fb-ads` |
| automation-admanager-google-ads | 11 | `/automation/admanager/google-ads` |
| external-google-analytics | 13 | `/external/google-analytics` |
| custom (pre-built "General" KPI cards) | 15 | (computed client-side / mixed) |

**`chartType`** values: `numeric, bar, line, donut, horizontal_bar, table, custom, objectWidget`.
**`aggregations`**: count, sum, avg, min, max etc. over a `field`, with `breakdowns[]` (group-by) and
rich `filters[]` (AND/OR groups; operators eq/ne/in/nin/gt/gte/contains/exists/…). `dateProperty` +
`dateRangeOverride` (today, yesterday, last_30_days, custom) + `comparisonDateProperty` for deltas.

## Custom elements = "object widgets" (`objectWidgetDefinitions`, 4 types)
These are the **non-data, design/embed widgets** — the "custom HTML element" surface:
- **`object-embed`** ("Embed") — **the custom-code element.** `objectWidgetOptions.type` =
  `url` | `iframe`; `content` holds either an **`iframe`** HTML snippet or a **`url`**. → embed ANY
  external page / iframe (e.g. a custom panel, a voice-commander UI, a Vibe-hosted micro-app) **inside
  a GHL dashboard**.
- **`object-image`** ("Image") — `{imageUrl, imageFit, hideTitle}`. (The RocketLauncher logo banner on
  the default dashboard is exactly this — confirmed persisted shape.)
- **`object-title`** ("Title") — `{titleType, title, textColor, backgroundColor, textAlign}`.
- **`object-textbox`** ("Text Box") — `{content}` rich text.

A saved object widget persists as a normal `widgets[]` entry with `chartType:"objectWidget"`,
`module:"object-widget"`, `identifier:"object-<type>"`, and a flattened `objectWidgetOptions` (the
`object-image` example: `{title, imageUrl, imageFit, hideTitle}`). The `object-embed` persisted shape
(how `type`+`content` flatten) needs ONE create-capture to confirm — do not fabricate it.

## Account-wide custom code (`marketplace/custom-script`)
- `GET https://services.leadconnectorhq.com/marketplace/custom-script/{companyId}` — the
  agency/company **custom JS/CSS injection** surface (loads on every page of the sub-account). With a
  **location-scoped** user token this returns **401 "not authorised to access this company"** → it is
  **agency/company-scoped** (needs an agency-level token). This is the separate, broader hook for
  injecting persistent custom code (incl. a global voice commander) — distinct from per-dashboard
  `object-embed`.

## Writes (DECODED — reversible capture on a throwaway dashboard, live-verified)
> Header recipe for ALL reporting writes: `authorization: Bearer <userJWT>`, `channel: APP`,
> `source: WEB_USER`, **`version: 2021-04-15`**, **`x-reporting-api-version: 3`**. The wrong
> `version` header is what yields `dashboard_version_error` "Please refresh".

- **Create** — `POST /reporting/dashboards?locationId={loc}` body
  `{locationId, title, permissionAccess:[{role:'agency_user'|'account_admin'|'account_user',
  permission:'no-access'}], isPrivate:true}` → `201 {data:{_id,…}}`. Creates an empty dashboard.
- **Save / add-edit-remove widgets** — `PUT /reporting/dashboards/{id}?locationId={loc}` body
  `{title, activityBuffer:{create?:[…], update?:[…], delete?:[…]}, layout:[…], themeConfig, version}`:
  - `activityBuffer.create` = array of `{ "<newWidgetId>": { …widget config…, layout:{x,y,w,h,…},
    dashboardWidgetId:"<placementId>" } }`. Widget id + placement id are **client-generated 24-hex**
    (Mongo ObjectId style). For an **object-embed** the config is `{chartType:"objectWidget",
    identifier:"object-embed", module:"object-widget", moduleName:"Object", title,
    objectWidgetOptions:{title, type:"url"|"iframe", textInput:"<url or iframe HTML>", hideTitle:false}}`.
  - `layout` = the full grid: each entry `{id:"<placementId>", x,y,w,h,minW,minH,cellHeight:"54px",
    noResize}` (existing placements + the new one).
  - `themeConfig` **must be complete** — `dashboardTheme:{themeName,titleColor,backgroundColor,
    metricColor,linkColor}` + `widgetTheme:{}`. Empty color strings → `422`. Default captured:
    `titleColor #101828, backgroundColor #FFFFFF, metricColor #334155, linkColor #2970ff`.
  - `version` = the dashboard's current `__v` (optimistic lock; bumped each save).
- **Delete** — `DELETE /reporting/dashboards/{id}?locationId={loc}` body `{locationId, version}`
  (version = current `__v`) → `200 {data:{…,deleted:true}}`.
- **Rename** = a Save PUT with the existing `layout` + new `title` + empty `activityBuffer`.

These are wired as gated CLI commands (`dashboard create|embed|rename|delete`, `--dry-run`/`--yes`)
in `src/tier2/dashboards.ts`. Verified live end-to-end: create → add object-embed (status 200,
widget present) → delete. Harnesses: `scripts/capture-dash-{create,widgets,delete}.mjs`,
`scripts/probe-dashboard.mjs` (gitignored output under `~/.rlu-ghl`).

## Data widgets — real reporting tiles (live-captured shapes)
> A data widget renders by POSTing its `options` to `apiConfig.path`. Captured the 3 chart
> archetypes (numeric / donut / line) on throwaways — these are the exact persisted shapes.

Widget object inside `activityBuffer.create` (one `{ "<widgetId>": {…} }` per widget):
`{chartType, group, identifier, module, moduleName, locationId, title, apiConfig:{path,method:'POST'},
options, externalDataConfig:null, version:0, dashboardId, dashboardWidgetId:'<placementId>',
hasTrimmedFilters:false, deleted:false}`. Layout entry: `{x,y,w,h,minW,minH,noResize:false,
cellHeight:'54px', id:'<placementId>'}`.

The `options` envelope (differs only by chart archetype):
- **numeric (totals)** — `{aggregations:[{operator,field}], dateProperty, comparisonDateProperty:
  'dashboard_comparison_date_range', dateRangeOverride:{operator:'dashboard_date_range'},
  filters:[{group:'OR',filters:[]}]}`.
- **donut (by-X breakdown)** — base **+ `groupBy:{fields:['<dim>'], limit:10, orderBy:'desc'}`** (e.g.
  `socialAccountId`).
- **line (daily trend)** — base **+ `groupBy:{fields:['date'], limit:null, orderBy:null,
  groupFieldType:'time_series'}` + `breakdownBy:'daily'`** (weekly/monthly/quarterly/yearly also valid).

Wired as `addDataWidgets(locationId, id, placed[], ctx)` in `src/tier2/dashboards.ts` — appends N
data widgets in one save. This generalises to any of the 21 modules (funnel/ads/payments/calls…).

### Social Planner board — `dashboard build-social [title]`
The Social Planner module has 18 widgets = 6 metric families (posts, impressions, followers, likes,
comments, shares) × 3 views (total `numeric`, by-social `donut` w/ `groupBy socialAccountId`, daily
`line` time-series). `dateProperty:'date'`, `apiConfig.path:'/dashboards/leadgen/social-planner'`.
`buildSocialDashboard` creates a dashboard and lays out a curated **16-widget** board on a 12-col
grid: a KPI numeric row (y0) + per-metric donut+daily rows. **Live-verified** — built
"📱 Social Media Overview" with real data (Total posts 4, Total impressions 3.71K, Followers 14,
Total likes 34, Total comments 5, Total shares 21 + donuts/trends). Capture harnesses:
`scripts/capture-social.mjs`, `recon-widget-picker.mjs`, screenshot `shot-dashboard.mjs`.

## Master-snapshot relevance (the product)
The **New dashboard** wizard offers **Create blank / From template library / Clone existing** — the
distribution vectors for the RocketLauncher master snapshot (ship prebuilt KPI dashboards a buyer
installs). Clone + template-library endpoints are **not yet captured** (do not guess). The
**`object-embed`** element + the **Custom metrics** panel tab are the hooks to "pull in any API"
(ads/revenue native via the data modules; external systems like a Skool community via an embedded
URL/iframe or a custom metric).
