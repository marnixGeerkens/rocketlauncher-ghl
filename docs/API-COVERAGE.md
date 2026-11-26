# API Coverage

> Evidence update, 2026-10-29: the numeric summary below is historical. It is not a claim of complete coverage of today's HighLevel platform. The source lock currently identifies a July 14 snapshot with 677 expected unique official endpoints. See the dated assessment at the end of this document.

The repo tracks official HighLevel API coverage and generated MCP tools.

Current summary:

- Official endpoints parsed: `590`
- Official endpoint coverage: `590 / 590`
- Generated official endpoint tools: `238`
- MCP tools in registry: `848`
- Local-only endpoint references tracked: `253`

Important files:

- `docs/GHL-API-COVERAGE-REPORT.md`
- `docs/GHL-LOCAL-ENDPOINT-CLASSIFICATION.md`
- `docs/api-sources.lock.json`
- `docs/ghl-api-coverage.json`
- `docs/API-DASHBOARD.md`
- `docs/tool-inventory.json`

Undocumented Tier-2 surfaces (not counted above, not in the official spec):

- `docs/tier2-funnel-builder.md` — funnel/page builder
- `docs/ask-ai-platform.md` — Ask AI: skills, MCP connectors, memory, scheduled tasks, chat stream

Refresh only when intentionally updating API coverage:

```bash
npm run scan:ghl-api
```

## Assessment checked 2026-10-29

The existing [source lock](api-sources.lock.json) records verifiedDate `2026-07-14`, commit `0af86a4cbd48c66a4071c7e509d1079f9f10ed17`, and 677 expected unique endpoints. A pinned endpoint match demonstrates registration against that snapshot; it does not prove current full platform coverage or authenticated endpoint success. This research preserves the lock and existing historical summary rather than silently refreshing generated contracts.

The new [capability matrix](capability-matrix.md) inventories 46 official API domain references. Its [machine-readable catalog](../knowledge/highlevel/catalog.json) separates domain evidence, selected exact operations, official tools and release announcements. Domain-level endpoint and scope fields remain null/empty where no individual contract was verified. A broad domain entry is not an executable request template.

The [current changelog](https://marketplace.gohighlevel.com/docs/Changelog) adds workflow definition/search/validation/logging/status operations on October 19 and changes project scopes and pagination in September. These changes postdate the locked inventory. The [workflow reference](https://marketplace.gohighlevel.com/docs/ghl/workflows/workflows-api-v-3) explicitly describes a gated v3 rollout. Compare exact method, path, request version, scope and payload before migrating a local handler; existence in documentation is not account entitlement.

The [versioning policy](https://marketplace.gohighlevel.com/docs/Versioning) supports named v3 and older date-based request headers. A documentation navigation label or schema info.version must not be applied universally to requests. Follow each endpoint's contract.

The [rate-limit reference](https://marketplace.gohighlevel.com/docs/other/rate-limits) defines OAuth API 2.0 budgets per app/resource and exposes remaining quota in response headers. That policy is not evidence of identical quotas on internal Tier-2 services. No live performance comparison was made.

Validation performed for this research: all 46 linked domain landing pages returned successful HTTP responses and an article heading; catalog IDs are unique. No authenticated API call or production write was performed. Source pages can evolve after checkedAt. For runtime mapping counts, run the existing local coverage checks against the pinned artifacts and report their denominator explicitly.

Windows path note: this tracked file is `docs/API-COVERAGE.md`; `docs/api-coverage.md` resolves to the same file on this workspace's filesystem. Do not create a case-only duplicate.

