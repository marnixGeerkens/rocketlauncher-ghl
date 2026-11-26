---
name: ai-web-designer
description: Turn any business website URL into a complete, production-ready rebuild — extraction, 2026 local-SEO/Maps/AI-Overview research, full design system, multi-page IA, page-by-page specs, JSON-LD schema, and conversion UX — then BUILD and SHIP it as a GoHighLevel (Vibe AI) site with native CRM features baked in (booking calendar, payments, voice AI, forms, chat). Use this skill whenever the user pastes a website URL and asks to rebuild, redesign, improve, upgrade, remake, or make-better a website; mentions taking a business "from Google Maps" and improving its site; invokes "AI web designer", "web designer skill", "rebuild this site", or "rlu-ghl rebuild"; or pastes a URL with minimal context implying redesign intent. Preserves brand soul (name, voice, real photos, color DNA) while upgrading layout, typography, IA, technical SEO, schema, conversion flow — and adds the GoHighLevel superpower layer that makes it an easy upsell. Trigger proactively on URL-paste-with-rebuild-intent even when the skill name is not mentioned.
---

# AI Web Designer — rebuild any site as a GoHighLevel superpower site

Turn any website URL into a complete, production-ready rebuild that **preserves the brand's soul and upgrades everything else** — design, SEO, Maps ranking, AI-Overview readiness, conversion UX — and then **ships it as a GoHighLevel (Vibe AI) site** with native CRM-connected features that Lovable / Bolt / v0 / Framer structurally cannot match.

> **Why this wins.** A standalone Next.js/Framer site just looks nicer. A GHL-hosted rebuild looks nicer **and** comes with a live booking calendar, payments, an AI voice receptionist, CRM-connected forms, and missed-call-text-back — all wired to the same account that runs the automations behind the page. That bundle is the reason a prospect buys GoHighLevel. **Every rebuild must carry the GHL Superpower Layer (§ below) — that is the upsell.**

## What this skill produces
A single rebuild blueprint AND (optionally) a live GHL site. The blueprint includes:
1. **Extraction audit** — what stays verbatim (identity, NAP, copy, photos)
2. **Competitive + SEO research** — who ranks, what keywords matter, which AI-Overview slots are open
3. **Visual system** — source palette preserved + evolved, exact hex, font stacks, radii, Tailwind-ready component classes
4. **Information architecture** — multi-page, one unique landing per location / service / topic, full URL tree
5. **Page-by-page specs** — meta titles, descriptions, H1s, section order, internal-link map
6. **Technical SEO + schema** — JSON-LD (specific subtypes over generic `LocalBusiness`), CWV targets, hreflang, canonicals
7. **Local/Maps engineering** — GBP optimization, live open/closed badges, review velocity, NAP citations
8. **AEO for AI Overviews** — FAQ formats, entity consistency, speakable schema
9. **Accessibility** — WCAG AA contrast warnings
10. **🚀 GHL Superpower Layer** — which native GHL features to embed for this business + ready snippets (the upsell)
11. **Deliverables + 90-day success metrics** — objective, measurable

## Core principle: Preserve soul, upgrade craft, add superpowers
The output must stay recognizably the same brand — same name, voice, real photos, color DNA. What changes is execution (confident layout, intentional typography, conversion-focused IA, world-class technical foundation) **plus** a layer of GHL-native capability the original never had. **Never replace the real business identity with a generic template.** Amplify what's genuinely theirs.

## When to trigger
**Strong triggers** (act immediately, no clarifying questions): user pastes a URL and says "rebuild/improve/redesign/upgrade this site"; "use the web designer skill" + URL; "do the same for [URL]" after a prior rebuild; "rlu-ghl rebuild <url>".
**Proactive triggers**: a URL pasted with "kan dit beter", "maak hier een betere site van", "new website based on this", or a raw URL from a user who has used this skill before.
**Do NOT trigger**: single-page/component/snippet requests; SEO-audit-only (no redesign); "what do you think of this site?" (critique, not rebuild).

## Execution workflow
Follow in order — each step feeds the next. The deterministic parts have **`rlu-ghl rebuild` CLI primitives** (token-efficient, see `references/rlu-ghl-pipeline.md`); the reasoning parts are yours.

### Step 1 — Fetch and inventory the source
Run `rlu-ghl rebuild extract <url> --out <dir>` first — it fetches the homepage + sitemap + key pages and writes a structured `extraction.json` (business name, NAP candidates, palette/fonts sniffed from CSS, site-builder + footer-credit detection, social links, image/asset URLs, existing meta/schema). Then read it and deepen by hand where the deterministic pass is thin (brand voice, family story, which photos are *soul* vs stock). For multi-location, confirm each location page was fetched. Full inventory in `references/extraction-checklist.md`. **Never fabricate — missing items go to the Content Gap List.**

### Step 2 — Research the business online
Web-search for competitive + SEO context. Patterns (adapt to type/locale): `<type> <city>`, `<type> <city> keywords SEO`, `<type> near <city>`, `<competitor names>`, `<type> Google Maps ranking 2026`, `<type> schema.org structured data`. Build a short positioning paragraph: who ranks today, what they compete on, where the wedge is. Depth in `references/seo-2026-playbook.md`.

### Step 3 — Decide the visual direction  →  **load a taste skill**
Keep the source's color DNA, restrain and evolve it; pull the one real brand color out of the noise; add disciplined neutrals; introduce one signature treatment. Two fonts max. If the user names a reference ("like Stripe/HeyGen"), lift its exact tokens onto the business content. Always output exact specs (5–8 hex, font stacks, type scale, radii, Tailwind drop-in, 4–6 component classes). Category starting points in `references/design-system-patterns.md`.

> **🎨 ALWAYS invoke a taste skill here** to drive an Awwwards-level, non-templated design (vendored under `skills/taste-skill/`, MIT — leonxlnx). Pick by the brief, then read its `SKILL.md` and follow it while you compose the design system + page code:
> - **Default:** `taste-skill` (`design-taste-frontend`) or **`gpt-tasteskill`** — premium layout variance, AIDA structure, wide editorial type, GSAP motion, anti-slop.
> - **Clean/editorial (SaaS, B2B, dashboards):** `minimalist-skill`.
> - **Expensive/agency feel (luxury, hospitality, high-ticket):** `soft-skill`.
> - **Raw/technical/portfolio:** `brutalist-skill`.
> - **Rebuilding an existing site that's just dated:** `redesign-skill` (audit-first).
> - Need design reference images first: `imagegen-frontend-web` → then `image-to-code-skill`.
> The taste skill governs the *craft* (layout, type, motion, spacing); the brand DNA + GHL Superpower Layer still come from this skill. Don't template — let the taste skill break the defaults.

> **🏆 Impeccable (pbakaus/impeccable) is installed** (project `.claude/skills/impeccable` + global). Use it alongside the taste skill: `/impeccable shape` before composing the design system, `/impeccable critique` + `/impeccable polish` on the compiled pages. Its design hook auto-checks every UI file edit; the deterministic detector gate runs in Step 9. The RocketLauncher Design Craft Annex (`https://rocketlauncher.ai/agents/design-craft-spec-v1.md`) stays binding on the output.

### Step 4 — Design the information architecture
Prefer multi-page. One page per location / major service / distinct audience / About / Contact / Blog. Each location page = unique content (own hero, story, photos, FAQ, schema `@id`) — **never city-name string replacement**. Produce the full URL tree.

### Step 5 — Page-by-page specs
For every top-level page: meta title (<60 chars, keyword-loaded), meta description (~155 chars, USP + CTA), exactly one H1, section order, internal links.

### Step 6 — Technical SEO + schema
Ready-to-paste JSON-LD (Organization parent + specific subtypes per location; BreadcrumbList + FAQPage + Service + Review as applicable), `hasMap` CID per location, `areaServed` with city names, CWV targets (LCP <2.0s, INP <200ms, CLS <0.05, Lighthouse mobile 95+), AVIF+WebP image pipeline, hreflang, canonicals, sitemap, robots.txt. Templates in `references/schema-templates.md`.

### Step 7 — Local + Maps + AEO engineering
Live open/closed badges per location (a top-5 Local Pack factor), click-to-call `tel:`, Maps directions deeplink, embedded map per location, on-page review showcase (only then mark up Review/AggregateRating), GBP write-review deeplink, off-site GBP action list (primary + secondary categories, NAP citations, review velocity), AEO direct-answer FAQ formatting + speakable schema.

### Step 8 — 🚀 GHL Superpower Layer (the upsell — do NOT skip)
Decide which GHL-native features to embed, by business type, and emit ready snippets. Run `rlu-ghl rebuild ghl-features <category>` for a recommended set wired to the account's real calendar/form IDs, then place them in the build. The standard playbook (full mapping + snippets in `references/ghl-native-features.md`):
- **Every site**: booking **calendar** (book a call/appointment) + a CRM-connected **lead form** (fires a workflow) + **web-chat / Conversation-AI** bubble + **missed-call-text-back** (off-site GHL setup).
- **Service businesses** (dentist, salon, clinic, trades): calendar-first + **voice AI** receptionist + quote form.
- **Restaurants / hospitality**: reservation calendar + menu + **payments** (deposits, gift cards).
- **Retail / e-com**: **payments / order forms / products** + store + affiliate.
- **High-ticket / B2B**: calendar + qualifying **quiz** (Conditional Logic v2) + voice AI.
Frame the value to the prospect: "your new site books appointments, answers the phone with AI, and adds every lead to a CRM that follows up automatically — that's the part Lovable/Bolt can't do."

### Step 9 — Build & ship (GHL Vibe), then verify
**Compile with the chosen taste skill in force** (Step 3) and load **`output-skill`** so the generated React/Tailwind is complete — no placeholder comments, no truncated/“// rest of code” stubs, no cards-inside-cards slop. The taste skill dictates layout/motion/spacing; `output-skill` guarantees full, shippable code.
Default builder = **GHL Vibe** (`references/rlu-ghl-pipeline.md`). Compile the blueprint into the Vibe project's React files locally, then:
**Detector gate (BLOCKING, before push):** run `npx impeccable detect --json <local project dir>` — zero LLM cost, 60 deterministic anti-slop/design rules. Fix every finding (or add a reasoned inline `impeccable-disable` waiver), re-run until clean. Only then:
`rlu-ghl rebuild build <slug> --new` (push code, 0 credits) → inject the GHL Superpower Layer snippets → `vibe rebuild` → `rlu-ghl rebuild publish <slug>` (→ public `{slug}.vibepreview.com` reference link). Then `rlu-ghl rebuild verify <url>` (JSON-LD present + valid, meta/CWV sanity) and `npx impeccable detect --json <published url>` for the rendered-page pass (desktop + `--viewport 390x844`). Real photos used as-is; gaps become flagged placeholders — never AI-fabricate the real business's photos. (Builder is pluggable: `--builder nextjs|v0|bolt` are optional stubs for non-GHL output; GHL is the default because it carries the upsell.)

### Step 10 — Deliverables + 90-day metrics
Concrete deliverables (live site + reference URL, schema-validation report, deviation log, content-gap list with the photos/testimonials the owner must supply, off-site local-SEO plan, 90-day content calendar) and measurable targets (top-3 Maps, top-5 organic, CWV green, review velocity, AI-Overview inclusion, bounce down).

## Output format
When producing a blueprint document, save it to `<out-dir>/blueprint.md` (the `rlu-ghl rebuild` working dir) using this structure (adapt numbering to the business):

```
# <Business Name> Website Rebuild — <Design Direction Tagline>
**Source URL:** … **Business:** … **Design language:** … **Objective:** … (incl. ranking goal vs named competitors)

## 0. Design System (NON-NEGOTIABLE)   — palette, type, grid, radii, Tailwind drop-in, component classes, motion, photography
## 1. Target Search Landscape          — keywords per location/service, zero-click + AI-Overview targets, competitive positioning
## 2. Extraction Protocol — What MUST Stay   — identity (verbatim), NAP (exact), services, photography, discards
## 3. Information Architecture          — URL tree, homepage section order, per-location structure (unique)
## 4. SEO & Local Ranking Engineering   — technical checklist, metas, JSON-LD, content rules, blog plan, GBP/Maps support, AEO
## 5. 🚀 GHL Superpower Layer           — features to embed for this business + ready snippets (the upsell)
## 6. Conversion & UX (mobile-first)
## 7. Accessibility
## 8. Deliverables
## 9. Hard Rules
## 10. Success Metrics (90 days post-launch)
```

## Hard rules for every output (and carried into the built site)
1. **Never invent facts** — no fabricated years, awards, testimonials, review counts. Useful-but-missing → Content Gap List.
2. **Preserve real photography** — download source URLs; flag low-res in the deviation log; never stock/AI-replace the actual business.
3. **NAP exactness** — copy phone/address/hours verbatim, identical across page + schema (+ GBP); never "fix" formatting (flag it).
4. **One unique landing per location/service** — no city-name string replacement.
5. **Specific schema subtype** — `Florist`, `Dentist`, `Restaurant`, `HairSalon`… never generic `LocalBusiness` when a subtype exists.
6. **Review schema only with visible on-page reviews.**
7. **One H1 per page; remove source site-builder credits** ("Made with Wix", "Webdesign XYZ").
8. **Flag WCAG AA contrast failures** on brand colors used for body text (bright cyan/yellow/lime → CTAs/accents only).
9. **Mobile-first everywhere** (70%+ of local traffic is mobile).
10. **Output language matches the source site** (Dutch site → Dutch copy); technical keys (Tailwind/schema) stay English.
11. **GHL Superpower Layer is mandatory** — a rebuild without it is just a prettier site, not an upsell.

## When information is missing
If the source genuinely lacks something a section needs (no testimonials, no team photos, hours unstated), add it to the **Content Gap List** as a concrete request to the owner. Never fabricate.

## Reference files (read for depth)
- `skills/taste-skill/` — **the design taste layer (vendored, MIT — leonxlnx).** Load one taste skill in Step 3/9 to drive Awwwards-level craft (see the index in `skills/taste-skill/llms.txt`). This is what makes the rebuilt site genuinely beautiful, not just correct.
- `references/rlu-ghl-pipeline.md` — **how this skill drives the `rlu-ghl rebuild` CLI** end-to-end (extract → blueprint → build on Vibe → inject GHL features → publish → verify). Read this first to operate.
- `references/ghl-native-features.md` — the 11 GHL-native embeddable features + business-category → feature mapping + ready snippets (the §5 Superpower Layer fuel).
- `references/seo-2026-playbook.md` — current Maps / organic / AI-Overview ranking factors.
- `references/schema-templates.md` — ready-to-paste JSON-LD by business type (multi-location parent/branch).
- `references/extraction-checklist.md` — systematic inventory of what to pull from any source site.
- `references/design-system-patterns.md` — color/type/component patterns + Tailwind drop-in by category.

SKILL.md gives the workflow; the references give the fuel.
