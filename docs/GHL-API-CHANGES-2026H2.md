# HighLevel public API changes, Aug - Nov 2026 (H2)

Source: live changelog https://marketplace.gohighlevel.com/docs/Changelog (Markdown at `/docs/Changelog.md`), all entries 2026-06-11 .. 2026-11-24
processed programmatically (the page is ~350k chars; first-pass block 2026-06-11 .. 2026-11-24 only, the file repeats itself for the legacy version).
Machine-readable source for endpoints: `/docs/llms/<version>/llms.txt` + one Markdown page per endpoint that embeds its OpenAPI operation
(no standalone openapi.json exists). `scripts/fetch-live-docs-openapi.mjs` ingests it (see "Pipeline" below).
Legend: handled = code/tests in this repo; catalogue = generated `official_*` tool reachable via `rlu-ghl call`, MCP `execute_operation`, `search_operations`.

## Version header (important)

API v3 launched 2026-06-11 (`Version: v3`, latest). 2023-02-21 / 2021-07-28 / 2021-04-15 expose the same older surface. New endpoints exist only in v3
and several v3 request shapes differ from the legacy ones, so the client must pin the version per call:
- Generated tools use `endpoint.versions[0]`; every endpoint ingested from the live docs is pinned to `v3` (handled, test: tests/live-api-2026h2.test.ts).
- `GET /opportunities/search`: camelCase params (`locationId`, `pipelineId`, ...) and `query` are v3-only. With the default `2021-07-28` header GHL answers 422
  ("property locationId should not exist"). Found by live probe; the previous camelCase change was only correct under v3. Now pinned to `Version: v3` (handled).

## Breaking / behaviour changes and how we handle them

| Date | Change | Status |
|---|---|---|
| 2026-11-10 | `status` enum lost `all` on POST /opportunities/, POST /opportunities/upsert, PUT /opportunities/{id}, PUT /opportunities/{id}/status (GET search still accepts it) | handled: `GHLOpportunityStatus` has no `all`; `GHLOpportunitySearchStatus` keeps it for the search filter only |
| 2026-11-13 | GET /opportunities/search: `query` added, `q` deprecated (ignored when both sent); POST /opportunities/search `query` max 75, `limit` 1..500 | handled: client sends `query` (trimmed to 75) |
| 2026-11-16/20 | `lostReasonId` accepted on opportunity status/update; response `pipeline` now required, extra response fields | handled: `update_opportunity_status` takes `lostReasonId`; response additions are non-breaking |
| 2026-11-10 | POST/PUT /opportunities/pipelines: `stages[]` items are objects with required `name`+`position` | n/a: we only read pipelines by hand; catalogue tool carries the new schema |
| 2026-11-24 | opportunity `name` maxLength 150 -> 255 | non-breaking |
| 2026-11-17 | contacts tag add/remove responses now always carry `tagsAdded`/`tagsRemoved` | non-breaking; types already optional |
| 2026-10-19 | Workflows public CRUD (11 endpoints, private beta, 403 WORKFLOW_API_NOT_ENABLED_FOR_LOCATION) | handled: catalogue + `workflow search/step-types/definition/api-validate/logs` CLI; `list_workflows`/`create_workflow` try Tier 1 first and fall through to the Tier-2 engine on that 403 (verified live: falls through) |
| 2026-11-05 | locations features: GET/PUT/PATCH /locations/{id}/features (v3 only); GET/PUT /locations/{id}/permissions removed from v3 | handled: catalogue + `location features` / `location features-set`; no hand-written code used /permissions |
| 2026-09-29 | Projects: `/members` endpoints removed (use `/users`), tasks scopes replaced by `projects/*`, `cursor` dropped from tasks list/search | no hand-written use (the `/projects/` paths in src/tier2/vibe.ts are the unrelated internal Vibe API); catalogue has the new `/users` endpoints |
| 2026-09-23 | Conversation AI agent response schema changes, new `customApi` action type | no hand-written use; catalogue schema refreshed only for endpoints not in the GitHub snapshot |
| 2026-09-10 | Marketplace GET rebilling-config deprecated | no hand-written use |
| 2026-11-04 | SaaS wallet-balance / complimentary-credits / wallet-transactions deprecated -> `/wallet/*` | no hand-written use; `/wallet/*` in catalogue + `wallet` CLI group |
| 2026-08-18 | Knowledge Base path prefix `/knowledge-base` -> `/knowledge-bases` (old prefix still works) | no hand-written use; catalogue has both |
| 2026-08-06 | GET /saas/locations: `companyId` query now required | no hand-written use (generated tool requires it) |
| 2026-08-25 | chat-widget settings enums restricted, `widgetId`/`useEmailField`/`aTwoPCompliance` removed from request | review before using chat-widget writes; we only call it from Tier-2 scripts |
| Aug-Nov | Ad publishing: Google/LinkedIn ads request fields became required, publishing-progress endpoint added | catalogue only |

## New endpoints worth knowing

contacts `POST /contacts/search/count` (verified live: returns `{count}`), `/wallet/*` (9), email campaign actions (archive/cancel/duplicate/pause/preview/resume/test/unarchive/validate,
variations, audience-options, sending-domains, recipients/estimate), email template duplicate/preview/test, countdown timers (6), affiliate manager (~35), courses
offers/products/enrollments/progress/import (~40), blogs `GET /blogs/posts/post/{postId}`, ad-publishing progress. All are in the catalogue (151 "endpoint added" entries below, 151 resolved to a tool).

## Pipeline

`npm run scan:ghl-api` now starts with `scripts/fetch-live-docs-openapi.mjs`: it reads `/docs/llms/v3/llms.txt`, fetches the Markdown page of every endpoint missing from the pinned GitHub
snapshot (0af86a4) and stores the embedded OpenAPI operation (params, scopes, resolved body schema) in a local JSON file. The scanner then merges them as
`live-docs:v3/...` supplemental endpoints (925 official = 677 GitHub + 248 live), the generator emits tools with those params, and `api-sources.lock.json` records them.
Endpoints that exist in both sources keep the GitHub definition (their v3 differences are not re-ingested; use `--all` on the fetch script to inspect).

## Full change list (breaking-relevant lines per endpoint, newest first)

Only endpoint additions, removals, deprecations, new required inputs, removed request fields/enum values and request-parameter additions are listed; response-only additions and scope shuffles are omitted.
`!` = marked breaking by the changelog, `+` = additive.

## 2026-11-24
## 2026-11-20
## 2026-11-19
**Opportunities**
- `POST /opportunities/`
    ! the `name` request property's maxLength was set to `150`
- `GET /opportunities/search`
    ! the `query` request parameter `order` was restricted to a list of enum values
- `POST /opportunities/upsert`
    ! the `name` request property's maxLength was set to `150`
- `PUT /opportunities/{id}`
    ! the `name` request property's maxLength was set to `150`
## 2026-11-18
## 2026-11-17
## 2026-11-16
## 2026-11-13
**Emails**
- `GET /emails/locations/{locationId}/campaigns/audience-options`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/archive`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/cancel`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/duplicate`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/pause`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/preview`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/resume`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/test`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/unarchive`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/validate`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/emails/{campaignId}/variations/{index}`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/campaigns/recipients/estimate`
    + endpoint added -- handled: tool in catalogue
- `GET /emails/locations/{locationId}/campaigns/sending-domains`
    + endpoint added -- handled: tool in catalogue
- `GET /emails/locations/{locationId}/campaigns/workflows/{campaignId}`
    ! added the pattern `^[a-fA-F0-9]{24}$` to the `path` request parameter `campaignId`
- `POST /emails/locations/{locationId}/templates/{templateId}/duplicate`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/templates/{templateId}/preview`
    + endpoint added -- handled: tool in catalogue
- `POST /emails/locations/{locationId}/templates/{templateId}/test`
    + endpoint added -- handled: tool in catalogue
## 2026-11-13
**Opportunities**
- `GET /opportunities/search`
    + `query` request parameter `q` was deprecated
- `POST /opportunities/search`
    ! the `query` request property's maxLength was set to `75`
    ! the `limit` request property's max was set to `500.00`
    ! the `limit` request property's min was set to `1.00`
    ! the `page` request property's min was set to `0.00`
## 2026-11-10
**Opportunities**
- `POST /opportunities/`
    ! removed the enum value `all` of the request property `status`
    ! the `monetaryValue` request property's min was set to `0.00`
- `GET /opportunities/lost-reason`
    ! for the `query` request parameter `limit`, the min was set to `0.00`
    ! for the `query` request parameter `skip`, the min was set to `0.00`
- `POST /opportunities/pipelines`
    ! added the new required request property `stages/items/name`
    ! added the new required request property `stages/items/position`
    ! the `stages/items` request property `type` changed from `string` to `object`
- `PUT /opportunities/pipelines/{pipelineId}`
    ! added the new required request property `stages/items/name`
    ! added the new required request property `stages/items/position`
    ! the `stages/items` request property `type` changed from `string` to `object`
- `POST /opportunities/upsert`
    ! removed the enum value `all` of the request property `status`
    ! the `monetaryValue` request property's min was set to `0.00`
- `PUT /opportunities/{id}`
    ! removed the enum value `all` of the request property `status`
    ! the `monetaryValue` request property's min was set to `0.00`
- `PUT /opportunities/{id}/status`
    ! removed the enum value `all` of the request property `status`
## 2026-11-06
## 2026-11-05
**Locations**
- `GET /locations/{locationId}/features`
    + endpoint added (scope `locations.features.read`) -- handled: tool in catalogue
- `PATCH /locations/{locationId}/features`
    + endpoint added (scope `locations.features.write`) -- handled: tool in catalogue
- `PUT /locations/{locationId}/features`
    + endpoint added (scope `locations.features.write`) -- handled: tool in catalogue
- `GET /locations/{locationId}/permissions`
    ! endpoint removed from `v3`, use `GET /locations/{locationId}/features` instead (legacy versions unaffected unless noted in the summary)
- `PUT /locations/{locationId}/permissions`
    ! endpoint removed from `v3`, use `PUT` or `PATCH /locations/{locationId}/features` instead (legacy versions unaffected unless noted in the summary)
## 2026-11-05
**Contacts**
- `POST /contacts/search/count`
    + endpoint added -- handled: tool in catalogue
## 2026-11-05
**Contacts**
- `POST /contacts/search`
    ! request property `searchAfter/items/` list-of-types was narrowed by removing types `number` from media type `application/json`
    ! the `pageLimit` request property's max was set to `500.00`
    ! removed `#/components/schemas/SearchFilterDto, #/components/schemas/SearchFilterGroupDto` from the `filters/items/` request property `oneOf` list
    ! the `filters/items/` request property `type` changed from `any` to `object`
## 2026-11-05
## 2026-11-04
**Saas Api**
- `GET /saas/companies/{companyId}/locations/{locationId}/wallet-balance`
    + endpoint deprecated
- `POST /saas/companies/{companyId}/locations/{locationId}/wallet-balance/complimentary-credits`
    + endpoint deprecated
- `POST /saas/companies/{companyId}/wallet-transactions`
    + endpoint deprecated
- `POST /saas/locations/{locationId}/wallet-transactions`
    + endpoint deprecated
**Wallet**
- `GET /wallet/balance`
    + endpoint added -- handled: tool in catalogue
- `POST /wallet/balance/complimentary-credits`
    + endpoint added -- handled: tool in catalogue
- `GET /wallet/billing-summary`
    + endpoint added -- handled: tool in catalogue
- `POST /wallet/transactions`
    + endpoint added -- handled: tool in catalogue
- `GET /wallet/transactions/{transactionId}`
    + endpoint added -- handled: tool in catalogue
- `GET /wallet/usage-records`
    + endpoint added -- handled: tool in catalogue
- `GET /wallet/usage-records/by-location`
    + endpoint added -- handled: tool in catalogue
- `GET /wallet/usage-records/top-products`
    + endpoint added -- handled: tool in catalogue
- `GET /wallet/usage-summary`
    + endpoint added -- handled: tool in catalogue
## 2026-11-03
## 2026-10-19
**Workflows**
- `POST /workflows/`
    + endpoint added -- handled: tool in catalogue
- `POST /workflows/definition/validate`
    + endpoint added -- handled: tool in catalogue
- `POST /workflows/search`
    + endpoint added -- handled: tool in catalogue
- `GET /workflows/step-types`
    + endpoint added -- handled: tool in catalogue
- `DELETE /workflows/{workflowId}`
    + endpoint added -- handled: tool in catalogue
- `GET /workflows/{workflowId}/definition`
    + endpoint added -- handled: tool in catalogue
- `PUT /workflows/{workflowId}/definition`
    + endpoint added -- handled: tool in catalogue
- `GET /workflows/{workflowId}/logs`
    + endpoint added -- handled: tool in catalogue
- `GET /workflows/{workflowId}/logs/aggregate`
    + endpoint added -- handled: tool in catalogue
- `PUT /workflows/{workflowId}/status`
    + endpoint added -- handled: tool in catalogue
## 2026-10-06
**Countdown Timer**
- `GET /countdown-timer/templates`
    + endpoint added -- handled: tool in catalogue
- `GET /countdown-timer/timers`
    + endpoint added -- handled: tool in catalogue
- `POST /countdown-timer/timers`
    + endpoint added -- handled: tool in catalogue
- `DELETE /countdown-timer/timers/{timerId}`
    + endpoint added -- handled: tool in catalogue
- `GET /countdown-timer/timers/{timerId}`
    + endpoint added -- handled: tool in catalogue
- `PATCH /countdown-timer/timers/{timerId}`
    + endpoint added -- handled: tool in catalogue
## 2026-09-29
**Ad Publishing**
- `PUT /ad-publishing/facebook/adsets`
    ! added `#/components/schemas/AdSetBudgetDTO` to the `budget` request property `allOf` list
## 2026-09-29
**Projects**
- `GET /projects/folders/{folderId}/members`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /projects/folders/{folderId}/users`
    + endpoint added -- handled: tool in catalogue
- `DELETE /projects/folders/{folderId}/users/{userId}`
    + endpoint added -- handled: tool in catalogue
- `GET /projects/lists/{listId}/members`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /projects/lists/{listId}/tasks`
    ! deleted the `query` request parameter `cursor`
- `GET /projects/lists/{listId}/users`
    + endpoint added -- handled: tool in catalogue
- `DELETE /projects/lists/{listId}/users/{userId}`
    + endpoint added -- handled: tool in catalogue
- `GET /projects/spaces/{spaceId}/members`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /projects/spaces/{spaceId}/users`
    + endpoint added -- handled: tool in catalogue
- `DELETE /projects/spaces/{spaceId}/users/{userId}`
    + endpoint added -- handled: tool in catalogue
- `POST /projects/tasks/search`
    ! removed `#/components/schemas/ProjectsSearchFilterDto, #/components/schemas/ProjectsSearchFilterGroupDto` from the `filters/items/oneOf[#/components/schemas/ProjectsSearchFilterGroupDto]/filters/items/` request property ...
    ! the `filters/items/oneOf[#/components/schemas/ProjectsSearchFilterGroupDto]/filters/items/` request property `type` changed from `any` to `object`
    ! removed the request property `cursor`
## 2026-09-24
**Courses**
- `DELETE /courses/enrollments`
    + endpoint added -- handled: tool in catalogue
- `POST /courses/enrollments`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/offers`
    + endpoint added -- handled: tool in catalogue
- `POST /courses/offers`
    + endpoint added -- handled: tool in catalogue
- `DELETE /courses/offers/{offerId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/offers/{offerId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/offers/{offerId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products`
    + endpoint added -- handled: tool in catalogue
- `POST /courses/products`
    + endpoint added -- handled: tool in catalogue
- `DELETE /courses/products/{productId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/assessments`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/assessments/{assessmentId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/assessments/{assessmentId}/review`
    + endpoint added -- handled: tool in catalogue
- `DELETE /courses/products/{productId}/assignments/{assignmentId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/assignments/{assignmentId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/categories`
    + endpoint added -- handled: tool in catalogue
- `POST /courses/products/{productId}/categories`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/categories/progress`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/categories/sequence`
    + endpoint added -- handled: tool in catalogue
- `DELETE /courses/products/{productId}/categories/{categoryId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/categories/{categoryId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/categories/{categoryId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/categories/{categoryId}/lessons/sequence`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/completions`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/enrollments`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/lessons`
    + endpoint added -- handled: tool in catalogue
- `POST /courses/products/{productId}/lessons`
    + endpoint added -- handled: tool in catalogue
- `DELETE /courses/products/{productId}/lessons/{lessonId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/lessons/{lessonId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/lessons/{lessonId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/lessons/{lessonId}/assignment`
    + endpoint added -- handled: tool in catalogue
- `POST /courses/products/{productId}/lessons/{lessonId}/assignment`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/lessons/{lessonId}/quiz`
    + endpoint added -- handled: tool in catalogue
- `POST /courses/products/{productId}/lessons/{lessonId}/quiz`
    + endpoint added -- handled: tool in catalogue
- `DELETE /courses/products/{productId}/quizzes/{quizId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/quizzes/{quizId}`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/products/{productId}/quizzes/{quizId}/questions`
    + endpoint added -- handled: tool in catalogue
- `PUT /courses/products/{productId}/quizzes/{quizId}/questions`
    + endpoint added -- handled: tool in catalogue
- `GET /courses/progress`
    + endpoint added -- handled: tool in catalogue
## 2026-09-23
## 2026-09-10
**Marketplace**
- `GET /marketplace/app/{appId}/rebilling-config/location/{locationId}`
    + endpoint deprecated
## 2026-09-07
**Affiliate Manager**
- `POST /affiliate-manager/affiliate-campaign/{locationId}/affiliate/{affiliateId}/move-campaign`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/affiliate-campaign/{locationId}/affiliate/{affiliateId}/referral-id`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/affiliate-campaign/{locationId}/campaign/{campaignId}/affiliate/{affiliateId}/suspension`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/affiliate-campaign/{locationId}/referral-id/validate`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/affiliate/{affiliateId}/payout-method`
    + endpoint added -- handled: tool in catalogue
- `POST /affiliate-manager/{locationId}/affiliate/{affiliateId}/payout-method`
    + endpoint added -- handled: tool in catalogue
- `DELETE /affiliate-manager/{locationId}/affiliate/{affiliateId}/payout-method/{payoutMethodId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/{locationId}/affiliate/{affiliateId}/payout-method/{payoutMethodId}`
    + endpoint added -- handled: tool in catalogue
- `PATCH /affiliate-manager/{locationId}/affiliate/{affiliateId}/payout-method/{payoutMethodId}/primary`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/affiliates`
    ! for the `query` request parameter `limit`, the max was set to `100.00`
    ! for the `query` request parameter `limit`, the min was set to `0.00`
    ! for the `query` request parameter `skip`, the min was set to `0.00`
- `POST /affiliate-manager/{locationId}/affiliates`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/{locationId}/affiliates/{affiliateId}`
    + endpoint added -- handled: tool in catalogue
- `DELETE /affiliate-manager/{locationId}/affiliates/{affiliateId}/customer/{customerId}`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/affiliates/{affiliateId}/customers`
    + endpoint added -- handled: tool in catalogue
- `PATCH /affiliate-manager/{locationId}/affiliates/{affiliateId}/customers/{customerId}/state`
    + endpoint added -- handled: tool in catalogue
- `POST /affiliate-manager/{locationId}/affiliates/{affiliateId}/lead/create`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/affiliates/{affiliateId}/lead/validate`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/{locationId}/affiliates/{affiliateId}/status`
    + endpoint added -- handled: tool in catalogue
- `POST /affiliate-manager/{locationId}/affiliates/{affiliateId}/tax-form`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/campaigns`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/campaigns/{campaignId}`
    + endpoint added -- handled: tool in catalogue
- `POST /affiliate-manager/{locationId}/commission`
    + endpoint added -- handled: tool in catalogue
- `DELETE /affiliate-manager/{locationId}/commission/{commissionId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/{locationId}/commission/{commissionId}/deny`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/{locationId}/commission/{commissionId}/status`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/commissions`
    ! the `query` request parameter `status` was restricted to a list of enum values
- `GET /affiliate-manager/{locationId}/country-bank-mapping`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/media`
    + endpoint added -- handled: tool in catalogue
- `DELETE /affiliate-manager/{locationId}/media/{mediaId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /affiliate-manager/{locationId}/media/{mediaId}`
    + endpoint added -- handled: tool in catalogue
- `GET /affiliate-manager/{locationId}/payouts`
    ! the `query` request parameter `status` was restricted to a list of enum values
## 2026-09-03
**Blogs**
- `PUT /blogs/posts/{postId}`
    ! the required `postId` path parameter is now declared — it was always required, but the specification omitted it, which made the operation uncallable from generated clients
- `GET /blogs/authors`
    ! the required `locationId` query parameter is now declared — it was always enforced, but the specification omitted it
    ! the response no longer documents `originId`, an internal identifier set only on imported records
- `GET /blogs/categories`
    ! the response no longer documents `originId`, an internal identifier set only on imported records
## 2026-08-25
**Chat Widget**
- `POST /chat-widget/`
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/chatType` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/dimensions/allOf[#/components/schemas/WidgetSettingsCustomizationDTO]/position` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/locale` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/promptType` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/theme/allOf[#/components/schemas/WidgetSettingsThemeDTO]/name` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/widgetPlacement` was restricted to a list of enum values
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/aTwoPCompliance`
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/useEmailField`
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/widgetId`
    ! the `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/businessOfficeHours/allOf[#/components/schemas/BusinessOfficeHoursDTO]/openHours/items/` request ...
    ! the `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/contactFormOptions/items/` request property `type` changed from `string` to `object`
- `PATCH /chat-widget/data/{locationId}/{id}`
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/chatType` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/dimensions/allOf[#/components/schemas/WidgetSettingsCustomizationDTO]/position` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/locale` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/promptType` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/theme/allOf[#/components/schemas/WidgetSettingsThemeDTO]/name` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/widgetPlacement` was restricted to a list of enum values
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/aTwoPCompliance`
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/useEmailField`
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/widgetId`
    ! the `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/businessOfficeHours/allOf[#/components/schemas/BusinessOfficeHoursDTO]/openHours/items/` request ...
    ! the `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/contactFormOptions/items/` request property `type` changed from `string` to `object`
- `PUT /chat-widget/data/{locationId}/{id}`
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/chatType` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/dimensions/allOf[#/components/schemas/WidgetSettingsCustomizationDTO]/position` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/locale` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/promptType` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/theme/allOf[#/components/schemas/WidgetSettingsThemeDTO]/name` was restricted to a list of enum values
    ! request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/widgetPlacement` was restricted to a list of enum values
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/aTwoPCompliance`
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/useEmailField`
    ! removed the request property `settings/allOf[#/components/schemas/WidgetSettingsDTO]/widgetId`
    ! the `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/businessOfficeHours/allOf[#/components/schemas/BusinessOfficeHoursDTO]/openHours/items/` request ...
    ! the `settings/allOf[#/components/schemas/WidgetSettingsDTO]/advanceSettings/allOf[#/components/schemas/AdvanceSettingsDTO]/contactFormOptions/items/` request property `type` changed from `string` to `object`
## 2026-08-21
**Ad Publishing**
- `PUT /ad-publishing/google/ads`
    ! the request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/geoLocations` became required
    ! the request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/locales` became required
    ! the request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/targetInterests/allOf[#/components/schemas/GoogleTargetInterestsDTO]/affinity` became required
    ! the request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/targetInterests/allOf[#/components/schemas/GoogleTargetInterestsDTO]/inMarket` became required
    ! removed the request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/segments/items/id`
    ! removed the request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/segments/items/type`
    ! the `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/segments/items/` request property `type` changed from `object` to `string`
- `GET /ad-publishing/google/ads/{adId}/publishing-progress`
    + endpoint added -- handled: tool in catalogue
- `PUT /ad-publishing/linkedin/ads`
    ! added the new required request property `adCampaigns/items/ads/items/createdAt`
    ! added the new required request property `adCampaigns/items/ads/items/updatedAt`
    ! the request property `adCampaigns/items/ads/items/adCampaignGroupId` became required
    ! the request property `adCampaigns/items/ads/items/adCampaignId` became required
    ! the request property `adCampaigns/items/ads/items/callToActionLabel` became required
    ! the request property `adCampaigns/items/ads/items/description` became required
    ! the request property `adCampaigns/items/ads/items/destinationFormId` became required
    ! the request property `adCampaigns/items/ads/items/destinationUrl` became required
    ! the request property `adCampaigns/items/ads/items/id` became required
    ! the request property `adCampaigns/items/ads/items/introductoryText` became required
    ! the request property `adCampaigns/items/ads/items/linkedInError` became required
    ! the request property `adCampaigns/items/ads/items/media` became required
    ! the request property `adCampaigns/items/ads/items/media/items/name` became required
    ! the request property `adCampaigns/items/ads/items/media/items/src` became required
    ! the request property `adCampaigns/items/ads/items/media/items/type` became required
    ! the request property `adCampaigns/items/ads/items/name` became required
    ! the request property `adCampaigns/items/ads/items/publishingStatus` became required
    ! the request property `budget/allOf[#/components/schemas/LinkedInBudgetDTO]/amount` became required
    ! the request property `budget/allOf[#/components/schemas/LinkedInBudgetDTO]/budgetType` became required
    ! removed the enum value `ARCHIVED` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `DRAFT` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `FAILED` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `IN_REVIEW` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `PAUSED` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `PUBLISHED` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `PUBLISHING` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `REJECTED` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `SCHEDULED` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `WITH_ISSUES` of the request property `adCampaigns/items/ads/items/publishingStatus`
    ! removed the enum value `image` of the request property `adCampaigns/items/ads/items/media/items/type`
    ! removed the enum value `video` of the request property `adCampaigns/items/ads/items/media/items/type`
    ! removed the request property `adCampaigns/items/ads/items/headline`
    ! removed the request property `adCampaigns/items/ads/items/media/items/frames`
    ! removed the request property `adCampaigns/items/ads/items/media/items/selectedPoster`
    ! removed the request property `adCampaigns/items/ads/items/media/items/thumbnailUrl`
    ! removed the request property `adCampaigns/items/ads/items/meta`
## 2026-08-19
## 2026-08-18
## 2026-08-18
**Knowledge Base**
- `GET /knowledge-base/`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `POST /knowledge-base/`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `DELETE /knowledge-base/crawler`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /knowledge-base/crawler`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `POST /knowledge-base/crawler`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `POST /knowledge-base/crawler/sitemap-preview`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /knowledge-base/crawler/status`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `POST /knowledge-base/crawler/train`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /knowledge-base/faqs`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `POST /knowledge-base/faqs`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `DELETE /knowledge-base/faqs/{id}`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `PUT /knowledge-base/faqs/{id}`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /knowledge-base/files`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `POST /knowledge-base/files`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `PUT /knowledge-base/{id}`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `DELETE /knowledge-base/{knowledgeBaseId}`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /knowledge-base/{knowledgeBaseId}`
    ! api path removed without deprecation (legacy versions unaffected unless noted in the summary)
- `GET /knowledge-bases/`
    + endpoint added -- handled: tool in catalogue
- `POST /knowledge-bases/`
    + endpoint added -- handled: tool in catalogue
- `DELETE /knowledge-bases/crawler`
    + endpoint added -- handled: tool in catalogue
- `GET /knowledge-bases/crawler`
    + endpoint added -- handled: tool in catalogue
- `POST /knowledge-bases/crawler`
    + endpoint added -- handled: tool in catalogue
- `POST /knowledge-bases/crawler/sitemap-preview`
    + endpoint added -- handled: tool in catalogue
- `GET /knowledge-bases/crawler/status`
    + endpoint added -- handled: tool in catalogue
- `POST /knowledge-bases/crawler/train`
    + endpoint added -- handled: tool in catalogue
- `GET /knowledge-bases/faqs`
    + endpoint added -- handled: tool in catalogue
- `POST /knowledge-bases/faqs`
    + endpoint added -- handled: tool in catalogue
- `DELETE /knowledge-bases/faqs/{id}`
    + endpoint added -- handled: tool in catalogue
- `PUT /knowledge-bases/faqs/{id}`
    + endpoint added -- handled: tool in catalogue
- `GET /knowledge-bases/files`
    + endpoint added -- handled: tool in catalogue
- `POST /knowledge-bases/files`
    + endpoint added -- handled: tool in catalogue
- `DELETE /knowledge-bases/files/{fileId}`
    + endpoint added -- handled: tool in catalogue
- `GET /knowledge-bases/files/{fileId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /knowledge-bases/{id}`
    + endpoint added -- handled: tool in catalogue
- `DELETE /knowledge-bases/{knowledgeBaseId}`
    + endpoint added -- handled: tool in catalogue
- `GET /knowledge-bases/{knowledgeBaseId}`
    + endpoint added -- handled: tool in catalogue
## 2026-08-13
**Ad Publishing**
- `GET /ad-publishing/facebook/ad-accounts`
    ! the `query` request parameter `type` was restricted to a list of enum values
- `GET /ad-publishing/facebook/ad-accounts/{adAccountId}`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/facebook/conversation-forms`
    ! deleted the `query` request parameter `isDraft`
- `DELETE /ad-publishing/facebook/custom-audience/{audienceId}`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/facebook/custom-audience/{audienceId}`
    ! deleted the `query` request parameter `isDraft`
- `PUT /ad-publishing/facebook/custom-audience/{audienceId}/member/batch`
    ! request property `operationType` was restricted to a list of enum values
- `GET /ad-publishing/facebook/integration`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/facebook/me`
    ! deleted the `query` request parameter `isDraft`
- `PUT /ad-publishing/facebook/page/default`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/facebook/page/{pageId}/forms`
    ! deleted the `query` request parameter `isDraft`
- `POST /ad-publishing/facebook/page/{pageId}/forms`
    ! request property `greetingCard/allOf[#/components/schemas/GreetingCard]/style` was restricted to a list of enum values
    ! request property `thankYouPage/allOf[#/components/schemas/ThankYouPage]/buttonType` was restricted to a list of enum values
- `GET /ad-publishing/facebook/pixels`
    ! the `query` request parameter `channel` was restricted to a list of enum values
- `PUT /ad-publishing/facebook/pixels`
    ! request property `type` was restricted to a list of enum values
- `GET /ad-publishing/facebook/reporting/list`
    ! the `query` request parameter `listType` was restricted to a list of enum values
- `GET /ad-publishing/facebook/targeting/search`
    ! the `query` request parameter `type` was restricted to a list of enum values
- `GET /ad-publishing/google/ad-accounts/{adAccountId}`
    ! deleted the `query` request parameter `isDraft`
- `PUT /ad-publishing/google/ads`
    ! request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/ageRange/items/enum` was restricted to a list of enum values
    ! request property `audience/allOf[#/components/schemas/GoogleCampaignAudienceDTO]/gender/items/enum` was restricted to a list of enum values
    ! removed the enum value `DISCOVERY` of the request property `advertisingChannelType`
    ! removed the enum value `DISPLAY` of the request property `advertisingChannelType`
    ! removed the enum value `HOTEL` of the request property `advertisingChannelType`
    ! removed the enum value `LOCAL` of the request property `advertisingChannelType`
    ! removed the enum value `MULTI_CHANNEL` of the request property `advertisingChannelType`
    ! removed the enum value `PERFORMANCE_MAX` of the request property `advertisingChannelType`
- `GET /ad-publishing/google/ads/{adId}`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/assets`
    ! removed the enum value `IMAGE` from the `query` request parameter `type`
    ! removed the enum value `LEAD_FORM` from the `query` request parameter `type`
    ! removed the enum value `TEXT` from the `query` request parameter `type`
- `POST /ad-publishing/google/assets`
    ! removed the enum value `LEAD_FORM` of the request property `type`
    ! removed `#/components/schemas/LeadFormAssetPayloadDTO` from the `payload` request property `oneOf` list
- `GET /ad-publishing/google/audiences`
    ! deleted the `query` request parameter `isDraft`
- `PUT /ad-publishing/google/audiences`
    ! added the new required request property `dimensions/allOf[#/components/schemas/AudienceDimensionDTO]/ageRanges/items/minAge`
    ! added the new required request property `exclusionDimension/allOf[#/components/schemas/AudienceDimensionDTO]/ageRanges/items/minAge`
    ! request property `dimensions/allOf[#/components/schemas/AudienceDimensionDTO]/genders/items/` was restricted to a list of enum values
    ! request property `dimensions/allOf[#/components/schemas/AudienceDimensionDTO]/parentalStatuses/items/` was restricted to a list of enum values
    ! request property `exclusionDimension/allOf[#/components/schemas/AudienceDimensionDTO]/genders/items/` was restricted to a list of enum values
    ! request property `exclusionDimension/allOf[#/components/schemas/AudienceDimensionDTO]/parentalStatuses/items/` was restricted to a list of enum values
    ! the `dimensions/allOf[#/components/schemas/AudienceDimensionDTO]/ageRanges/items/` request property `type` changed from `string` to `object`
    ! the `exclusionDimension/allOf[#/components/schemas/AudienceDimensionDTO]/ageRanges/items/` request property `type` changed from `string` to `object`
- `GET /ad-publishing/google/audiences/{audienceId}`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/conversion-goals`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/conversions`
    ! the `query` request parameter `category` was restricted to a list of enum values
    ! the `query` request parameter `conversionType` was restricted to a list of enum values
- `PUT /ad-publishing/google/conversions`
    ! request property `category` was restricted to a list of enum values
    ! removed the enum value `LEAD_FORM_SUBMIT` of the request property `type`
    ! removed the enum value `UPLOAD_CALLS` of the request property `type`
    ! removed the enum value `WEBPAGE` of the request property `type`
- `DELETE /ad-publishing/google/conversions/{conversionId}`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/conversions/{conversionId}`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/integration`
    ! deleted the `query` request parameter `isDraft`
- `POST /ad-publishing/google/keyword-ideas`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/me`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/reporting/list`
    ! the `query` request parameter `listType` was restricted to a list of enum values
- `GET /ad-publishing/google/segments`
    ! the `query` request parameter `type` was restricted to a list of enum values
- `GET /ad-publishing/google/targeting/search`
    ! the `query` request parameter `type` was restricted to a list of enum values
- `GET /ad-publishing/linkedin/ad-accounts`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/linkedin/ads/{adId}`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/linkedin/integration`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/linkedin/me`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/linkedin/reporting/list`
    ! the `query` request parameter `listType` was restricted to a list of enum values
- `POST /ad-publishing/linkedin/{accountId}/form`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/linkedin/{accountId}/forms`
    ! deleted the `query` request parameter `isDraft`
- `PATCH /ad-publishing/linkedin/{adId}/status`
    ! deleted the `query` request parameter `isDraft`
**Social Planner**
- `POST /social-media-posting/{locationId}/watermarks`
    + endpoint added -- handled: tool in catalogue
- `GET /social-media-posting/{locationId}/watermarks`
    + endpoint added -- handled: tool in catalogue
- `GET /social-media-posting/{locationId}/watermarks/{templateId}`
    + endpoint added -- handled: tool in catalogue
- `PUT /social-media-posting/{locationId}/watermarks/{templateId}`
    + endpoint added -- handled: tool in catalogue
- `DELETE /social-media-posting/{locationId}/watermarks/{templateId}`
    + endpoint added -- handled: tool in catalogue
- `POST /social-media-posting/{locationId}/watermarks/add-image-watermark`
    + endpoint added -- handled: tool in catalogue
## 2026-08-12
**Contacts**
- `GET /contacts/lookup`
    + endpoint added -- handled: tool in catalogue
## 2026-08-12
**Knowledge Base**
- `GET /knowledge-bases/files`
    + endpoint added -- handled: tool in catalogue
- `POST /knowledge-bases/files`
    + endpoint added -- handled: tool in catalogue
- `DELETE /knowledge-bases/files/{fileId}`
    + endpoint added -- handled: tool in catalogue
- `GET /knowledge-bases/files/{fileId}`
    + endpoint added -- handled: tool in catalogue
## 2026-08-10
**Oauth**
- `POST /oauth/token`
    ! added the new required request property `client_id`
    ! added the new required request property `client_secret`
    ! added the new required request property `grant_type`
    ! removed the request property `clientId`
    ! removed the request property `clientSecret`
    ! removed the request property `grantType`
    ! removed the request property `redirectUri`
    ! removed the request property `refreshToken`
    ! removed the request property `userType`
## 2026-08-06
**Saas Api**
- `GET /saas/locations`
    ! added the new required `query` request parameter `companyId`
## 2026-08-05
**Ad Publishing**
- `GET /ad-publishing/facebook/reporting/list`
    ! the `query` request parameter `listType` was restricted to a list of enum values
- `GET /ad-publishing/google/reporting/list`
    ! the `query` request parameter `listType` was restricted to a list of enum values
- `GET /ad-publishing/linkedin/reporting/list`
    ! the `query` request parameter `listType` was restricted to a list of enum values
## 2026-08-03
**Ad Publishing**
- `GET /ad-publishing/facebook/conversation-forms`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/facebook/page/{pageId}/forms`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/audiences`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/google/conversion-goals`
    ! deleted the `query` request parameter `isDraft`
- `GET /ad-publishing/linkedin/{accountId}/forms`
    ! deleted the `query` request parameter `isDraft`
