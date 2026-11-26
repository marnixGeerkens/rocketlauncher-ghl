# rlu-ghl rebuild — the pipeline this skill drives

> **This supersedes the generic `CLAUDE_CODE_INTEGRATION_PROMPT.md`.** That prompt assumed
> Python / FastAPI / Next.js / Vercel / FastMCP. This repo is **TypeScript / Node + Commander CLI +
> the forked MCP + the 3-tier engine** — and the build target is **GoHighLevel Vibe**, not a standalone
> Next.js site, because a GHL-hosted site carries the native CRM features that make it an upsell.

## The model
`rlu-ghl rebuild` is a set of **deterministic CLI primitives** the agent orchestrates while running the
`ai-web-designer` skill. The CLI does the mechanical work (fetch, inventory, scaffold, snippet-wiring,
push to Vibe, publish, verify); the **agent does the reasoning** (brand soul, design direction, copy,
compiling the blueprint into React files). Working artifacts live under
`~/.rlu-ghl/rebuilds/<slug>/` (gitignored, like session state) — never in the repo.

```
~/.rlu-ghl/rebuilds/<slug>/
├── extraction.json     # Stage 1 — deterministic source inventory
├── extraction.md       # human-readable summary of the above
├── blueprint.md        # Stage 2 — the rebuild blueprint (agent authors, per the skill Output Format)
├── site/               # Stage 3 — the Vibe project's React files (agent compiles; pushed 0-credit)
├── manifest.json       # projectId, slug, source URL, category, feature set, timestamps
└── verify-report.json  # Stage 4 — JSON-LD / meta / CWV checks on the published URL
```

## Stages & commands

**Stage 0 — discover** (Google Maps ingest) — *Apify pending; works without it today.*
```
rlu-ghl rebuild discover "<query>" [--limit N] [--weak-only] [--from <file>]
```
Default source = manual: pass `--from urls.txt` (one URL per line) or just call `extract` per URL. The
Apify Google-Maps adapter is a clean seam (`src/rebuild/discover.ts`) — when the connector lands it returns
normalized `{name,website,phone,address,city,rating,reviewsCount,cid,categories}` and the rest is unchanged.
`--weak-only` keeps the warmest upsell targets (Wix/Jimdo/Squarespace, no HTTPS, no schema, poor mobile).

**Stage 1 — extract** (deterministic source inventory)
```
rlu-ghl rebuild extract <url> [--out <slug>] [--pages about,contact,services]
```
Fetches homepage + sitemap + key pages; writes `extraction.json` (business name, NAP candidates, palette +
fonts sniffed from CSS, site-builder + footer-credit detection, social links, image/asset URLs, existing
meta + schema, detected language). Then the agent **reads it and deepens** the soul-level items (voice,
story, which photos are real vs stock). Never fabricates — gaps are flagged.

**Stage 2 — blueprint** (the rebuild prompt)
```
rlu-ghl rebuild plan <slug>      # scaffolds the working dir + a blueprint.md skeleton prefilled from extraction
```
The agent completes `blueprint.md` per the skill's Output Format — including **§5 GHL Superpower Layer**
(`rlu-ghl rebuild ghl-features <category>` gives the recommended features + ready snippets wired to real IDs).

**Stage 3 — build** (blueprint → live Vibe site, 0 AI credits)
```
rlu-ghl rebuild ghl-features <category> [--json]      # the feature set + snippets for §5 / injection
rlu-ghl rebuild build <slug> --new [--name "<n>"]     # create a Vibe project, seed site/ from its scaffold
rlu-ghl rebuild build <slug> --project <vibeId>       # push site/ changes into an existing project (diff, 0 credits)
```
The agent compiles the blueprint into `site/` (working with the Vibe Vite+React+shadcn scaffold — pull it,
edit pages/components/`index.html` to match the design system + IA), injects the GHL Superpower Layer
snippets, then `build` pushes only changed files via `edit-code`. `rlu-ghl vibe rebuild <id>` refreshes the
preview. Real photos used as-is; gaps become flagged placeholders — never AI-fabricated business photos.
Builder is pluggable (`--builder vibe|nextjs|v0|bolt`); **`vibe` is default** because it carries the upsell.

**Stage 4 — publish + verify**
```
rlu-ghl rebuild publish <slug> --project <vibeId> [--version <id>] [--slug <s>]   # → public {slug}.vibepreview.com
rlu-ghl rebuild verify <url> [--json]                                            # JSON-LD present+valid, metas, checks
```
`publish` captures the public **reference link** (the upsell demo URL) into `manifest.json`. `verify` fetches
the live URL and reports schema validity, meta completeness, and basic CWV/mobile sanity. Preview sites sit
behind Cloudflare — screenshot **headful** (`scripts/shot-site.mjs`) if you need a visual.

**Batch** (over many Maps results)
```
rlu-ghl rebuild batch "<query>" [--limit N] [--concurrency C] [--deploy]
```
Runs Stage 0→4 across a result set with a manifest + CSV summary (business, old site, new preview URL,
weak-site reasons) — directly usable as a GHL prospecting/upsell list. (Stub until Apify lands; the
single-site path is fully live.)

## Conventions (match the rest of the repo)
- **Gated writes:** every Vibe write (`build`/`publish`) honors `--dry-run` (preview) / `--yes` (execute).
- **Idempotent stages:** each reads/writes its own artifact; re-run any stage in isolation.
- **Config over hardcoding:** `GHL_LOCATION_ID` required (no default); token from `auth login`/`refresh`.
- **Reuse, don't duplicate:** `build`/`publish` delegate to the proven `src/tier2/vibe.ts` functions;
  the Playwright fallback already in the repo handles sites that block plain fetch.
- **Hard rules** (carried into the built site): the 11 in `SKILL.md` — never invent facts, preserve real
  photos, NAP verbatim, unique landing per location, specific schema subtype, one H1, remove builder credits,
  flag AA failures, match source language, and **always include the GHL Superpower Layer**.
