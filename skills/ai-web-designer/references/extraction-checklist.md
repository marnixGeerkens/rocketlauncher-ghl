# Extraction Checklist — Inventory Any Source Site

Systematic pull of everything the rebuild must preserve or improve. Work top-to-bottom; save each item to working memory. **Never fabricate — if something is missing, log it to the Content Gap List instead.**

---

## A. Fetch plan

1. `web_fetch` the homepage (`html_extraction_method: markdown`).
2. Discover the full page set: try `/sitemap.xml`, then `/sitemap_index.xml`, then `robots.txt`, then parse the homepage nav.
3. Fetch the key pages: about, contact, services, locations/`vestigingen`/`winkels`, shop/menu, pricing, blog index. For multi-location, fetch **each** location page individually.
4. For visual/palette/builder detection, fetch the raw HTML and look at `<style>`, linked CSS, and inline `style=` attributes; check `<meta name="generator">`, script/CDN hosts, and class-name fingerprints.

---

## B. Identity (preserve verbatim)
- [ ] Business / brand name (exact casing, accents, legal suffix)
- [ ] Tagline / slogan
- [ ] Positioning sentences ("al 40 jaar…", "familiezaak sinds…")
- [ ] Founding year, founder names, family/origin story, milestones
- [ ] USPs and differentiators stated on the site
- [ ] Brand voice/tone (formal vs. warm vs. playful — quote 1–2 sample sentences)

## C. NAP — per location (copy exactly, never reformat)
- [ ] Street + number
- [ ] Postal code + city
- [ ] Region / province + country
- [ ] Phone(s) — note which is primary
- [ ] Email(s)
- [ ] Opening hours per day (note seasonal/holiday variations)
- [ ] GBP / Google Maps link or CID if exposed
- [ ] Geo coordinates if present

## D. Services / products (site structure)
- [ ] Full service or product list with the source's own descriptions
- [ ] Categories / groupings used
- [ ] B2B vs. B2C splits (→ candidate for separate landing pages, e.g. `/bedrijven` vs `/particulieren`)
- [ ] Niche offerings that deserve their own page (corporate, events, rouwwerk, etc.)
- [ ] Prices / "vanaf" signals if shown

## E. Social proof
- [ ] Testimonials — exact wording + attribution
- [ ] Review counts / star ratings (and the source/platform)
- [ ] Awards, certifications, memberships, press mentions
- [ ] Client/partner logos
- [ ] Case studies / portfolio items

## F. Assets & media
- [ ] Logo URL (prefer SVG; note if only raster)
- [ ] Real photography URLs — **distinguish real business photos from stock/iconography** (real = preserve; stock = candidate to replace)
- [ ] Flag low-res / watermarked / distorted images → deviation log
- [ ] Video embeds (YouTube/Vimeo IDs)
- [ ] Downloadable assets (brochures, menus, price lists)

## G. Design tokens (extract or infer)
- [ ] Existing color palette — pull hex from CSS or infer from screenshots; identify the **one** brand color buried under noise
- [ ] Typography — `font-family` declarations (display + body), weights in use
- [ ] Border-radius conventions, shadow style, spacing rhythm
- [ ] Any signature visual element worth amplifying (mural, reclaimed-wood counter, custom illustration)

## H. Technical & discards (flag to remove/replace)
- [ ] Site builder: Wix / Squarespace / WordPress+theme / Jimdo / custom (`<meta name="generator">`, asset hosts, class fingerprints) → flag to replace
- [ ] Footer credits ("Webdesign XYZ", "Made with Wix") → remove
- [ ] Existing analytics/pixels (GA4, Meta) → note for migration
- [ ] Broken links, mixed content, missing HTTPS
- [ ] Existing meta titles/descriptions (baseline to beat)
- [ ] Existing schema (often none or generic `LocalBusiness`)
- [ ] Pop-ups / intrusive interstitials → remove (mobile penalty + UX harm)
- [ ] Language(s) and locale — drives output language + `hreflang`

## I. Competitive context (from research, not the source site)
- [ ] Who ranks today for "<business type> <city>" (Maps top-3 + organic top-5)
- [ ] What they compete on; their schema/category choices
- [ ] Keyword opportunities and "near me" landscape
- [ ] The wedge: where this rebuild can out-rank them (depth, speed, schema, reviews, multi-page IA)

---

## Output of this phase
Two artifacts feed the blueprint:

1. **"What MUST Stay" list** — identity, NAP, services, real photos, color DNA (verbatim).
2. **Content Gap List** — everything useful but missing (no testimonials visible, no team photos, hours not stated, low-res hero, no reviews to embed), written as concrete requests to the business owner. Never fill these gaps with invention or AI-generated images of the real business.
