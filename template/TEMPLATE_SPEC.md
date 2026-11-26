# TEMPLATE_SPEC — master template (Belgian local trades, NL)

> **STATUS 2026-07-29 — BUILT, not a to-do list.** The template exists as 35 live pages in
> master location `dQESUYtfMJZKuQfQyeVy`, funnel `oMHYBke3bUWeR7C0mnv5`, snapshot
> `<YOUR_SNAPSHOT_ID>` (v4 — see template/FLEET.md for the version log).
> It was generated programmatically from
> `assets/trades-master-template.js` (one-time tier-2 build tooling), not hand-built —
> so this file is now the **reference for what is in there** and the source of truth if
> you regenerate it. To change the template: edit the generator, re-run the build,
> create a new snapshot version (see FLEET.md).
>
> **Only manual step left:** the three GHL forms ("Gratis offerte", "Contact",
> "Gegevens bijwerken") must be created once in the master location's form builder.
> `template deploy` then finds them by name in every client sub-account and writes their
> embed URLs into `form_offerte_url` / `form_contact_url` / `form_selfserve_url`
> automatically. Until they exist, those pages show the phone/mail fallback.

## Original build sheet (spec the generator implements)

Build sheet for the ONE-TIME hand build in the GHL **classic** funnel/website builder.
Every dynamic text = a merge tag `{{ custom_values.<key> }}` from `template/schema.json` (v1).
Nothing client-specific may be typed literally — if it varies per client, it is a custom value.

## Global rules (apply to every page)
- **Header** (saved as global section): logo image src = `{{ custom_values.logo_url }}`,
  alt = `{{ custom_values.business_name }}`; nav: Home, Diensten (dropdown 8), Regio's
  (dropdown 10), Realisaties, Over ons, Reviews, Contact; right side: phone button text
  `{{ custom_values.phone }}`, link `tel:{{ custom_values.phone_href }}`; primary button
  "Gratis offerte" → /gratis-offerte.
- **CTA banner** (global section, above footer on every content page):
  `{{ custom_values.cta_line }}` + button "Gratis offerte" + phone link.
- **Footer** (global section): logo, `{{ custom_values.business_name }}`,
  `{{ custom_values.address_street }}, {{ custom_values.address_postcode }} {{ custom_values.address_city }}`,
  `BTW {{ custom_values.btw_number }}`, phone, email, opening hours (3 lines:
  `opening_hours_weekdays` / `_saturday` / `_sunday`), links: Privacy, Voorwaarden, Cookies,
  Google-profiel → `{{ custom_values.gmb_link }}`, social icons → `facebook_url` /
  `instagram_url` (icons point at the CVs; unused = value `#`), optional WhatsApp float →
  `{{ custom_values.whatsapp_link }}`.
- **Trust bar** (reusable section, used on home/estimate/service pages):
  `{{ custom_values.years_experience }} jaar ervaring` · `{{ custom_values.usp_1 }}` ·
  `{{ custom_values.usp_2 }}` · `{{ custom_values.usp_3 }}`.
- **SEO title pattern**: see per page. Meta description: reuse the page's intro CV.
- **Colors**: build everything with the 3 global colors (primary/accent/dark) from the
  builder's global styles — never hardcode a hex in a section. Injection method per
  Phase-1d verdict (custom-CSS with `{{ custom_values.color_* }}` if merge tags resolve
  there; otherwise documented gap-filler).
- **Images other than logo**: royalty-free trade-neutral stock baked INTO the template
  (frozen). Per-client photo swaps are a Phase-5 self-serve action, not deploy scope.

## Page inventory (32)

| # | Page | Path | Title tag |
|---|------|------|-----------|
| 1 | Home | `/` | `{{ custom_values.trade }} in {{ custom_values.address_city }} — {{ custom_values.business_name }}` |
| 2–9 | Dienst 1–8 | `/diensten/dienst-N` | `{{ custom_values.service_N_name }} — {{ custom_values.business_name }}` |
| 10–19 | Regio 1–10 | `/regio/regio-N` | `{{ custom_values.trade }} in {{ custom_values.location_N }} — {{ custom_values.business_name }}` |
| 20 | Gratis offerte | `/gratis-offerte` | `Gratis offerte — {{ custom_values.business_name }}` |
| 21 | Reviews | `/reviews` | `Reviews — {{ custom_values.business_name }}` |
| 22 | Over ons | `/over-ons` | `Over ons — {{ custom_values.business_name }}` |
| 23 | Realisaties | `/realisaties` | `Realisaties — {{ custom_values.business_name }}` |
| 24 | Werkwijze | `/werkwijze` | `Onze werkwijze — {{ custom_values.business_name }}` |
| 25 | Veelgestelde vragen | `/faq` | `Veelgestelde vragen — {{ custom_values.business_name }}` |
| 26 | Contact | `/contact` | `Contact — {{ custom_values.business_name }}` |
| 27 | Bedankt (offerte) | `/bedankt` | `Bedankt — {{ custom_values.business_name }}` |
| 28 | Bedankt (contact) | `/bedankt-contact` | same pattern |
| 29 | Privacybeleid | `/privacy` | `Privacybeleid — {{ custom_values.business_name }}` |
| 30 | Algemene voorwaarden | `/voorwaarden` | `Algemene voorwaarden — {{ custom_values.business_name }}` |
| 31 | Cookiebeleid | `/cookies` | `Cookiebeleid — {{ custom_values.business_name }}` |
| 32 | 404 | `/404` | `Pagina niet gevonden — {{ custom_values.business_name }}` |

## Per-page sections

### 1. Home
1. Hero: H1 `{{ custom_values.trade }} in {{ custom_values.address_city }} en omgeving`,
   sub `{{ custom_values.tagline }}`, buttons "Gratis offerte" + `tel:` phone.
2. Trust bar (global).
3. Intro: `{{ custom_values.home_intro }}`.
4. Diensten grid, 8 cards: title `{{ custom_values.service_N_name }}`, text
   `{{ custom_values.service_N_short }}`, link `/diensten/dienst-N`.
5. Werkwijze teaser: 3 static steps (contact → offerte → uitvoering), link /werkwijze.
6. Regio section: `{{ custom_values.service_area_intro }}` + 10 links
   `{{ custom_values.location_N }}` → `/regio/regio-N`.
7. Reviews teaser: 3 static placeholder quotes (template-frozen) + button → /reviews
   + `{{ custom_values.review_link }}` "Laat een review achter".
8. CTA banner + footer (global).

### 2–9. Dienst N (identical layout, N = 1..8)
1. Hero (small): H1 `{{ custom_values.service_N_name }}`, sub
   `{{ custom_values.trade }} — {{ custom_values.business_name }}`.
2. Body: `{{ custom_values.service_N_long }}` (paragraph element; \n\n renders as breaks).
3. Trust bar.
4. "Ook interessant": 3 static links to sibling service pages (fixed per page).
5. Regio links block (same as home §6).
6. CTA banner + footer.

### 10–19. Regio N (identical layout, N = 1..10)
1. H1 `Uw {{ custom_values.trade }} in {{ custom_values.location_N }}`.
2. Body: `{{ custom_values.service_area_intro }}` + fixed template paragraph that weaves
   in `{{ custom_values.location_N }}`, `{{ custom_values.business_name }}`,
   `{{ custom_values.phone }}` ("Actief in {{ custom_values.location_N }} en omliggende
   gemeenten…").
3. Diensten grid (8 cards, same as home §4).
4. Trust bar. 5. CTA banner + footer.

### 20. Gratis offerte
1. H1 `Vraag uw gratis offerte aan`, sub `{{ custom_values.usp_1 }}`.
2. GHL form (template-frozen fields: naam, e-mail, telefoon, gemeente, omschrijving,
   foto-upload) → submit action: redirect `/bedankt`.
3. Trust bar + "Waarom {{ custom_values.business_name }}?" 3 bullets = usp_1..3.
4. Footer.

### 21. Reviews
1. H1 `Wat klanten zeggen over {{ custom_values.business_name }}`.
2. GHL reviews widget (native, pulls from location's own reputation) — or 6 static
   placeholder cards if widget unavailable in classic builder.
3. CTA: button "Schrijf een review" → `{{ custom_values.review_link }}`; link "Bekijk ons
   Google-profiel" → `{{ custom_values.gmb_link }}`.
4. CTA banner + footer.

### 22. Over ons
1. H1 `Over {{ custom_values.business_name }}`, sub `{{ custom_values.tagline }}`.
2. Body `{{ custom_values.about_text }}` + stock team/work image.
3. Trust bar. 4. CTA banner + footer.

### 23. Realisaties
1. H1 `Onze realisaties`. 2. Gallery grid of 9 template-frozen stock images (client swaps
   own photos later via Phase-5 self-serve). 3. CTA banner + footer.

### 24. Werkwijze
1. H1 `Zo werken wij`. 2. 4 numbered steps (static copy, weaves in
   `{{ custom_values.phone }}` at step 1 and `{{ custom_values.usp_1 }}` at step 2).
3. CTA banner + footer.

### 25. FAQ
1. H1 `Veelgestelde vragen`. 2. 8 static Q&A accordions (generic trades questions:
   offerte, timing, garantie, premies, betaling, verzekering, regio, contact — weave in
   `{{ custom_values.business_name }}` / `{{ custom_values.phone }}` where natural).
3. CTA banner + footer.

### 26. Contact
1. H1 `Contacteer {{ custom_values.business_name }}`.
2. Two-column: (a) NAW block — address CVs, phone, email, opening hours CVs, links
   `{{ custom_values.gmb_link }}`; (b) GHL contact form → redirect `/bedankt-contact`.
3. Footer.

### 27/28. Bedankt (×2)
H1 `Bedankt voor uw aanvraag!`, text "We nemen binnen 1 werkdag contact op. Dringend?
Bel `{{ custom_values.phone }}`." Footer. (27 = offerte, 28 = contact — separate pages so
tracking pixels can differ later.)

### 29–31. Privacy / Voorwaarden / Cookies
Static NL legal text (template-frozen, GDPR-sane) with CVs woven in: business_name,
address CVs, btw_number, email. No other dynamic content.

### 32. 404
H1 `Pagina niet gevonden`, button → home, phone link. Footer.

## Build checklist for the hand build
- [ ] All colors via global styles, zero hardcoded hex in sections.
- [ ] Header/footer/CTA-banner as shared/global sections (edit once).
- [ ] Every merge tag spelled exactly as in schema.json (deploy verify greps for
      unresolved `{{ custom_values.` — a typo'd key shows up as unresolved text).
- [ ] Both forms wired to redirects, not GHL default thank-you.
- [ ] Favicon + og-image set at funnel level.
- [ ] After build: create master snapshot, record snapshot ID in PLAN.md.
