# Schema Templates — Ready-to-Paste JSON-LD (2026)

Copy, fill the `{{placeholders}}`, validate in Google's Rich Results Test before launch. **Rule: always use the most specific subtype.** Generic `LocalBusiness` is a fallback of last resort.

Common specific subtypes: `Florist`, `Restaurant`, `Bakery`, `CafeOrCoffeeShop`, `Dentist`, `Physician`, `MedicalClinic`, `HairSalon`, `BeautySalon`, `DaySpa`, `NailSalon`, `LegalService`, `Attorney`, `Notary`, `AccountingService`, `RealEstateAgent`, `AutoRepair`, `AutoDealer`, `Plumber`, `Electrician`, `HVACBusiness`, `RoofingContractor`, `GeneralContractor`, `MovingCompany`, `Locksmith`, `PetStore`, `VeterinaryCare`, `Optician`, `Pharmacy`, `Gym`, `SportsClub`, `TravelAgency`, `ProfessionalService`, `HomeAndConstructionBusiness`.

For NL/BE pages keep schema **keys in English** (schema.org is English); values in the site language.

---

## 1. Single-location business (specific subtype)

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "{{Florist}}",
  "@id": "https://{{domain}}/#business",
  "name": "{{Business Name}}",
  "image": "https://{{domain}}/images/storefront.jpg",
  "logo": "https://{{domain}}/images/logo.svg",
  "url": "https://{{domain}}/",
  "telephone": "{{+32 12 34 56 78}}",
  "email": "{{info@domain}}",
  "priceRange": "{{€€}}",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "{{Street 1}}",
    "addressLocality": "{{Tongeren}}",
    "postalCode": "{{3700}}",
    "addressRegion": "{{Limburg}}",
    "addressCountry": "BE"
  },
  "geo": { "@type": "GeoCoordinates", "latitude": {{50.7806}}, "longitude": {{5.4647}} },
  "hasMap": "https://www.google.com/maps?cid={{GBP_CID}}",
  "areaServed": [
    { "@type": "City", "name": "{{Tongeren}}" },
    { "@type": "City", "name": "{{Bilzen}}" }
  ],
  "openingHoursSpecification": [
    { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Monday","Tuesday","Wednesday","Thursday","Friday"], "opens": "09:00", "closes": "18:00" },
    { "@type": "OpeningHoursSpecification", "dayOfWeek": "Saturday", "opens": "09:00", "closes": "17:00" }
  ],
  "sameAs": [
    "https://www.facebook.com/{{handle}}",
    "https://www.instagram.com/{{handle}}"
  ]
}
</script>
```

---

## 2. Multi-location: parent Organization + branch nodes

**Parent (in site-wide layout / homepage):**

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": "https://{{domain}}/#org",
  "name": "{{Brand Name}}",
  "url": "https://{{domain}}/",
  "logo": "https://{{domain}}/images/logo.svg",
  "sameAs": ["https://www.facebook.com/{{handle}}", "https://www.instagram.com/{{handle}}"]
}
</script>
```

**Branch (one per location page, unique `@id`):**

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "{{HairSalon}}",
  "@id": "https://{{domain}}/{{tongeren}}/#business",
  "branchOf": { "@id": "https://{{domain}}/#org" },
  "parentOrganization": { "@id": "https://{{domain}}/#org" },
  "name": "{{Brand Name}} {{Tongeren}}",
  "url": "https://{{domain}}/{{tongeren}}/",
  "image": "https://{{domain}}/images/tongeren-storefront.jpg",
  "telephone": "{{+32 ...}}",
  "address": { "@type": "PostalAddress", "streetAddress": "{{...}}", "addressLocality": "{{Tongeren}}", "postalCode": "{{3700}}", "addressCountry": "BE" },
  "geo": { "@type": "GeoCoordinates", "latitude": {{lat}}, "longitude": {{lng}} },
  "hasMap": "https://www.google.com/maps?cid={{CID_TONGEREN}}",
  "areaServed": [{ "@type": "City", "name": "{{Tongeren}}" }],
  "openingHoursSpecification": [
    { "@type": "OpeningHoursSpecification", "dayOfWeek": ["Tuesday","Wednesday","Thursday","Friday"], "opens": "09:00", "closes": "18:00" },
    { "@type": "OpeningHoursSpecification", "dayOfWeek": "Saturday", "opens": "08:00", "closes": "16:00" }
  ]
}
</script>
```

Repeat the branch block for every location with its own `@id`, address, geo, CID, hours.

---

## 3. Service (one per service page)

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Service",
  "name": "{{Bruidsbloemwerk}}",
  "serviceType": "{{Wedding florals}}",
  "provider": { "@id": "https://{{domain}}/#business" },
  "areaServed": { "@type": "City", "name": "{{Tongeren}}" },
  "description": "{{One-sentence specific description from the source site.}}",
  "offers": { "@type": "Offer", "priceCurrency": "EUR", "price": "{{from 150}}" }
}
</script>
```

---

## 4. FAQPage (only with FAQs visible on the page)

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "{{Leveren jullie in heel Limburg?}}",
      "acceptedAnswer": { "@type": "Answer", "text": "{{Direct 2-3 sentence answer matching the on-page text verbatim.}}" }
    },
    {
      "@type": "Question",
      "name": "{{Question 2}}",
      "acceptedAnswer": { "@type": "Answer", "text": "{{Answer 2}}" }
    }
  ]
}
</script>
```

---

## 5. BreadcrumbList (site-wide)

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  "itemListElement": [
    { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://{{domain}}/" },
    { "@type": "ListItem", "position": 2, "name": "{{Locaties}}", "item": "https://{{domain}}/{{locaties}}/" },
    { "@type": "ListItem", "position": 3, "name": "{{Tongeren}}", "item": "https://{{domain}}/{{tongeren}}/" }
  ]
}
</script>
```

---

## 6. Review / AggregateRating (ONLY with real, visible reviews on page)

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "{{Florist}}",
  "@id": "https://{{domain}}/#business",
  "aggregateRating": {
    "@type": "AggregateRating",
    "ratingValue": "{{4.8}}",
    "reviewCount": "{{127}}"
  },
  "review": [
    {
      "@type": "Review",
      "author": { "@type": "Person", "name": "{{Real reviewer name}}" },
      "datePublished": "{{2026-05-01}}",
      "reviewRating": { "@type": "Rating", "ratingValue": "5" },
      "reviewBody": "{{Verbatim review text shown on the page.}}"
    }
  ]
}
</script>
```

Never fabricate `ratingValue`/`reviewCount`. If reviews aren't visible/verifiable, omit this block and add "embed live reviews" to the content gap list.

---

## 7. Speakable (FAQ / answer blocks)

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "WebPage",
  "speakable": {
    "@type": "SpeakableSpecification",
    "cssSelector": [".faq-answer", ".hero-summary"]
  }
}
</script>
```

---

## 8. Product / Offer (e-commerce or menu items)

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "{{Product}}",
  "image": "https://{{domain}}/images/{{product}}.jpg",
  "description": "{{...}}",
  "brand": { "@type": "Brand", "name": "{{Brand}}" },
  "offers": {
    "@type": "Offer",
    "priceCurrency": "EUR",
    "price": "{{29.95}}",
    "availability": "https://schema.org/InStock",
    "url": "https://{{domain}}/{{product-slug}}/"
  }
}
</script>
```

---

## Validation checklist before launch
- Every page has exactly the schema types it visibly supports — no orphan markup.
- All `@id`s unique and stable; branch nodes reference the parent `@id`.
- NAP in schema === NAP on page === NAP in GBP, character-for-character.
- `openingHoursSpecification` present on every location (feeds the "open now" badge + the 5th-ranked Local Pack factor).
- Passes Rich Results Test + Schema.org validator with zero errors.
