/**
 * Master template generator — Belgian local trades, NL, 32 pages.
 *
 * Runs INSIDE the logged-in GHL tab (page context) as the one-time build tool.
 * Every client-specific string is a {{ custom_values.* }} merge tag from
 * template/schema.json v1 — live-verified 2026-07-29 to resolve in element content
 * AND inside a <style> block within a c-custom-code element (that is how the three
 * brand colors stay tier-1 settable).
 *
 * Exposes window.RLU_TPL = { pages: [...], html(pageSpec) }.
 */
(() => {
  const CV = (k) => `{{ custom_values.${k} }}`;
  const S = (n) => ({ name: CV(`service_${n}_name`), short: CV(`service_${n}_short`), long: CV(`service_${n}_long`), slug: `dienst-${n}` });
  const SERVICES = [1, 2, 3, 4, 5, 6, 7, 8].map(S);
  const LOCS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ name: CV(`location_${n}`), slug: `regio-${n}` }));

  const CSS = `
<style>
/* Archivo (sturdy, slightly condensed grotesque) for headings + Source Sans 3 for body:
   reads as a real trade business rather than the default Inter/Roboto template look.
   GHL already preconnects fonts.gstatic.com, so this costs no extra handshake. */
@import url('https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=Source+Sans+3:wght@400;600;700&display=swap');
:root{
  --rlu-font-head:'Archivo','Arial Narrow',system-ui,sans-serif;
  --rlu-font-body:'Source Sans 3',system-ui,-apple-system,'Segoe UI',sans-serif;
  --rlu-primary: ${CV('color_primary')};
  --rlu-accent: ${CV('color_accent')};
  --rlu-dark: ${CV('color_dark')};
  --rlu-ink:#16181d; --rlu-muted:#5b6472; --rlu-line:#e6e9ef; --rlu-bg:#ffffff; --rlu-soft:#f6f8fb;
  --rlu-radius:14px; --rlu-max:1180px;
}
.rlu *{box-sizing:border-box}
.rlu{font-family:var(--rlu-font-body);color:var(--rlu-ink);line-height:1.6;background:var(--rlu-bg);-webkit-font-smoothing:antialiased}
.rlu img{max-width:100%;height:auto;display:block}
.rlu a{color:inherit;text-decoration:none}
.rlu-wrap{max-width:var(--rlu-max);margin:0 auto;padding:0 20px}
.rlu h1,.rlu h2,.rlu h3{font-family:var(--rlu-font-head);line-height:1.12;margin:0 0 .5em;letter-spacing:-.015em;font-weight:800}
.rlu h1{font-size:clamp(2rem,4.6vw,3.4rem)}
.rlu h2{font-size:clamp(1.5rem,3vw,2.25rem)}
.rlu h3{font-size:1.15rem}
.rlu p{margin:0 0 1em}
.rlu-btn{display:inline-flex;align-items:center;gap:.5rem;padding:.85rem 1.5rem;border-radius:999px;font-family:var(--rlu-font-head);font-weight:700;font-size:.98rem;letter-spacing:.01em;transition:transform .15s ease,box-shadow .15s ease;white-space:nowrap}
.rlu-btn--primary{background:var(--rlu-primary);box-shadow:0 6px 18px rgba(0,0,0,.14)}
.rlu-btn--ghost{border:2px solid rgba(255,255,255,.5)}
.rlu-btn--dark{border:2px solid var(--rlu-dark)}
/* GHL's own page stylesheet colors every <a> with its theme link color, which beat a
   plain .rlu-btn--primary{color:#fff} and left dark text on the dark button. */
.rlu a.rlu-btn--primary,.rlu a.rlu-btn--ghost{color:#fff !important}
.rlu a.rlu-btn--dark{color:var(--rlu-dark) !important}
.rlu a.rlu-tel{color:var(--rlu-dark) !important}
.rlu-foot a{color:#c7ccd6 !important}
.rlu-foot a.rlu-logo{color:#fff !important}
.rlu-btn:hover{transform:translateY(-2px)}
/* header */
.rlu-head{position:sticky;top:0;z-index:40;background:rgba(255,255,255,.94);backdrop-filter:blur(10px);border-bottom:1px solid var(--rlu-line)}
.rlu-head__in{display:flex;align-items:center;gap:1.5rem;padding:.7rem 20px;max-width:var(--rlu-max);margin:0 auto}
.rlu-logo{display:flex;align-items:center;gap:.6rem;font-weight:800;font-size:1.05rem}
.rlu-logo img{height:40px;width:auto}
.rlu-nav{display:flex;gap:1.15rem;margin-left:auto;font-size:.94rem;font-weight:600;flex-wrap:wrap}
.rlu-nav a:hover{color:var(--rlu-primary)}
.rlu-head__cta{display:flex;gap:.6rem;align-items:center}
.rlu-tel{font-weight:800;color:var(--rlu-dark);white-space:nowrap}
@media(max-width:900px){.rlu-nav{display:none}}
/* hero */
.rlu-hero{position:relative;background:linear-gradient(135deg,var(--rlu-dark) 0%,color-mix(in srgb,var(--rlu-dark) 70%,var(--rlu-primary)) 100%);color:#fff;padding:5rem 0 4.5rem;overflow:hidden}
.rlu-hero::after{content:"";position:absolute;inset:auto -10% -40% auto;width:520px;height:520px;border-radius:50%;background:var(--rlu-accent);opacity:.16;filter:blur(10px)}
.rlu-hero__in{position:relative;z-index:2;max-width:760px}
.rlu-hero p.rlu-sub{font-size:1.16rem;opacity:.92;max-width:620px}
.rlu-hero--sm{padding:3.2rem 0 2.8rem}
.rlu-hero__acts{display:flex;gap:.75rem;flex-wrap:wrap;margin-top:1.6rem}
/* trust */
.rlu-trust{background:var(--rlu-soft);border-bottom:1px solid var(--rlu-line)}
.rlu-trust__in{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;padding:1.3rem 20px;max-width:var(--rlu-max);margin:0 auto;text-align:center;font-weight:700;font-size:.95rem}
.rlu-trust b{display:block;color:var(--rlu-primary);font-size:1.35rem}
@media(max-width:780px){.rlu-trust__in{grid-template-columns:repeat(2,1fr)}}
/* sections */
.rlu-sec{padding:4.2rem 0}
.rlu-sec--soft{background:var(--rlu-soft)}
.rlu-lead{max-width:760px;color:var(--rlu-muted);font-size:1.06rem}
.rlu-grid{display:grid;gap:1.1rem;grid-template-columns:repeat(4,1fr);margin-top:2rem}
@media(max-width:1000px){.rlu-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:600px){.rlu-grid{grid-template-columns:1fr}}
.rlu-card{background:#fff;border:1px solid var(--rlu-line);border-radius:var(--rlu-radius);padding:1.5rem;transition:box-shadow .18s ease,transform .18s ease;display:flex;flex-direction:column}
.rlu-card:hover{box-shadow:0 14px 34px rgba(16,24,40,.09);transform:translateY(-3px)}
.rlu-card__ic{width:42px;height:42px;border-radius:11px;background:color-mix(in srgb,var(--rlu-primary) 14%,#fff);color:var(--rlu-primary);display:grid;place-items:center;font-weight:800;margin-bottom:.9rem}
.rlu-card p{color:var(--rlu-muted);font-size:.95rem;flex:1}
.rlu-card__more{margin-top:.9rem;font-weight:700;color:var(--rlu-primary);font-size:.92rem}
.rlu-chips{display:flex;flex-wrap:wrap;gap:.55rem;margin-top:1.6rem}
.rlu-chip{border:1px solid var(--rlu-line);background:#fff;border-radius:999px;padding:.5rem 1rem;font-weight:600;font-size:.92rem}
.rlu-chip:hover{border-color:var(--rlu-primary);color:var(--rlu-primary)}
.rlu-steps{display:grid;grid-template-columns:repeat(4,1fr);gap:1.1rem;margin-top:2rem;counter-reset:s}
@media(max-width:900px){.rlu-steps{grid-template-columns:repeat(2,1fr)}}
.rlu-step{padding:1.4rem;border-radius:var(--rlu-radius);background:#fff;border:1px solid var(--rlu-line)}
.rlu-step::before{counter-increment:s;content:counter(s);display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--rlu-dark);color:#fff;font-weight:800;margin-bottom:.8rem}
.rlu-body{max-width:800px;font-size:1.05rem}
.rlu-body p{color:var(--rlu-ink)}
.rlu-quote{background:#fff;border:1px solid var(--rlu-line);border-radius:var(--rlu-radius);padding:1.5rem}
.rlu-quote__stars{color:var(--rlu-accent);font-size:1.05rem;letter-spacing:2px}
.rlu-faq{border-bottom:1px solid var(--rlu-line);padding:1.1rem 0}
.rlu-faq h3{margin-bottom:.3rem}
.rlu-faq p{color:var(--rlu-muted);margin:0}
.rlu-split{display:grid;grid-template-columns:1fr 1fr;gap:2.4rem;align-items:start}
@media(max-width:900px){.rlu-split{grid-template-columns:1fr}}
.rlu-nap{display:grid;gap:.55rem;font-size:1rem}
.rlu-nap b{color:var(--rlu-dark)}
/* cta banner */
.rlu-cta{background:var(--rlu-dark);color:#fff;padding:3rem 0}
.rlu-cta__in{display:flex;align-items:center;justify-content:space-between;gap:1.6rem;flex-wrap:wrap;max-width:var(--rlu-max);margin:0 auto;padding:0 20px}
.rlu-cta h2{margin:0;font-size:clamp(1.35rem,2.6vw,2rem)}
/* footer */
.rlu-foot{background:#0f1116;color:#c7ccd6;padding:3.2rem 0 2rem;font-size:.94rem}
.rlu-foot__grid{display:grid;grid-template-columns:1.4fr 1fr 1fr 1.1fr;gap:2rem}
@media(max-width:900px){.rlu-foot__grid{grid-template-columns:1fr 1fr}}
@media(max-width:560px){.rlu-foot__grid{grid-template-columns:1fr}}
.rlu-foot h4{color:#fff;font-size:.95rem;margin:0 0 .8rem;letter-spacing:.04em;text-transform:uppercase}
.rlu-foot a:hover{color:#fff}
.rlu-foot ul{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}
.rlu-foot__bar{border-top:1px solid #22262f;margin-top:2.4rem;padding-top:1.2rem;display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;color:#8a92a1;font-size:.86rem}
.rlu-legal{max-width:820px;color:var(--rlu-muted)}
.rlu-legal h2{color:var(--rlu-ink);font-size:1.3rem;margin-top:2rem}
@media (prefers-reduced-motion:reduce){.rlu *{transition:none!important}}
</style>`;

  const navServices = SERVICES.map((s) => `<a href="/${s.slug}">${s.name}</a>`).join('');
  const HEAD = `
<header class="rlu-head"><div class="rlu-head__in">
  <a class="rlu-logo" href="/"><img src="${CV('logo_url')}" alt="${CV('business_name')}" onerror="this.remove()"><span>${CV('business_name')}</span></a>
  <nav class="rlu-nav">
    <a href="/">Home</a><a href="/diensten">Diensten</a><a href="/regio">Regio's</a>
    <a href="/realisaties">Realisaties</a><a href="/over-ons">Over ons</a><a href="/reviews">Reviews</a><a href="/contact">Contact</a>
  </nav>
  <div class="rlu-head__cta">
    <a class="rlu-tel" href="tel:${CV('phone_href')}">${CV('phone')}</a>
    <a class="rlu-btn rlu-btn--primary" href="/gratis-offerte">Gratis offerte</a>
  </div>
</div></header>`;

  const TRUST = `
<section class="rlu-trust"><div class="rlu-trust__in">
  <div><b>${CV('years_experience')}</b>jaar ervaring</div>
  <div>${CV('usp_1')}</div><div>${CV('usp_2')}</div><div>${CV('usp_3')}</div>
</div></section>`;

  const CTA = `
<section class="rlu-cta"><div class="rlu-cta__in">
  <h2>${CV('cta_line')}</h2>
  <div style="display:flex;gap:.7rem;flex-wrap:wrap">
    <a class="rlu-btn rlu-btn--primary" href="/gratis-offerte">Gratis offerte</a>
    <a class="rlu-btn rlu-btn--ghost" href="tel:${CV('phone_href')}">${CV('phone')}</a>
  </div>
</div></section>`;

  const FOOT = `
<footer class="rlu-foot"><div class="rlu-wrap">
  <div class="rlu-foot__grid">
    <div>
      <a class="rlu-logo" href="/" style="color:#fff"><img src="${CV('logo_url')}" alt="${CV('business_name')}" onerror="this.remove()"><span>${CV('business_name')}</span></a>
      <p style="margin-top:.9rem">${CV('tagline')}</p>
      <p>BTW ${CV('btw_number')}</p>
    </div>
    <div><h4>Diensten</h4><ul>${SERVICES.map((s) => `<li><a href="/${s.slug}">${s.name}</a></li>`).join('')}</ul></div>
    <div><h4>Regio's</h4><ul>${LOCS.map((l) => `<li><a href="/${l.slug}">${l.name}</a></li>`).join('')}</ul></div>
    <div>
      <h4>Contact</h4>
      <ul class="rlu-nap">
        <li>${CV('address_street')}</li>
        <li>${CV('address_postcode')} ${CV('address_city')}</li>
        <li><a href="tel:${CV('phone_href')}">${CV('phone')}</a></li>
        <li><a href="mailto:${CV('email')}">${CV('email')}</a></li>
        <li>${CV('opening_hours_weekdays')}</li>
        <li>${CV('opening_hours_saturday')}</li>
        <li>${CV('opening_hours_sunday')}</li>
        <li><a href="${CV('gmb_link')}" rel="noopener">Google-profiel</a></li>
      </ul>
    </div>
  </div>
  <div class="rlu-foot__bar">
    <span>&copy; ${CV('business_name')}</span>
    <span><a href="/privacy">Privacybeleid</a> &middot; <a href="/voorwaarden">Algemene voorwaarden</a> &middot; <a href="/cookies">Cookiebeleid</a> &middot; <a href="/instellingen">Gegevens bijwerken</a></span>
  </div>
</div></footer>`;

  const SCHEMA = `
<script type="application/ld+json">{"@context":"https://schema.org","@type":"HomeAndConstructionBusiness","name":"${CV('business_name')}","description":"${CV('tagline')}","telephone":"${CV('phone')}","email":"${CV('email')}","image":"${CV('logo_url')}","vatID":"${CV('btw_number')}","address":{"@type":"PostalAddress","streetAddress":"${CV('address_street')}","postalCode":"${CV('address_postcode')}","addressLocality":"${CV('address_city')}","addressCountry":"BE"},"areaServed":[${LOCS.map((l) => `"${l.name}"`).join(',')}],"sameAs":["${CV('gmb_link')}"]}<\/script>`;

  /**
   * GHL form embed. The URL lives in a custom value that `template deploy` fills in
   * automatically (it looks the form up by name in the freshly imported sub-account —
   * form ids differ per import, so they can never be baked into the template).
   * Empty CV → the iframe collapses and the phone/mail fallback stays visible.
   */
  const formEmbed = (cvKey) => `
    <iframe src="${CV(cvKey)}" style="width:100%;min-height:560px;border:0;border-radius:var(--rlu-radius);background:#fff" loading="lazy" title="Formulier"></iframe>
    <p class="rlu-lead" style="margin-top:.8rem">Liever direct? Bel <a href="tel:${CV('phone_href')}" style="color:var(--rlu-primary);font-weight:700">${CV('phone')}</a> of mail <a href="mailto:${CV('email')}" style="color:var(--rlu-primary);font-weight:700">${CV('email')}</a>.</p>`;

  const hero = (h1, sub, small) => `
<section class="rlu-hero${small ? ' rlu-hero--sm' : ''}"><div class="rlu-wrap"><div class="rlu-hero__in">
  <h1>${h1}</h1><p class="rlu-sub">${sub}</p>
  <div class="rlu-hero__acts">
    <a class="rlu-btn rlu-btn--primary" href="/gratis-offerte">Gratis offerte aanvragen</a>
    <a class="rlu-btn rlu-btn--ghost" href="tel:${CV('phone_href')}">Bel ${CV('phone')}</a>
  </div>
</div></div></section>`;

  const servicesGrid = (title) => `
<section class="rlu-sec"><div class="rlu-wrap">
  <h2>${title}</h2>
  <div class="rlu-grid">${SERVICES.map((s, i) => `
    <a class="rlu-card" href="/${s.slug}">
      <span class="rlu-card__ic">${i + 1}</span>
      <h3>${s.name}</h3><p>${s.short}</p>
      <span class="rlu-card__more">Meer over deze dienst &rarr;</span>
    </a>`).join('')}</div>
</div></section>`;

  const regionBlock = () => `
<section class="rlu-sec rlu-sec--soft"><div class="rlu-wrap">
  <h2>Werkgebied</h2>
  <p class="rlu-lead">${CV('service_area_intro')}</p>
  <div class="rlu-chips">${LOCS.map((l) => `<a class="rlu-chip" href="/${l.slug}">${l.name}</a>`).join('')}</div>
</div></section>`;

  const steps = () => `
<section class="rlu-sec"><div class="rlu-wrap">
  <h2>Zo werken wij</h2>
  <div class="rlu-steps">
    <div class="rlu-step"><h3>Contact</h3><p>Bel ${CV('phone')} of vul het offerteformulier in.</p></div>
    <div class="rlu-step"><h3>Plaatsbezoek</h3><p>We komen kijken en meten alles correct op.</p></div>
    <div class="rlu-step"><h3>Offerte</h3><p>${CV('usp_1')} &mdash; helder en zonder verrassingen.</p></div>
    <div class="rlu-step"><h3>Uitvoering</h3><p>Vakkundig geplaatst en netjes opgeruimd.</p></div>
  </div>
</div></section>`;

  const reviewsTeaser = () => `
<section class="rlu-sec rlu-sec--soft"><div class="rlu-wrap">
  <h2>Wat klanten zeggen</h2>
  <div class="rlu-grid" style="grid-template-columns:repeat(3,1fr)">
    <div class="rlu-quote"><div class="rlu-quote__stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div><p>Snelle en propere afwerking, exact zoals afgesproken.</p><b>&mdash; Klant uit ${CV('location_1')}</b></div>
    <div class="rlu-quote"><div class="rlu-quote__stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div><p>Duidelijke offerte en correcte prijs. Aanrader.</p><b>&mdash; Klant uit ${CV('location_2')}</b></div>
    <div class="rlu-quote"><div class="rlu-quote__stars">&#9733;&#9733;&#9733;&#9733;&#9733;</div><p>Vriendelijk team, alles netjes achtergelaten.</p><b>&mdash; Klant uit ${CV('location_3')}</b></div>
  </div>
  <div style="margin-top:1.6rem;display:flex;gap:.7rem;flex-wrap:wrap">
    <a class="rlu-btn rlu-btn--dark" href="${CV('review_link')}" rel="noopener">Laat een review achter</a>
    <a class="rlu-btn rlu-btn--dark" href="/reviews">Alle reviews</a>
  </div>
</div></section>`;

  const page = (inner) => `<div class="rlu">${CSS}${SCHEMA}${HEAD}${inner}${CTA}${FOOT}</div>`;

  const FAQS = [
    ['Hoe snel krijg ik een offerte?', `${CV('usp_1')} Na uw aanvraag nemen we binnen één werkdag contact op.`],
    ['Is een plaatsbezoek gratis?', 'Ja. We komen vrijblijvend langs, meten op en bespreken de mogelijkheden.'],
    ['Werken jullie met vaste prijzen?', 'U krijgt een duidelijke offerte vooraf. Geen verrassingen achteraf.'],
    ['Zijn jullie verzekerd?', `${CV('usp_2')} Alle werken zijn correct verzekerd.`],
    ['Welke garantie krijg ik?', `${CV('usp_3')}`],
    ['In welke gemeenten werken jullie?', `${CV('service_area_intro')}`],
    ['Kan ik premies krijgen?', 'Voor heel wat werken bestaan er Vlaamse premies. We wijzen u graag de weg.'],
    ['Hoe kan ik betalen?', 'Via overschrijving, met een duidelijke factuur en correcte btw.'],
  ];

  const LEGAL_INTRO = `<p>Deze pagina hoort bij de website van ${CV('business_name')}, ${CV('address_street')}, ${CV('address_postcode')} ${CV('address_city')}, BTW ${CV('btw_number')}. Vragen? Mail ${CV('email')} of bel ${CV('phone')}.</p>`;

  const pages = [
    { key: 'home', name: 'Home', slug: '', title: `${CV('trade')} in ${CV('address_city')} — ${CV('business_name')}`,
      body: () => hero(`${CV('trade')} in ${CV('address_city')} en omgeving`, CV('tagline')) + TRUST +
        `<section class="rlu-sec"><div class="rlu-wrap"><h2>Uw vakman voor ${CV('trade')}</h2><p class="rlu-lead">${CV('home_intro')}</p></div></section>` +
        servicesGrid('Onze diensten') + steps() + regionBlock() + reviewsTeaser() },
    { key: 'diensten', name: 'Diensten', slug: 'diensten', title: `Diensten — ${CV('business_name')}`,
      body: () => hero('Onze diensten', CV('tagline'), true) + servicesGrid(`Alles voor ${CV('trade')}`) + TRUST + regionBlock() },
    ...SERVICES.map((s, i) => ({ key: `service_${i + 1}`, name: `Dienst ${i + 1}`, slug: s.slug, title: `${s.name} — ${CV('business_name')}`,
      body: () => hero(s.name, `${CV('trade')} door ${CV('business_name')}`, true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-body"><p>${s.long}</p></div></div></section>` +
        TRUST + servicesGrid('Andere diensten') + regionBlock() })),
    { key: 'regio', name: "Regio's", slug: 'regio', title: `Werkgebied — ${CV('business_name')}`,
      body: () => hero('Werkgebied', CV('service_area_intro'), true) + regionBlock() + servicesGrid('Onze diensten') },
    ...LOCS.map((l, i) => ({ key: `location_${i + 1}`, name: `Regio ${i + 1}`, slug: l.slug, title: `${CV('trade')} in ${l.name} — ${CV('business_name')}`,
      body: () => hero(`Uw ${CV('trade')} in ${l.name}`, `${CV('business_name')} — ${CV('tagline')}`, true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-body"><p>${CV('service_area_intro')}</p><p>Actief in ${l.name} en de omliggende gemeenten. Van kleine herstelling tot volledige uitvoering: ${CV('business_name')} staat klaar met ${CV('years_experience')} jaar ervaring. Bel ${CV('phone')} of vraag online uw gratis offerte aan.</p></div></div></section>` +
        TRUST + servicesGrid(`Onze diensten in ${l.name}`) + reviewsTeaser() })),
    { key: 'offerte', name: 'Gratis offerte', slug: 'gratis-offerte', title: `Gratis offerte — ${CV('business_name')}`,
      body: () => hero('Vraag uw gratis offerte aan', CV('usp_1'), true) + TRUST +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-split">
           <div><h2>Waarom ${CV('business_name')}?</h2><ul style="line-height:2;padding-left:1.1rem"><li>${CV('usp_1')}</li><li>${CV('usp_2')}</li><li>${CV('usp_3')}</li><li>${CV('years_experience')} jaar ervaring</li></ul>
             <p>Liever telefonisch? Bel <a href="tel:${CV('phone_href')}"><b>${CV('phone')}</b></a>.</p></div>
           <div data-rlu-form="offerte"><h2>Uw aanvraag</h2>${formEmbed('form_offerte_url')}</div>
         </div></div></section>` },
    { key: 'reviews', name: 'Reviews', slug: 'reviews', title: `Reviews — ${CV('business_name')}`,
      body: () => hero(`Wat klanten zeggen over ${CV('business_name')}`, CV('tagline'), true) + reviewsTeaser() + TRUST },
    { key: 'over-ons', name: 'Over ons', slug: 'over-ons', title: `Over ons — ${CV('business_name')}`,
      body: () => hero(`Over ${CV('business_name')}`, CV('tagline'), true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-body"><p>${CV('about_text')}</p></div></div></section>` + TRUST + steps() },
    { key: 'realisaties', name: 'Realisaties', slug: 'realisaties', title: `Realisaties — ${CV('business_name')}`,
      body: () => hero('Onze realisaties', `Een greep uit ons werk in ${CV('address_city')} en omgeving.`, true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-grid" style="grid-template-columns:repeat(3,1fr)">${[1,2,3,4,5,6].map((n) => `<div class="rlu-card" style="padding:0;overflow:hidden"><div style="aspect-ratio:4/3;background:linear-gradient(135deg,var(--rlu-soft),color-mix(in srgb,var(--rlu-primary) 18%,#fff));display:grid;place-items:center;color:var(--rlu-muted);font-weight:700">Project ${n}</div><div style="padding:1rem"><h3>Realisatie ${n}</h3><p>${CV('trade')} in ${CV('address_city')}.</p></div></div>`).join('')}</div>
         <p class="rlu-lead" style="margin-top:1.4rem">Eigen foto's toevoegen? Dat kan via <a href="/instellingen" style="color:var(--rlu-primary);font-weight:700">uw instellingen</a>.</p></div></section>` + reviewsTeaser() },
    { key: 'werkwijze', name: 'Werkwijze', slug: 'werkwijze', title: `Onze werkwijze — ${CV('business_name')}`,
      body: () => hero('Zo werken wij', 'Van eerste contact tot opgeruimde werf.', true) + steps() + TRUST + servicesGrid('Onze diensten') },
    { key: 'faq', name: 'FAQ', slug: 'faq', title: `Veelgestelde vragen — ${CV('business_name')}`,
      body: () => hero('Veelgestelde vragen', `Alles over samenwerken met ${CV('business_name')}.`, true) +
        `<section class="rlu-sec"><div class="rlu-wrap" style="max-width:840px">${FAQS.map(([q, a]) => `<div class="rlu-faq"><h3>${q}</h3><p>${a}</p></div>`).join('')}</div></section>` },
    { key: 'contact', name: 'Contact', slug: 'contact', title: `Contact — ${CV('business_name')}`,
      body: () => hero(`Contacteer ${CV('business_name')}`, CV('tagline'), true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-split">
          <div><h2>Gegevens</h2><div class="rlu-nap">
            <div><b>Adres</b><br>${CV('address_street')}<br>${CV('address_postcode')} ${CV('address_city')}</div>
            <div><b>Telefoon</b><br><a href="tel:${CV('phone_href')}">${CV('phone')}</a></div>
            <div><b>E-mail</b><br><a href="mailto:${CV('email')}">${CV('email')}</a></div>
            <div><b>Openingsuren</b><br>${CV('opening_hours_weekdays')}<br>${CV('opening_hours_saturday')}<br>${CV('opening_hours_sunday')}</div>
            <div><b>BTW</b><br>${CV('btw_number')}</div>
            <div><a class="rlu-btn rlu-btn--dark" href="${CV('gmb_link')}" rel="noopener">Bekijk ons Google-profiel</a></div>
          </div></div>
          <div data-rlu-form="contact"><h2>Stuur een bericht</h2>${formEmbed('form_contact_url')}</div>
        </div></div></section>` },
    { key: 'instellingen', name: 'Gegevens bijwerken', slug: 'instellingen', title: `Gegevens bijwerken — ${CV('business_name')}`,
      body: () => hero('Uw gegevens bijwerken', 'Wijzig zelf uw telefoon, uren, diensten of foto\'s.', true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-split">
          <div><h2>Hoe werkt het?</h2><p class="rlu-lead">Vul het formulier in met wat er moet veranderen. De wijziging staat binnen enkele minuten live op uw website — u hoeft niets te installeren.</p>
            <p class="rlu-lead">Grote wijzigingen (logo, kleuren, nieuwe pagina's)? Mail ons via ${CV('email')}.</p></div>
          <div data-rlu-form="selfserve"><h2>Wijzigingsformulier</h2>${formEmbed('form_selfserve_url')}</div>
        </div></div></section>` },
    { key: 'bedankt', name: 'Bedankt (offerte)', slug: 'bedankt', title: `Bedankt — ${CV('business_name')}`,
      body: () => hero('Bedankt voor uw aanvraag!', `We nemen binnen één werkdag contact op. Dringend? Bel ${CV('phone')}.`, true) + TRUST + servicesGrid('Ondertussen: onze diensten') },
    { key: 'bedankt-contact', name: 'Bedankt (contact)', slug: 'bedankt-contact', title: `Bedankt — ${CV('business_name')}`,
      body: () => hero('Bedankt voor uw bericht!', `We antwoorden binnen één werkdag. Dringend? Bel ${CV('phone')}.`, true) + TRUST + regionBlock() },
    { key: 'privacy', name: 'Privacybeleid', slug: 'privacy', title: `Privacybeleid — ${CV('business_name')}`,
      body: () => hero('Privacybeleid', 'Hoe wij met uw gegevens omgaan.', true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-legal">${LEGAL_INTRO}
          <h2>Welke gegevens verzamelen wij?</h2><p>Enkel de gegevens die u zelf invult via onze formulieren: naam, e-mailadres, telefoonnummer, gemeente en uw omschrijving van de werken.</p>
          <h2>Waarvoor gebruiken wij ze?</h2><p>Uitsluitend om uw aanvraag te behandelen, een offerte op te maken en met u te communiceren over de werken.</p>
          <h2>Hoe lang bewaren wij ze?</h2><p>Niet langer dan nodig voor de opdracht en de wettelijke bewaartermijnen (o.a. boekhouding).</p>
          <h2>Uw rechten</h2><p>U kan uw gegevens opvragen, laten verbeteren of laten verwijderen. Mail daarvoor ${CV('email')}.</p>
          <h2>Cookies</h2><p>Zie ons <a href="/cookies" style="color:var(--rlu-primary)">cookiebeleid</a>.</p></div></div></section>` },
    { key: 'voorwaarden', name: 'Algemene voorwaarden', slug: 'voorwaarden', title: `Algemene voorwaarden — ${CV('business_name')}`,
      body: () => hero('Algemene voorwaarden', 'De afspraken bij onze werken.', true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-legal">${LEGAL_INTRO}
          <h2>Offertes</h2><p>Offertes zijn 30 dagen geldig en gebaseerd op de op dat moment gekende situatie. Meerwerk wordt vooraf besproken.</p>
          <h2>Uitvoering</h2><p>De uitvoeringstermijn wordt in onderling overleg vastgelegd. Weersomstandigheden kunnen de planning beïnvloeden.</p>
          <h2>Betaling</h2><p>Facturen zijn betaalbaar binnen 14 dagen na factuurdatum, tenzij anders overeengekomen.</p>
          <h2>Garantie</h2><p>${CV('usp_3')}</p>
          <h2>Klachten</h2><p>Klachten meldt u binnen 8 dagen na uitvoering via ${CV('email')}. We zoeken steeds eerst samen naar een oplossing.</p></div></div></section>` },
    { key: 'cookies', name: 'Cookiebeleid', slug: 'cookies', title: `Cookiebeleid — ${CV('business_name')}`,
      body: () => hero('Cookiebeleid', 'Welke cookies deze website gebruikt.', true) +
        `<section class="rlu-sec"><div class="rlu-wrap"><div class="rlu-legal">${LEGAL_INTRO}
          <h2>Noodzakelijke cookies</h2><p>Nodig om formulieren en basisfuncties te laten werken. Deze kan u niet uitschakelen.</p>
          <h2>Statistieken</h2><p>Anonieme bezoekstatistieken helpen ons de website te verbeteren.</p>
          <h2>Beheer</h2><p>U kan cookies steeds wissen of blokkeren via de instellingen van uw browser.</p></div></div></section>` },
    { key: '404', name: 'Pagina niet gevonden', slug: '404', title: `Pagina niet gevonden — ${CV('business_name')}`,
      body: () => hero('Pagina niet gevonden', 'Deze pagina bestaat niet (meer). Gebruik het menu of ga terug naar de startpagina.', true) +
        `<section class="rlu-sec"><div class="rlu-wrap" style="display:flex;gap:.7rem;flex-wrap:wrap"><a class="rlu-btn rlu-btn--primary" href="/">Naar de startpagina</a><a class="rlu-btn rlu-btn--dark" href="tel:${CV('phone_href')}">Bel ${CV('phone')}</a></div></section>` + servicesGrid('Onze diensten') },
  ];

  window.RLU_TPL = { pages, html: (p) => page(p.body()), CV };
  return { pageCount: pages.length, slugs: pages.map((p) => p.slug) };
})();
