# Design System Patterns — Color, Type, Components by Category

Proven starting points that preserve brand soul while upgrading craft. **Default rule: keep the source's color DNA, restrain it, evolve it.** Pull the one real brand color out of the noise, add disciplined neutrals, introduce one signature treatment. Two fonts max. Never bury a real business under a generic template — amplify what's actually theirs.

When the user names a reference ("make it like HeyGen / Stripe / Linear"), lift that system's exact tokens and apply them to the business content, excluding the source category's clichés, keeping the real photos as the organic counterweight.

---

## Universal foundations

**Neutrals (always add these for breathing room):**
- `white` #FFFFFF · `mist` #F6F7F9 · `cloud` #ECEEF1 · `carbon` #14161A · `slate` #5B6470 · `border` #E3E6EA

**Type scale (mobile → desktop):**
- H1 `clamp(2rem, 5vw, 3.75rem)` / 1.05 / -0.02em
- H2 `clamp(1.5rem, 3.5vw, 2.5rem)`
- H3 `clamp(1.25rem, 2.5vw, 1.75rem)`
- Body `1.0625rem` / 1.65 · Small `0.875rem`

**Radii scale:** buttons `0.625rem` → cards `1rem` → wrapper sections `1.75rem`.

**Motion:** 150–250ms ease-out on hover/enter; one signature motion only; always honor `prefers-reduced-motion`.

**Photography:** real photos full-bleed, consistent warm or neutral grade, generous whitespace around them. Never stretch/distort; never AI-fabricate the real business.

---

## Category palettes & type pairings

Each = restrained brand-led primary + the universal neutrals. Pairings are display / body.

### Florist / garden / nursery
- Soul: organic, seasonal, handcrafted. Amplify real arrangement photos.
- Primary: deep botanical green #2F5D45 or dusty rose #C28B86, accent terracotta #D08B5B.
- Type: *Fraunces* or *Cormorant* / *Inter* or *Source Sans*.
- Signature: large rounded wrapper sections, asymmetric photo gallery.

### Dentist / medical / clinic
- Soul: clean, calm, trustworthy, clinical-but-human.
- Primary: medical teal #1E7F8C or trust blue #2563A6, accent soft mint #DCEFEF.
- Type: *Sora* or *Spline Sans* / *Inter*.
- Signature: airy spacing, soft shadows, reassuring micro-copy. No playful irreverence.

### Restaurant / café / bakery
- Soul: appetite, atmosphere, place. Hero on real food/interior photography.
- Primary: warm charcoal #2A2622 + ember #C2502E or saffron #E0A526.
- Type: *Playfair Display* or *DM Serif* / *DM Sans*.
- Signature: full-bleed food imagery, menu as a designed object, sticky reserve CTA.

### Legal / accounting / professional services
- Soul: authority, precision, discretion.
- Primary: deep navy #14233B or oxblood #6B2233, accent brass #B08D57.
- Type: *Libre Caslon* or *Newsreader* / *Inter Tight*.
- Signature: confident type hierarchy, restrained palette, credentials front-and-center.

### Auto repair / industrial / trades
- Soul: capable, durable, no-nonsense.
- Primary: graphite #1C1F24 + safety orange #F25C05 or hi-vis yellow #F2C200 (accents only — fails AA on white for body).
- Type: *Archivo* or *Saira* / *Inter*.
- Signature: bold blocks, diagonal accents, big tap targets, click-to-call everywhere.

### Hair / beauty / spa
- Soul: aspirational, tactile, calm luxury.
- Primary: warm taupe #9A8478 or blush #E8D5CE, accent gold #C9A35B.
- Type: *Cormorant Garamond* or *Marcellus* / *Jost*.
- Signature: editorial whitespace, soft duotone imagery, elegant booking flow.

### B2B / SaaS / clean-tech reference look (e.g. "make it like HeyGen/Stripe")
- Soul: precise, modern, confident.
- Primary: ink #0B0D12 + electric accent (cyan #22D3EE / violet #7C5CFF) — accent on CTAs only; carbon for body text.
- Type: *Geist* / *Geist* or *Inter* / *Inter*.
- Signature: glassy nav, gradient-edged cards, generous grid, crisp 1px borders, subtle glow on primary CTA.

---

## Tailwind config drop-in (adapt the tokens)

```js
// tailwind.config.js
export default {
  theme: {
    extend: {
      colors: {
        primary:  "#2F5D45",   // brand-led
        ink:      "#14161A",
        slate:    "#5B6470",
        mist:     "#F6F7F9",
        cloud:    "#ECEEF1",
        line:     "#E3E6EA",
        accent:   "#D08B5B"
      },
      borderRadius: { btn: "0.625rem", card: "1rem", wrap: "1.75rem" },
      fontFamily: {
        display: ['Fraunces', 'serif'],
        body:    ['Inter', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        soft: "0 1px 2px rgba(20,22,26,.04), 0 8px 24px rgba(20,22,26,.06)",
        lift: "0 8px 40px rgba(20,22,26,.12)"
      }
    }
  }
}
```

---

## Core component classes (6 essentials)

```html
<!-- Primary CTA -->
<a class="inline-flex items-center gap-2 rounded-btn bg-primary px-6 py-3 font-body font-semibold text-white shadow-soft transition hover:shadow-lift hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-primary/40">Bel direct</a>

<!-- Outline CTA -->
<a class="inline-flex items-center gap-2 rounded-btn border border-line px-6 py-3 font-body font-semibold text-ink transition hover:bg-mist">Vraag offerte</a>

<!-- Glass nav -->
<header class="sticky top-0 z-50 border-b border-line/60 bg-white/80 backdrop-blur-md">…</header>

<!-- Feature / service card -->
<div class="rounded-card border border-line bg-white p-6 shadow-soft transition hover:shadow-lift">…</div>

<!-- Large wrapper section -->
<section class="rounded-wrap bg-mist px-6 py-16 md:px-12 md:py-24">…</section>

<!-- Open/closed live badge -->
<span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700"><span class="h-2 w-2 rounded-full bg-emerald-500"></span> Nu open</span>
```

---

## Accessibility guardrails (check every build)
- Run AA contrast on brand primary against white **for body text**. Bright cyan/yellow/lime/orange usually fail → restrict to CTAs/accents, use `ink`/`carbon` for body.
- Visible focus rings on every interactive element.
- Tap targets ≥ 44px; test at 375 / 768 / 1024 / 1440.
- Honor `prefers-reduced-motion`; no autoplay motion that can't be paused.

---

## What "best possible today" looks like (the bar to clear)
- Server-rendered or static (Next.js/Astro), edge-hosted, CWV all green, Lighthouse 95+.
- One intentional display typeface, disciplined neutral system, one signature motion.
- Multi-page IA with a unique, content-rich landing per location/service.
- Real photography as the soul; never stock-for-stock replacement of the actual business.
- Full schema, live open/closed badges, click-to-call, embedded maps, on-page reviews.
- Sticky always-visible primary CTA, no intrusive pop-ups, mobile-first throughout.
