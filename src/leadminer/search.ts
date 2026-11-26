/**
 * Flags → Lead Miner `SearchWizardInput`.
 *
 * Mirrors the app's own zod contract (`lib/contracts.ts` in the Lead Miner source) so a malformed
 * search fails locally instead of costing an HTTP round trip — and, more importantly, so the
 * `--dry-run` preview shows exactly what would be dispatched and what it would cost.
 *
 * Every guardrail below is one the server enforces too; keeping them here is about a fast, readable
 * error, never about being the only check.
 */

export type DedupeMode = 'skip' | 'update' | 'create_anyway';
export type PushMode = 'review' | 'auto';
export type WebsiteFilter = 'allPlaces' | 'withWebsite' | 'withoutWebsite';
export type SearchMatching = 'all' | 'only_includes' | 'only_exact';

export const MIN_STARS = ['', 'two', 'twoAndHalf', 'three', 'threeAndHalf', 'four', 'fourAndHalf'] as const;
export const SOCIAL_PLATFORMS = ['facebooks', 'instagrams', 'youtubes', 'tiktoks', 'twitters'] as const;
export const ENRICH_DEPARTMENTS = [
  'sales', 'marketing', 'c_suite', 'engineering', 'hr',
  'finance', 'operations', 'legal', 'it', 'support',
] as const;
export const BUILTWITH_PUSH_TAGS = [
  'cms', 'analytics', 'ecommerce', 'framework', 'host', 'cdns', 'ns',
  'payment', 'widgets', 'mx', 'ssl', 'javascript',
] as const;
export const OPPORTUNITY_RULES = [
  'wix', 'squarespace', 'godaddy', 'wordpress_no_analytics', 'no_analytics', 'no_tracking_pixel',
] as const;

/** Short aliases so `--social fb,ig` works as well as the actor's own key names. */
const SOCIAL_ALIASES: Record<string, (typeof SOCIAL_PLATFORMS)[number]> = {
  fb: 'facebooks', facebook: 'facebooks', facebooks: 'facebooks',
  ig: 'instagrams', instagram: 'instagrams', instagrams: 'instagrams',
  yt: 'youtubes', youtube: 'youtubes', youtubes: 'youtubes',
  tt: 'tiktoks', tiktok: 'tiktoks', tiktoks: 'tiktoks',
  x: 'twitters', twitter: 'twitters', twitters: 'twitters',
};

/** `--min-stars 4` / `4.5` / `fourAndHalf` all resolve to the actor's enum. */
const STAR_ALIASES: Record<string, (typeof MIN_STARS)[number]> = {
  '2': 'two', '2.5': 'twoAndHalf', '3': 'three', '3.5': 'threeAndHalf',
  '4': 'four', '4.5': 'fourAndHalf',
};

export interface SearchFlags {
  name?: string;
  urls?: string;
  categories?: string;
  max?: string | number;
  cap?: string | number;
  where?: string;
  country?: string;
  city?: string;
  state?: string;
  county?: string;
  postal?: string;
  geojson?: string;
  language?: string;
  matching?: string;
  minStars?: string;
  website?: string;
  skipClosed?: boolean;
  details?: boolean;
  reservations?: boolean;
  orderOnline?: boolean;
  webResults?: boolean;
  directories?: boolean;
  questions?: string | number;
  social?: string;
  enrich?: string | number;
  departments?: string;
  verifyEmails?: boolean;
  gdprConsent?: boolean;
  builtwith?: boolean;
  pushTags?: string;
  opportunityRules?: string;
  tags?: string;
  source?: string;
  assign?: string;
  pipeline?: string;
  stage?: string;
  createOpportunity?: boolean;
  dedupe?: string;
  push?: string;
}

export interface SearchWizardInput {
  name: string;
  maps: Record<string, unknown>;
  builtWith: { enabled: boolean; pushTags: string[]; opportunityRules: string[] };
  destination: {
    tags: string[];
    assignedTo?: string;
    pipelineId?: string;
    pipelineStageId?: string;
    source: string;
    dedupeMode: DedupeMode;
    pushMode: PushMode;
    createOpportunity: boolean;
  };
  runSpendCapUsd?: number;
  monthlyCapOverrideEstimateCents?: number;
}

function csv(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function num(value: string | number | undefined): number | undefined {
  if (value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function oneOf<T extends readonly string[]>(list: T, value: string | undefined, fallback: T[number]): T[number] {
  const v = (value ?? '').trim();
  return (list as readonly string[]).includes(v) ? (v as T[number]) : fallback;
}

/** Build the wizard payload from search terms + CLI flags. */
export function buildSearchInput(terms: string[], flags: SearchFlags): SearchWizardInput {
  const searchStrings = terms.map((t) => t.trim()).filter(Boolean);
  const startUrls = csv(flags.urls).map((url) => ({ url }));
  const structured = {
    countryCode: flags.country?.trim() || undefined,
    city: flags.city?.trim() || undefined,
    state: flags.state?.trim() || undefined,
    county: flags.county?.trim() || undefined,
    postalCode: flags.postal?.trim() || undefined,
  };
  const hasStructured = Object.values(structured).some(Boolean);
  const customGeolocation = flags.geojson ? (JSON.parse(flags.geojson) as Record<string, unknown>) : undefined;
  const locationMode = customGeolocation ? 'custom' : hasStructured ? 'structured' : 'simple';

  const socialKeys = csv(flags.social)
    .map((s) => SOCIAL_ALIASES[s.toLowerCase()])
    .filter(Boolean);
  const scrapeSocialMediaProfiles = Object.fromEntries(
    SOCIAL_PLATFORMS.map((key) => [key, socialKeys.includes(key)]),
  ) as Record<(typeof SOCIAL_PLATFORMS)[number], boolean>;

  const rawStars = (flags.minStars ?? '').trim();
  const placeMinimumStars = STAR_ALIASES[rawStars] ?? oneOf(MIN_STARS, rawStars, '');

  const enrich = num(flags.enrich) ?? 0;
  const name = flags.name?.trim() || searchStrings.join(', ') || startUrls[0]?.url || 'Lead Miner search';

  return {
    name: name.slice(0, 120),
    maps: {
      searchStringsArray: searchStrings,
      startUrls,
      categoryFilterWords: csv(flags.categories),
      maxCrawledPlacesPerSearch: num(flags.max),
      locationMode,
      locationQuery: locationMode === 'simple' ? flags.where?.trim() || undefined : undefined,
      ...(locationMode === 'structured' ? structured : {}),
      customGeolocation,
      language: flags.language?.trim() || 'en',
      searchMatching: oneOf(['all', 'only_includes', 'only_exact'] as const, flags.matching, 'all'),
      placeMinimumStars,
      website: oneOf(['allPlaces', 'withWebsite', 'withoutWebsite'] as const, flags.website, 'allPlaces'),
      skipClosedPlaces: Boolean(flags.skipClosed),
      scrapePlaceDetailPage: Boolean(flags.details),
      scrapeTableReservationProvider: Boolean(flags.reservations),
      scrapeOrderOnline: Boolean(flags.orderOnline),
      includeWebResults: Boolean(flags.webResults),
      scrapeDirectories: Boolean(flags.directories),
      maxQuestions: num(flags.questions) ?? 0,
      scrapeSocialMediaProfiles,
      maximumLeadsEnrichmentRecords: enrich,
      leadsEnrichmentDepartments: csv(flags.departments).filter((d) =>
        (ENRICH_DEPARTMENTS as readonly string[]).includes(d),
      ),
      verifyLeadsEnrichmentEmails: Boolean(flags.verifyEmails),
      gdprConsent: Boolean(flags.gdprConsent),
    },
    builtWith: {
      enabled: Boolean(flags.builtwith),
      pushTags: csv(flags.pushTags).filter((t) => (BUILTWITH_PUSH_TAGS as readonly string[]).includes(t)),
      opportunityRules: csv(flags.opportunityRules).filter((r) =>
        (OPPORTUNITY_RULES as readonly string[]).includes(r),
      ),
    },
    destination: {
      tags: csv(flags.tags).length ? csv(flags.tags) : ['Google Maps lead'],
      assignedTo: flags.assign?.trim() || undefined,
      pipelineId: flags.pipeline?.trim() || undefined,
      pipelineStageId: flags.stage?.trim() || undefined,
      source: flags.source?.trim() || 'Lead Miner — Google Maps',
      dedupeMode: oneOf(['skip', 'update', 'create_anyway'] as const, flags.dedupe, 'update'),
      pushMode: oneOf(['review', 'auto'] as const, flags.push, 'review'),
      createOpportunity: Boolean(flags.createOpportunity),
    },
    runSpendCapUsd: num(flags.cap),
  };
}

/**
 * The server's own superRefine rules, checked locally. Returns human-readable problems;
 * an empty array means the payload will be accepted.
 */
export function validateSearchInput(input: SearchWizardInput): string[] {
  const problems: string[] = [];
  const maps = input.maps as Record<string, unknown>;
  const searchStrings = (maps.searchStringsArray as string[]) ?? [];
  const startUrls = (maps.startUrls as unknown[]) ?? [];

  if (input.name.trim().length < 2) problems.push('Name must be at least 2 characters (--name).');
  if (searchStrings.length === 0 && startUrls.length === 0) {
    problems.push('Add at least one search term or a Maps URL (--urls).');
  }

  const mode = maps.locationMode as string;
  const structuredValues = ['countryCode', 'city', 'state', 'county', 'postalCode'].filter((k) => maps[k]);
  if (mode === 'simple' && !maps.locationQuery) {
    problems.push('Add a location: --where "Antwerp, Belgium", or use --country/--city/--state/--postal, or --geojson.');
  }
  if (mode === 'structured' && structuredValues.length === 0) {
    problems.push('Structured location mode needs at least one of --country/--city/--state/--county/--postal.');
  }
  if (mode === 'structured' && maps.postalCode && maps.city) {
    problems.push('Combine --postal with --country only, not with --city.');
  }
  if (mode === 'custom' && !maps.customGeolocation) {
    problems.push('--geojson must be a valid Point/Polygon/MultiPolygon geometry.');
  }

  const detailDependent =
    maps.scrapeTableReservationProvider || maps.scrapeOrderOnline || maps.includeWebResults || maps.scrapeDirectories;
  if (detailDependent && !maps.scrapePlaceDetailPage) {
    problems.push('--reservations/--order-online/--web-results/--directories need --details.');
  }

  const enrich = Number(maps.maximumLeadsEnrichmentRecords ?? 0);
  if (enrich > 0 && !maps.gdprConsent) {
    problems.push('--enrich collects personal data: confirm a lawful basis with --gdpr-consent.');
  }
  if (((maps.leadsEnrichmentDepartments as string[])?.length || maps.verifyLeadsEnrichmentEmails) && enrich === 0) {
    problems.push('--departments/--verify-emails need --enrich <n> above 0.');
  }

  if (!maps.maxCrawledPlacesPerSearch && !input.runSpendCapUsd) {
    problems.push('An unbounded search needs a hard spend cap: pass --max <n> or --cap <usd>.');
  }
  if (input.destination.pipelineStageId && !input.destination.pipelineId) {
    problems.push('--stage needs --pipeline.');
  }
  if (input.destination.createOpportunity && (!input.destination.pipelineId || !input.destination.pipelineStageId)) {
    problems.push('--create-opportunity needs both --pipeline and --stage (real HighLevel ids).');
  }
  return problems;
}

// ── schedules ──────────────────────────────────────────────────────────────

export interface RecurrenceFlags {
  daily?: string;
  weekly?: string;
  monthly?: string;
  at?: string;
  every?: string;
  cron?: string;
  tz?: string;
}

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};

/** Flags → the app's discriminated recurrence union. Throws with a usage hint when ambiguous. */
export function buildRecurrence(flags: RecurrenceFlags): Record<string, unknown> {
  const times = () => {
    const list = csv(flags.at || flags.daily);
    if (list.length === 0) throw new Error('Add a time: --at 09:30 (24-hour, comma-separated for several).');
    for (const t of list) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new Error(`Invalid time "${t}" — use 24-hour HH:MM.`);
    }
    return list;
  };

  if (flags.cron) return { kind: 'cron', expressions: flags.cron.split('\n').map((e) => e.trim()).filter(Boolean) };
  if (flags.every) {
    const m = /^(\d+)\s*(m|min|minutes?|h|hours?)$/i.exec(flags.every.trim());
    if (!m) throw new Error('--every takes e.g. 30m or 6h (1–59).');
    const unit = /^m/i.test(m[2]) ? 'minutes' : 'hours';
    return { kind: 'interval', every: Number(m[1]), unit, atMinute: 0 };
  }
  if (flags.weekly) {
    const weekdays = csv(flags.weekly).map((d) => {
      const n = WEEKDAYS[d.toLowerCase()] ?? Number(d);
      if (!Number.isInteger(n) || n < 0 || n > 6) throw new Error(`Unknown weekday "${d}".`);
      return n;
    });
    return { kind: 'weekly', weekdays, times: times() };
  }
  if (flags.monthly) {
    const monthDays = csv(flags.monthly).map((d) => {
      const n = Number(d);
      if (!Number.isInteger(n) || n < 1 || n > 31) throw new Error(`Unknown day of month "${d}".`);
      return n;
    });
    return { kind: 'monthly', monthDays, times: times() };
  }
  if (flags.daily || flags.at) return { kind: 'daily', times: times() };
  throw new Error('Pick a cadence: --daily/--at, --weekly mon,wed --at 09:00, --monthly 1,15 --at 09:00, --every 6h, or --cron "0 9 * * 1-5".');
}

export function buildScheduleInput(
  terms: string[],
  flags: SearchFlags & RecurrenceFlags & { enabled?: boolean; exact?: boolean },
): { name: string; enabled: boolean; searchMode: 'broad' | 'specific'; timezone: string; recurrence: Record<string, unknown>; input: SearchWizardInput } {
  const input = buildSearchInput(terms, flags);
  return {
    name: input.name,
    enabled: flags.enabled !== false,
    searchMode: flags.exact ? 'specific' : 'broad',
    timezone: flags.tz?.trim() || process.env.TZ || 'Europe/Brussels',
    recurrence: buildRecurrence(flags),
    input,
  };
}
