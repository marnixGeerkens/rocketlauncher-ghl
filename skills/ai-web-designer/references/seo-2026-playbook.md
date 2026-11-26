# SEO 2026 Playbook — Local, Maps, Organic, AI Overviews

The current state of what actually moves rankings, grounded in the Whitespark 2026 Local Search Ranking Factors survey (47 experts, 187 factors), Sterling Sky controlled tests, and Localo SERP analysis. Use this to make ranking-relevant decisions in the rebuild blueprint. **When a tactic here contradicts older "best practice" the user remembers, trust this file.**

---

## 0. The three battlegrounds (each weights factors differently)

1. **Local Pack / Maps** — the map + 3 listings. Dominated by Google Business Profile + reviews + proximity.
2. **Local Organic** — blue links below the pack. Dominated by on-page + links + content depth.
3. **AI Search Visibility** — AI Overviews, ChatGPT, Gemini, Perplexity. No single factor dominates; citations and on-page authority matter most.

The one signal that carries across all three: **on-page quality and structure.** A custom site with deep, specific, well-structured content feeds the Local Pack, ranks organically, and gets cited by AI. A thin template site fails all three. This is the wedge a rebuild exploits.

---

## 1. Local Pack / Maps weighting (2026)

Approximate share of ranking influence:

- **Proximity to searcher — ~55%.** Uncontrollable. Don't fight it; maximize everything else so you win the searches where you *are* close.
- **Google Business Profile signals — ~32%.** 8 of the top 10 Local Pack factors come straight from the GBP.
- **Review signals — ~16–20%, rising.** The strongest factor you fully control.
- **On-page signals — ~19%.** The website still feeds Maps; AI reads it to understand the business.
- **Link signals — ~11%.** Quality over quantity; local relevance over volume.

### Top controllable factors, ranked
1. **Primary GBP category — the #1 controllable Local Pack signal.** Specificity wins. `Pediatric Dentist` beats `Dentist`. `Emergency Plumber` beats `Plumber`. `Florist` beats `Gift Shop`. Add 2–3 secondary categories, but Google weights the primary one far more.
2. **Reviews** — velocity (steady new reviews beats a one-time burst), recency, total count, response rate (respond to 80%+ for a measurable boost), sentiment, and depth (longer reviews correlate with top-3). Top-3 listings average 200+ reviews.
3. **Keyword in business name** — tested as a real boost (controversial). Never fake the name; but a legitimately registered DBA like "Johnson's AC Repair Dallas" is a legitimate advantage.
4. **Open at time of search — the 5th most influential Local Pack factor in 2026.** This is why the rebuild ships **live open/closed badges driven by `openingHoursSpecification`** on every location page, and why accurate hours in GBP + on-site matter.
5. **Behavioral / engagement signals — climbing fast:** clicks, calls, direction requests, customer-uploaded photos, post-click engagement, profile freshness. Profiles that go 30+ days without posts/photos see impression drops. The algorithm rewards profiles that "look alive."

### Myths to ignore (controlled-test debunked)
- **GBP posts do NOT directly affect rankings.** A 9-week Sterling Sky study across 441 keywords found zero ranking movement. Posts still help CTR/engagement, so keep them in the off-site plan — but never sell them as a ranking lever.
- **Keywords in customer review *text* don't help.** Keywords in the **business's response** to reviews do (Google indexes response text as a relevance signal). Bake review-response templates that naturally include service + city.
- **Defined service areas don't influence Maps rankings.** Verified physical address does. For Service Area Businesses, a staffed physical office remains the best ranking tactic despite Google's "hide address" guidance.

---

## 2. On-page / Local Organic (the rebuild's home turf)

This is where a better website directly outranks competitors. Non-negotiables baked into every page:

- **One unique page per location / service / audience.** Real, distinct content — never city-name string replacement. Each location page = its own H1, story, photos, FAQ, reviews, schema `@id`, and embedded map.
- **Exact-match NAP everywhere**, identical to the GBP, identical across the footer, contact page, and schema. Inconsistency erodes Google's confidence and drops you in both Maps and AI.
- **Entity clarity:** state plainly *what* the business is, *where* it operates, *who* it serves, in crawlable text near the top of the page. AI systems extract entities from this.
- **Service depth:** a real page per service with specifics (process, materials, price signals, FAQs), not a bulleted list dumped on the homepage. Depth = relevance for both organic and AI.
- **Internal linking:** home → services → locations → blog, with descriptive anchors. Pass authority to money pages.
- **Title tags:** keyword + location, <60 chars, front-load the term. **Meta descriptions:** ~155 chars with USP + CTA.
- **Exactly one H1 per page.** H2/H3 mirror the search questions.
- **Fresh content engine:** a blog answering local + service questions (see §5). 90-day cadence.

---

## 3. Technical SEO + Core Web Vitals (2026 thresholds)

Google's "good" thresholds (INP replaced FID in 2024):
- **LCP ≤ 2.5s** good (rebuild target: < 2.0s)
- **INP ≤ 200ms** good (rebuild target: < 200ms)
- **CLS ≤ 0.1** good (rebuild target: < 0.05)
- **Lighthouse mobile** 95+ target.

Implementation defaults:
- Modern framework, server-rendered or static (Next.js / Astro), shipped to a fast edge host.
- **Images:** AVIF with WebP fallback, explicit width/height (zero CLS), `loading="lazy"` by default, `fetchpriority="high"` on the LCP hero image, responsive `srcset`.
- **Fonts:** `font-display: swap`, preload the one display font, subset to used glyphs.
- Minimal JS on first paint; defer non-critical scripts.
- HTTPS + HSTS, clean canonical rules, `hreflang` for locale (`nl-be`, `fr-be`, `en-us`…), XML sitemap, sane `robots.txt`.
- Mobile-first: 70%+ of local traffic is mobile; design and test mobile first.

---

## 4. Structured data / schema (relevance signal Google + AI both read)

Use the most **specific** schema subtype, never generic `LocalBusiness` when a subtype exists (`Florist`, `Dentist`, `Restaurant`, `HairSalon`, `LegalService`, `AutoRepair`, `Plumber`, `Electrician`…). See `schema-templates.md` for ready snippets.

Rules:
- **Multi-location:** one parent `Organization` + one branch node per location, each with its own `@id`, `address`, `geo`, `openingHoursSpecification`, `hasMap` (CID), `areaServed` (specific city names, not regions).
- `FAQPage` on pages with visible FAQs; `BreadcrumbList` site-wide; `Service` per service page.
- **`Review` / `AggregateRating` only when real reviews are visible on the page.** Google ignores (and can penalize) self-serving review markup without on-page reviews.
- `speakable` on FAQ/answer blocks where voice/AI extraction matters.
- Validate every page against Rich Results Test before launch.

---

## 5. Content & blog as an SEO + AI engine (90-day plan)

The blog exists to rank for queries the money pages can't, and to feed AI Overviews:
- **Question-first content.** Mine "People Also Ask," GBP Q&A, and real customer questions. Answer each in a direct 2–3 sentence lead, then expand. This format is what AI Overviews lift verbatim.
- **Local intent posts:** "<service> in <city>", "best <thing> near <neighborhood>", seasonal/local-event tie-ins.
- **Comparison & decision posts:** "<option A> vs <option B>", "how much does <service> cost in <region>".
- **Cadence:** 1–2 posts/week, each internally linked to the relevant service/location page.
- **Entity consistency:** same business name, NAP, and positioning across site, GBP, socials, and citations — AI penalizes inconsistency.

---

## 6. AEO — winning AI Overviews & assistant answers

The factors that get a local business cited in an AI Overview overlap heavily with strong local SEO; there's no separate magic. What tilts it:
- **Unstructured citation quality** is the #4 factor for AI search visibility (Whitespark 2026) — get mentioned on authoritative local sources (local news, chambers, directories), not just link-built.
- **Direct-answer formatting:** lead every FAQ/answer with the answer in 2–3 plain sentences. AI extracts the lead, not the windup.
- **Entity & NAP consistency** across all channels — the single biggest trust signal for AI.
- **Speakable schema** + clean semantic HTML so assistants can parse answers.
- A business already ranking top-3 in Maps is already well-positioned for AI Overviews; the rebuild's job is to make the underlying signals (on-page depth, schema, consistency, reviews) bulletproof.

---

## 7. Off-site / GBP action plan (hand to the business owner)

The rebuild can't touch the GBP directly, so it ships an action list:
1. **Claim & verify** the profile (≈11% of profiles are unclaimed → editable by anyone).
2. **Primary category** = most specific match; 3–5 secondary categories for real adjacent services.
3. **Complete every field:** hours (accurate — feeds the "open now" factor), services, products, attributes, description, photos.
4. **NAP citations:** 10–15 quality directories for the locale (for BE: Google, Apple Maps, Bing Places, GoudenGids/Pages d'Or, KBO-linked listings, sector directories), NAP **identical** to the site.
5. **Review velocity engine:** direct review link, ask every customer, steady weekly flow > bursts, respond to 80%+ within 24–48h with service + city woven in naturally.
6. **Freshness:** weekly photos/posts to keep the profile "alive" (engagement, not ranking — but the freshness signal is real).
7. **Local links:** chambers, local press, sponsorships, partnerships.

---

## 8. Accessibility = ranking + conversion + legal

WCAG 2.1 AA is both an ethics/legal baseline and a UX/ranking asset:
- Contrast AA on all text — **warn explicitly if the brand accent fails on white for body text** (bright cyan/yellow/lime are the usual offenders → restrict them to CTAs/accents, use carbon/near-black for body copy).
- Semantic HTML, keyboard nav, visible focus states, `prefers-reduced-motion`.
- Alt text on all meaningful images (also helps image search + AI parsing).

---

## 9. 90-day success metrics (set these in the blueprint)

- **Top-3 Maps** for primary "<service> <city>" queries.
- **Top-5 organic** for the same.
- **CWV all green** on mobile, Lighthouse 95+.
- **Review velocity** up and sustained; response rate ≥ 80%.
- **GBP engagement uplift** (calls, direction requests, profile views).
- **AI Overview inclusion** for ≥1 primary query.
- **Bounce rate down / time-on-page up** vs. the old site.

Initial movement typically shows in weeks; compounding gains come from sustained consistency. State targets as outcomes, not calendar promises.
