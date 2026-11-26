/**
 * Lead Miner input building + guardrails.
 *
 * The search payload is the one thing that both costs money and is easy to get subtly wrong, so
 * these assert the flag → wizard mapping and every guardrail the app's own zod contract enforces.
 * No network: the client is only exercised through its pure session-freshness helper.
 */
import { sessionIsFresh } from '../src/leadminer/client';
import { buildRecurrence, buildSearchInput, validateSearchInput } from '../src/leadminer/search';
import { render } from '../src/leadminer/activate';

describe('buildSearchInput', () => {
  it('maps a simple search to the wizard payload', () => {
    const input = buildSearchInput(['dentist'], { where: 'Antwerp, Belgium', max: '5', tags: 'cli-test' });
    expect(input.name).toBe('dentist');
    expect(input.maps.searchStringsArray).toEqual(['dentist']);
    expect(input.maps.locationMode).toBe('simple');
    expect(input.maps.locationQuery).toBe('Antwerp, Belgium');
    expect(input.maps.maxCrawledPlacesPerSearch).toBe(5);
    expect(input.destination.tags).toEqual(['cli-test']);
    expect(input.destination.dedupeMode).toBe('update');
    expect(input.destination.pushMode).toBe('review');
    expect(validateSearchInput(input)).toEqual([]);
  });

  it('infers structured and custom location modes', () => {
    expect(buildSearchInput(['plumber'], { country: 'BE', city: 'Hasselt', max: '5' }).maps.locationMode)
      .toBe('structured');
    const geo = JSON.stringify({ type: 'Point', coordinates: [4.4, 51.2] });
    expect(buildSearchInput(['plumber'], { geojson: geo, max: '5' }).maps.locationMode).toBe('custom');
  });

  it('expands social aliases and star shorthands', () => {
    const input = buildSearchInput(['gym'], { where: 'Hasselt', max: '5', social: 'fb,ig,x', minStars: '4.5' });
    expect(input.maps.scrapeSocialMediaProfiles).toEqual({
      facebooks: true, instagrams: true, youtubes: false, tiktoks: false, twitters: true,
    });
    expect(input.maps.placeMinimumStars).toBe('fourAndHalf');
  });

  it('drops unknown enum values instead of forwarding them', () => {
    const input = buildSearchInput(['gym'], {
      where: 'Hasselt', max: '5', departments: 'sales,not_a_department', pushTags: 'cms,bogus', dedupe: 'nonsense',
    });
    expect(input.maps.leadsEnrichmentDepartments).toEqual(['sales']);
    expect(input.builtWith.pushTags).toEqual(['cms']);
    expect(input.destination.dedupeMode).toBe('update');
  });
});

describe('validateSearchInput', () => {
  const problems = (flags: Parameters<typeof buildSearchInput>[1], terms = ['dentist']) =>
    validateSearchInput(buildSearchInput(terms, flags)).join(' | ');

  it('requires a search term or a start URL', () => {
    expect(problems({ where: 'Hasselt', max: '5' }, [])).toMatch(/search term or a Maps URL/);
  });

  it('requires a location', () => {
    expect(problems({ max: '5' })).toMatch(/Add a location/);
  });

  it('rejects postal code combined with city', () => {
    expect(problems({ country: 'BE', city: 'Hasselt', postal: '3500', max: '5' })).toMatch(/--postal with --country only/);
  });

  it('requires --details for the detail-dependent flags', () => {
    expect(problems({ where: 'Hasselt', max: '5', orderOnline: true })).toMatch(/need --details/);
  });

  it('requires GDPR consent before collecting personal data', () => {
    expect(problems({ where: 'Hasselt', max: '5', enrich: '2' })).toMatch(/--gdpr-consent/);
  });

  it('requires enrichment before departments or email verification', () => {
    expect(problems({ where: 'Hasselt', max: '5', departments: 'sales' })).toMatch(/need --enrich/);
  });

  it('requires a spend cap for an unbounded search', () => {
    expect(problems({ where: 'Hasselt' })).toMatch(/--max <n> or --cap <usd>/);
    expect(problems({ where: 'Hasselt', cap: '0.10' })).toBe('');
  });

  it('requires both pipeline and stage before creating opportunities', () => {
    expect(problems({ where: 'Hasselt', max: '5', createOpportunity: true })).toMatch(/--pipeline and --stage/);
    expect(problems({ where: 'Hasselt', max: '5', createOpportunity: true, pipeline: 'p1', stage: 's1' })).toBe('');
  });

  it('requires a pipeline before a stage', () => {
    expect(problems({ where: 'Hasselt', max: '5', stage: 's1' })).toMatch(/--stage needs --pipeline/);
  });
});

describe('buildRecurrence', () => {
  it('compiles each cadence', () => {
    expect(buildRecurrence({ daily: '09:30' })).toEqual({ kind: 'daily', times: ['09:30'] });
    expect(buildRecurrence({ weekly: 'mon,fri', at: '08:00' })).toEqual({ kind: 'weekly', weekdays: [1, 5], times: ['08:00'] });
    expect(buildRecurrence({ monthly: '1,15', at: '08:00' })).toEqual({ kind: 'monthly', monthDays: [1, 15], times: ['08:00'] });
    expect(buildRecurrence({ every: '6h' })).toEqual({ kind: 'interval', every: 6, unit: 'hours', atMinute: 0 });
    expect(buildRecurrence({ cron: '0 9 * * 1-5' })).toEqual({ kind: 'cron', expressions: ['0 9 * * 1-5'] });
  });

  it('rejects malformed times, weekdays and intervals', () => {
    expect(() => buildRecurrence({ daily: '9am' })).toThrow(/24-hour HH:MM/);
    expect(() => buildRecurrence({ weekly: 'funday', at: '08:00' })).toThrow(/Unknown weekday/);
    expect(() => buildRecurrence({ every: 'often' })).toThrow(/30m or 6h/);
    expect(() => buildRecurrence({})).toThrow(/Pick a cadence/);
  });
});

describe('session cache freshness', () => {
  const now = Date.parse('2026-08-27T12:00:00.000Z');

  it('keeps a session that is still comfortably valid', () => {
    expect(sessionIsFresh('2026-08-27T20:00:00.000Z', now)).toBe(true);
  });

  it('discards an expired session and one inside the refresh skew', () => {
    expect(sessionIsFresh('2026-08-27T11:59:00.000Z', now)).toBe(false);
    expect(sessionIsFresh('2026-08-27T12:00:30.000Z', now)).toBe(false);
    expect(sessionIsFresh('not-a-date', now)).toBe(false);
  });
});

describe('render', () => {
  it('substitutes the lead placeholders', () => {
    const target = { leadId: 'l1', contactId: 'c1', title: 'Exampledent', email: 'hi@exampledent.be' };
    expect(render('Hi {{business}} <{{email}}> #{{contactId}}', target)).toBe('Hi Exampledent <hi@exampledent.be> #c1');
  });
});
