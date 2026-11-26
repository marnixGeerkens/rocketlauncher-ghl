/**
 * rebuild pipeline — offline unit tests (no network).
 * Covers the pure stages: extraction parsing, GHL feature mapping + snippet wiring,
 * blueprint scaffold, verify analysis, builder diff, builder/discover guards.
 */
process.env.GHL_LOCATION_ID = process.env.GHL_LOCATION_ID || 'loc_test';

import { parseExtraction } from '../src/rebuild/extract.js';
import { featuresForCategory, resolveCategory, renderSnippets, featuresMarkdown } from '../src/rebuild/features.js';
import { scaffoldBlueprint } from '../src/rebuild/blueprint.js';
import { analyzeHtml } from '../src/rebuild/verify.js';
import { computeChanges, validateBuilder } from '../src/rebuild/builder.js';
import { manualTargets } from '../src/rebuild/discover.js';
import { slugify } from '../src/rebuild/store.js';

const SOURCE_HTML = `<!doctype html><html lang="nl"><head>
<title>Bloemen Janssens — Bloemist Tongeren</title>
<meta name="description" content="Familiale bloemist in Tongeren sinds 1975.">
<meta property="og:site_name" content="Bloemen Janssens">
<meta name="generator" content="Wix.com Website Builder">
<style>.a{color:#2f5d45}.b{background:#d08b5b}.c{color:#2f5d45}body{font-family:'Fraunces',serif}</style>
</head><body>
<h1>Welkom</h1>
<a href="https://facebook.com/janssens">fb</a>
<a href="/contact">contact</a>
<p>Bel ons: +32 12 34 56 78 of mail info@janssens.be</p>
<img src="/foto1.jpg" alt="x">
<footer>Made with Wix</footer>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"Bloemen Janssens"}</script>
</body></html>`;

describe('extract: parseExtraction', () => {
  const ex = parseExtraction(SOURCE_HTML, 'https://janssens.be');
  it('pulls identity, language, NAP, social', () => {
    expect(ex.businessName).toBe('Bloemen Janssens'); // og:site_name wins
    expect(ex.language).toBe('nl');
    expect(ex.nap.phones.some((p) => p.replace(/\D/g, '') === '3212345678')).toBe(true);
    expect(ex.nap.emails).toContain('info@janssens.be');
    expect(ex.social.some((s) => s.includes('facebook.com/janssens'))).toBe(true);
  });
  it('detects site builder + footer credits to discard', () => {
    expect(ex.siteBuilder).toMatch(/Wix/);
    expect(ex.footerCredits.some((c) => /Made with Wix/.test(c))).toBe(true);
  });
  it('extracts brand palette (skips black/white/grey) and existing schema', () => {
    expect(ex.palette).toContain('#2f5d45');
    expect(ex.existingSchema).toContain('LocalBusiness');
    expect(ex.notes.some((n) => /generic LocalBusiness/i.test(n))).toBe(true);
  });
});

describe('features: category mapping + snippets', () => {
  it('resolves free-text categories to canonical keys', () => {
    expect(resolveCategory('dentist')).toBe('dental');
    expect(resolveCategory('Italian restaurant')).toBe('restaurant');
    expect(resolveCategory('something weird')).toBe('default');
  });
  it('gives baseline + category extras', () => {
    const plan = featuresForCategory('dentist');
    expect(plan.baseline).toContain('Booking calendar');
    expect(plan.extra.join(' ')).toMatch(/Voice AI/);
    expect(plan.offSite.join(' ')).toMatch(/Missed-call-text-back/);
  });
  it('renders snippets wired to real IDs (chat always present)', () => {
    const snips = renderSnippets({ locationId: 'loc1', calendarId: 'cal1', formId: 'form1', formName: 'Lead' });
    const byFeature = Object.fromEntries(snips.map((s) => [s.feature, s.code]));
    expect(byFeature['Booking calendar']).toContain('widget/booking/cal1');
    expect(byFeature['CRM lead form']).toContain('widget/form/form1');
    expect(byFeature['Chat / Conversation-AI']).toContain('location-id="loc1"');
  });
  it('markdown includes the §5 Superpower Layer header', () => {
    expect(featuresMarkdown(featuresForCategory('trades'))).toMatch(/GHL Superpower Layer/);
  });
});

describe('blueprint: scaffold', () => {
  it('embeds extracted facts and the GHL layer', () => {
    const ex = parseExtraction(SOURCE_HTML, 'https://janssens.be');
    const bp = scaffoldBlueprint(ex, { category: 'florist' });
    expect(bp).toContain('Bloemen Janssens');
    expect(bp).toContain('https://janssens.be');
    expect(bp).toMatch(/GHL Superpower Layer/);
    expect(bp).toContain('#2f5d45'); // palette carried into the design-system section
  });
});

describe('verify: analyzeHtml', () => {
  const GOOD = `<!doctype html><html lang="nl"><head>
<title>Bloemist Tongeren — Bloemen Janssens</title>
<meta name="description" content="Familiale bloemist in Tongeren sinds 1975 — boeketten, bruidswerk en rouwwerk, vers en met de hand gebonden door ons team.">
<link rel="canonical" href="https://x.be/">
<meta name="viewport" content="width=device-width,initial-scale=1">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Florist","name":"X"}</script>
</head><body><h1>Eén</h1><img src="a.jpg" alt="a">
<chat-widget location-id="loc"></chat-widget>
<script src="https://widgets.leadconnectorhq.com/loader.js"></script>
</body></html>`;
  it('scores a strong page high and detects the GHL layer', () => {
    const r = analyzeHtml(GOOD, 'https://x.be');
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.superpowerLayer).toContain('chat / Conversation-AI');
    expect(r.checks.find((c) => c.name === 'Specific schema subtype')?.pass).toBe(true);
  });
  it('scores a bare page low', () => {
    const r = analyzeHtml('<html><body><h1>a</h1><h1>b</h1></body></html>', 'https://y.be');
    expect(r.score).toBeLessThan(40);
    expect(r.superpowerLayer).toHaveLength(0);
  });
});

describe('builder + discover guards', () => {
  it('computeChanges returns only changed/new files', () => {
    const changes = computeChanges(
      [{ path: 'a', content: '1' }, { path: 'b', content: '2' }],
      [{ path: 'a', content: '1' }],
    );
    expect(changes).toHaveLength(1);
    expect(changes[0].path).toBe('b');
  });
  it('validateBuilder allows vibe, rejects stubs + unknowns', () => {
    expect(validateBuilder('vibe')).toBe('vibe');
    expect(validateBuilder(undefined)).toBe('vibe');
    expect(() => validateBuilder('nextjs')).toThrow();
    expect(() => validateBuilder('zzz')).toThrow();
  });
  it('manualTargets accepts a single URL', () => {
    expect(manualTargets({ url: 'https://x.be' })).toEqual([{ website: 'https://x.be' }]);
  });
  it('slugify derives a clean slug from a URL', () => {
    expect(slugify('https://www.Bloemen-Janssens.be/contact')).toBe('bloemen-janssens-be-contact');
  });
});
