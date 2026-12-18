# GHL API Coverage Report

Generated from official GHL docs commit: 0af86a4

## Source Snapshot

- Official docs repo: https://github.com/GoHighLevel/highlevel-api-docs.git
- Docs checkout: `tmp/highlevel-api-docs`
- Docs commit: `0af86a4cbd48c66a4071c7e509d1079f9f10ed17`
- Docs tag/description: `0af86a4`
- Official endpoint references parsed: 1018
- Local endpoint references parsed: 1248
- Local TypeScript files scanned: 143

## Coverage Summary

- Unique official endpoints: 1018
- Unique local endpoints: 1243
- Official endpoints with an exact method/path match locally: 1018
- Exact-match coverage: 100%
- Likely missing official endpoints: 0
- Potential local-only/deprecated/private endpoints: 225

Exact matching is intentionally conservative. Dynamic path generation, aliases, and compatibility wrappers may create false positives, but this gives us a repeatable first-pass map.

## Changelog-Only Findings To Plan Around

- 2026-04-28 — Users: GET /users/ endpoint deprecated (https://marketplace.gohighlevel.com/docs/Changelog/index.html)
- 2026-04-21 — Notes: Top-level Notes endpoints added: POST /notes/, POST /notes/search, DELETE /notes/{id}, GET /notes/{id}, PUT /notes/{id}, PATCH /notes/{id}/attachments, PUT /notes/{id}/relations, POST /notes/{id}/restore (https://marketplace.gohighlevel.com/docs/Changelog/index.html)
- 2026-04-15 — Users/Scopes: New user scope enum values added for audit logs, location management, and payments settings (https://marketplace.gohighlevel.com/docs/Changelog/index.html)
- Recent product changelog — Emails: Email Campaign V2 APIs introduced; future email campaign improvements focus on V2 endpoints (https://ideas.gohighlevel.com/changelog/new-improved-email-marketing-public-apis)

## Coverage By Official App Area

| App area | Official endpoints | Exact local matches | Missing |
| --- | ---: | ---: | ---: |
| ad-manager | 94 | 94 | 0 |
| social-media-posting | 65 | 65 | 0 |
| calendars | 59 | 59 | 0 |
| emails | 53 | 53 | 0 |
| events-management | 45 | 45 | 0 |
| projects | 45 | 45 | 0 |
| courses | 42 | 42 | 0 |
| invoices | 42 | 42 | 0 |
| locations | 40 | 40 | 0 |
| opportunities | 39 | 39 | 0 |
| contacts | 35 | 35 | 0 |
| affiliate-manager | 32 | 32 | 0 |
| conversations | 30 | 30 | 0 |
| saas-api | 29 | 29 | 0 |
| clientportal-ai | 29 | 29 | 0 |
| products | 27 | 27 | 0 |
| payments | 23 | 23 | 0 |
| knowledge-base | 19 | 19 | 0 |
| ticketing | 19 | 19 | 0 |
| agent-studio | 18 | 18 | 0 |
| store | 18 | 18 | 0 |
| brand-boards | 17 | 17 | 0 |
| conversation-ai | 17 | 17 | 0 |
| links | 13 | 13 | 0 |
| voice-ai | 11 | 11 | 0 |
| workflows | 11 | 11 | 0 |
| associations | 10 | 10 | 0 |
| marketplace | 10 | 10 | 0 |
| objects | 9 | 9 | 0 |
| wallet | 9 | 9 | 0 |
| blogs | 8 | 8 | 0 |
| custom-fields | 8 | 8 | 0 |
| chat-widget | 8 | 8 | 0 |
| social-planner | 8 | 8 | 0 |
| funnels | 7 | 7 | 0 |
| medias | 7 | 7 | 0 |
| users | 7 | 7 | 0 |
| countdown-timer | 6 | 6 | 0 |
| notes | 6 | 6 | 0 |
| businesses | 5 | 5 | 0 |
| custom-menus | 5 | 5 | 0 |
| oauth | 5 | 5 | 0 |
| phone-system | 4 | 4 | 0 |
| proposals | 4 | 4 | 0 |
| snapshots | 4 | 4 | 0 |
| forms | 3 | 3 | 0 |
| ad-publishing | 3 | 3 | 0 |
| reputation | 3 | 3 | 0 |
| surveys | 2 | 2 | 0 |
| campaigns | 1 | 1 | 0 |
| companies | 1 | 1 | 0 |
| email-isv | 1 | 1 | 0 |
| saas | 1 | 1 | 0 |
| files | 1 | 1 | 0 |

## High-Priority Missing Official Endpoints

- None found.

## Potential Local-Only High-Risk Endpoints

These deserve manual review because they may be legacy, private, renamed, or simply not matched by the scanner.

- `DELETE /affiliates/campaigns/{param}` — src/tools/affiliates-tools.ts — makeRequest
- `DELETE /campaigns/scheduled-messages/{param}` — src/tools/campaigns-tools.ts — makeRequest
- `DELETE /campaigns/{param}` — src/tools/campaigns-tools.ts — makeRequest
- `DELETE /contacts/{param}/campaigns` — src/clients/ghl-api-client.ts — axiosInstance
- `GET /affiliates/campaigns` — src/tools/affiliates-tools.ts — makeRequest
- `GET /affiliates/campaigns/{param}` — src/tools/affiliates-tools.ts — makeRequest
- `GET /campaigns/scheduled-messages` — src/tools/campaigns-tools.ts — makeRequest
- `GET /campaigns/{param}` — src/tools/campaigns-tools.ts — makeRequest
- `GET /campaigns/{param}/recipients` — src/tools/campaigns-tools.ts — makeRequest
- `GET /campaigns/{param}/stats` — src/tools/campaigns-tools.ts — makeRequest
- `GET /reporting/emails` — src/tools/reporting-tools.ts — makeRequest
- `POST /affiliates/campaigns` — src/tools/affiliates-tools.ts — makeRequest
- `POST /campaigns/` — src/tools/campaigns-tools.ts — makeRequest
- `POST /campaigns/{param}/pause` — src/tools/campaigns-tools.ts — makeRequest
- `POST /campaigns/{param}/resume` — src/tools/campaigns-tools.ts — makeRequest
- `POST /campaigns/{param}/start` — src/tools/campaigns-tools.ts — makeRequest
- `PUT /affiliates/campaigns/{param}` — src/tools/affiliates-tools.ts — makeRequest
- `PUT /campaigns/{param}` — src/tools/campaigns-tools.ts — makeRequest

## Recommended Update Plan

1. Keep the scanner pointed at both the official GitHub OpenAPI fragments and live-docs supplemental endpoints that have not landed in the GitHub repo yet.
2. Make `GHL_API_VERSION` configurable in all server entry points and keep endpoint-specific overrides for APIs that still require older version headers.
3. Mark deprecated `GET /users/` behavior clearly in user-facing docs/tool descriptions while preserving compatibility as long as the official spec still lists it.
4. Keep the first-class top-level Notes module in place for the 2026-04-21 changelog endpoints, and reconcile it against the official spec once those endpoints land in the docs repo.
5. Keep Email Campaign V2 tools under `/emails/public/v2/*` as live-docs supplemental coverage until HighLevel publishes them in `apps/emails.json`.
6. Update OAuth/private-integration scope documentation for new audit-log, location-management, and payment-settings scopes.
7. Manually inspect local-only campaign, workflow, OAuth, and trigger endpoints. If they are internal/private APIs, mark them clearly in tool descriptions and README so users know their stability profile.
8. Add targeted tests for live-docs supplemental modules using the current official path, method, version header, and required query/body fields.

## Full Machine-Readable Output

See `docs/ghl-api-coverage.json` for the complete parsed endpoint lists.
