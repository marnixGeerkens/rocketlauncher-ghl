/**
 * rebuild Stage 1 — deterministic source inventory.
 *
 * `parseExtraction(html, url)` is PURE (regex/DOM-light) and unit-tested offline.
 * `extractSite(url)` adds the network layer: fetch homepage + (best-effort) sitemap/key pages,
 * then merge. We never fabricate — thin fields just stay empty for the agent to deepen by hand.
 * Sites that block plain fetch fall back to the repo's Playwright tier (out of scope here; flagged).
 */

export interface Extraction {
  sourceUrl: string;
  fetchedAt?: string;
  businessName?: string;
  title?: string;
  description?: string;
  language?: string;
  siteBuilder?: string;
  footerCredits: string[];
  nap: {
    phones: string[];
    emails: string[];
    addressCandidates: string[];
  };
  social: string[];
  palette: string[];
  fonts: string[];
  images: string[];
  existingSchema: string[];
  internalPages: string[];
  notes: string[];
}

function emptyExtraction(url: string): Extraction {
  return {
    sourceUrl: url,
    footerCredits: [],
    nap: { phones: [], emails: [], addressCandidates: [] },
    social: [],
    palette: [],
    fonts: [],
    images: [],
    existingSchema: [],
    internalPages: [],
    notes: [],
  };
}

function uniq(arr: string[]): string[] {
  return Array.from(new Set(arr.filter(Boolean)));
}

function absolutize(href: string, base: string): string | undefined {
  try {
    return new URL(href, base).toString();
  } catch {
    return undefined;
  }
}

function metaContent(html: string, nameOrProp: string): string | undefined {
  const re = new RegExp(
    `<meta[^>]+(?:name|property)=["']${nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`,
    'i',
  );
  const tag = re.exec(html)?.[0];
  if (!tag) return undefined;
  return /content=["']([^"']*)["']/i.exec(tag)?.[1]?.trim();
}

const SITE_BUILDER_FINGERPRINTS: Array<[RegExp, string]> = [
  [/wix\.com|_wixCss|wixstatic|X-Wix/i, 'Wix'],
  [/squarespace|sqsp\.net|static1\.squarespace/i, 'Squarespace'],
  [/jimdo|jimstatic/i, 'Jimdo'],
  [/wp-content|wp-includes|wordpress/i, 'WordPress'],
  [/cdn\.shopify|shopify/i, 'Shopify'],
  [/webflow/i, 'Webflow'],
  [/weebly|editmysite/i, 'Weebly'],
  [/duda(mobile)?|dudaone/i, 'Duda'],
  [/godaddy|websitebuilder\.godaddy|secureserver/i, 'GoDaddy'],
  [/strikingly/i, 'Strikingly'],
];

function detectSiteBuilder(html: string): string | undefined {
  const generator = metaContent(html, 'generator');
  if (generator) {
    for (const [re, name] of SITE_BUILDER_FINGERPRINTS) if (re.test(generator)) return name;
    return generator; // an explicit generator we don't fingerprint — report it verbatim
  }
  for (const [re, name] of SITE_BUILDER_FINGERPRINTS) if (re.test(html)) return name;
  return undefined;
}

function extractFooterCredits(html: string): string[] {
  const out: string[] = [];
  const patterns = [
    /Made with [A-Z][\w.\- ]{1,30}/g,
    /Powered by [A-Z][\w.\- ]{1,30}/g,
    /Webdesign[\w.\-:& ]{0,40}/gi,
    /Website by [\w.\- ]{1,30}/gi,
    /Design(ed)? by [\w.\- ]{1,30}/gi,
    /Built with [\w.\- ]{1,30}/gi,
    /Created by [\w.\- ]{1,30}/gi,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m) out.push(...m.map((s) => s.trim()));
  }
  return uniq(out).slice(0, 6);
}

function extractPalette(html: string): string[] {
  const counts = new Map<string, number>();
  const hexRe = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
  let m: RegExpExecArray | null;
  while ((m = hexRe.exec(html))) {
    let hex = m[1].toLowerCase();
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  // Skip the ubiquitous black/white/near-grey so the real brand colors surface.
  const greyish = new Set(['000000', 'ffffff', 'fff', '000', 'f5f5f5', 'fafafa', 'eeeeee', 'cccccc', '333333', '222222', '111111']);
  return [...counts.entries()]
    .filter(([hex]) => !greyish.has(hex))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([hex]) => `#${hex}`);
}

function extractFonts(html: string): string[] {
  const out: string[] = [];
  const ff = /font-family:\s*([^;}"']+)/gi;
  let m: RegExpExecArray | null;
  while ((m = ff.exec(html))) {
    const first = m[1].split(',')[0].trim().replace(/^["']|["']$/g, '');
    const junk = /^(inherit|initial|unset|none|sans-serif|serif|monospace|system-ui|ui-sans-serif|ui-serif|-apple-system|blinkmacsystemfont)$/i;
    const iconFont = /font ?awesome|material icons|icomoon|glyphicon|fontello/i;
    if (first && !junk.test(first) && !first.includes('var(') && !first.includes('\\') && !iconFont.test(first)) out.push(first);
  }
  // Google Fonts <link> hints
  const gf = /fonts\.googleapis\.com\/css2?\?family=([^"'&]+)/gi;
  while ((m = gf.exec(html))) out.push(decodeURIComponent(m[1].split(':')[0]).replace(/\+/g, ' '));
  return uniq(out).slice(0, 6);
}

function extractPhones(text: string): string[] {
  const re = /\+?\d[\d\s().\-]{7,}\d/g;
  const found = text.match(re) ?? [];
  return uniq(
    found
      .map((s) => s.trim())
      .filter((s) => (s.replace(/\D/g, '').length >= 8 && s.replace(/\D/g, '').length <= 15)),
  ).slice(0, 6);
}

function extractEmails(html: string): string[] {
  const mailtos = [...html.matchAll(/mailto:([^"'?>\s]+)/gi)].map((m) => m[1]);
  const plain = html.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g) ?? [];
  return uniq([...mailtos, ...plain].map((s) => s.toLowerCase())).filter((e) => !/\.(png|jpg|jpeg|gif|webp|svg)$/i.test(e)).slice(0, 6);
}

const SOCIAL_HOSTS = ['facebook.com', 'instagram.com', 'linkedin.com', 'youtube.com', 'youtu.be', 'tiktok.com', 'twitter.com', 'x.com', 'pinterest.com'];

function extractSocial(html: string, base: string): string[] {
  const hrefs = [...html.matchAll(/href=["']([^"']+)["']/gi)].map((m) => m[1]);
  const social = hrefs.filter((h) => SOCIAL_HOSTS.some((host) => h.includes(host)));
  return uniq(social.map((h) => absolutize(h, base) ?? h)).slice(0, 12);
}

function extractImages(html: string, base: string): string[] {
  const srcs = [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1]);
  const og = metaContent(html, 'og:image');
  if (og) srcs.unshift(og);
  return uniq(srcs.filter((s) => !s.startsWith('data:')).map((s) => absolutize(s, base) ?? s)).slice(0, 30);
}

function extractSchemaTypes(html: string): string[] {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const types: string[] = [];
  for (const raw of blocks) {
    try {
      const obj = JSON.parse(raw.trim());
      const collect = (o: unknown) => {
        if (Array.isArray(o)) return o.forEach(collect);
        if (o && typeof o === 'object') {
          const t = (o as Record<string, unknown>)['@type'];
          if (typeof t === 'string') types.push(t);
          else if (Array.isArray(t)) t.forEach((x) => typeof x === 'string' && types.push(x));
          if ((o as Record<string, unknown>)['@graph']) collect((o as Record<string, unknown>)['@graph']);
        }
      };
      collect(obj);
    } catch {
      /* malformed JSON-LD — skip */
    }
  }
  return uniq(types);
}

function extractInternalPages(html: string, base: string): string[] {
  let origin = '';
  try {
    origin = new URL(base).origin;
  } catch {
    /* ignore */
  }
  const hrefs = [...html.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)].map((m) => m[1]);
  const abs = hrefs.map((h) => absolutize(h, base)).filter((u): u is string => !!u);
  const internal = abs.filter((u) => (origin ? u.startsWith(origin) : u.startsWith(base)) && !/\.(pdf|jpg|png|zip|docx?)$/i.test(u));
  return uniq(internal).slice(0, 40);
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ');
}

function deriveBusinessName(html: string, schemaName?: string): string | undefined {
  const og = metaContent(html, 'og:site_name');
  if (og) return og;
  if (schemaName) return schemaName;
  const title = /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1]?.trim();
  if (title) return title.split(/\s[|\-–—]\s/)[0].trim();
  return /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1]?.replace(/<[^>]+>/g, '').trim();
}

function firstSchemaName(html: string): string | undefined {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  for (const raw of blocks) {
    try {
      const obj = JSON.parse(raw.trim());
      const node = Array.isArray(obj) ? obj[0] : (obj['@graph']?.[0] ?? obj);
      if (node && typeof node.name === 'string') return node.name;
    } catch {
      /* skip */
    }
  }
  return undefined;
}

/** PURE: parse a single HTML document into an extraction record. Offline-testable. */
export function parseExtraction(html: string, url: string): Extraction {
  const ex = emptyExtraction(url);
  const text = stripTags(html);
  ex.title = /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1]?.trim();
  ex.description = metaContent(html, 'description') ?? metaContent(html, 'og:description');
  ex.language = /<html[^>]+lang=["']([^"']+)["']/i.exec(html)?.[1];
  ex.businessName = deriveBusinessName(html, firstSchemaName(html));
  ex.siteBuilder = detectSiteBuilder(html);
  ex.footerCredits = extractFooterCredits(html);
  ex.nap.phones = extractPhones(text);
  ex.nap.emails = extractEmails(html);
  ex.social = extractSocial(html, url);
  ex.palette = extractPalette(html);
  ex.fonts = extractFonts(html);
  ex.images = extractImages(html, url);
  ex.existingSchema = extractSchemaTypes(html);
  ex.internalPages = extractInternalPages(html, url);
  if (ex.existingSchema.length === 0) ex.notes.push('No structured data found — big organic/AI-Overview wedge for the rebuild.');
  if (ex.existingSchema.length === 1 && /LocalBusiness/i.test(ex.existingSchema[0])) ex.notes.push('Only generic LocalBusiness schema — upgrade to a specific subtype.');
  if (ex.siteBuilder) ex.notes.push(`Built on ${ex.siteBuilder} — a warm rebuild/upsell target.`);
  if (ex.footerCredits.length) ex.notes.push('Footer builder credits detected — remove in the rebuild.');
  return ex;
}

async function fetchHtml(url: string, timeoutMs = 15000): Promise<string | undefined> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) return undefined;
    return await res.text();
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

/** NETWORK: fetch the homepage (+ a couple of key pages) and merge into one extraction. */
export async function extractSite(url: string, opts: { pages?: string[]; nowIso?: string } = {}): Promise<Extraction> {
  const normalized = /^https?:\/\//.test(url) ? url : `https://${url}`;
  const homeHtml = await fetchHtml(normalized);
  if (!homeHtml) {
    const ex = emptyExtraction(normalized);
    ex.notes.push('Homepage fetch failed or was blocked — retry with the Playwright tier, or paste the HTML manually.');
    return ex;
  }
  const ex = parseExtraction(homeHtml, normalized);
  ex.fetchedAt = opts.nowIso;

  // Best-effort: pull a few key pages to enrich NAP / pages. Cheap + tolerant.
  const candidates = uniq([
    ...(opts.pages ?? []).map((p) => absolutize(p, normalized)).filter((u): u is string => !!u),
    ...ex.internalPages.filter((u) => /(contact|about|over-?ons|kontakt|locat|vestiging|winkel)/i.test(u)),
  ]).slice(0, 4);

  for (const page of candidates) {
    const html = await fetchHtml(page);
    if (!html) continue;
    const sub = parseExtraction(html, page);
    ex.nap.phones = uniq([...ex.nap.phones, ...sub.nap.phones]).slice(0, 8);
    ex.nap.emails = uniq([...ex.nap.emails, ...sub.nap.emails]).slice(0, 8);
    ex.social = uniq([...ex.social, ...sub.social]).slice(0, 12);
    ex.images = uniq([...ex.images, ...sub.images]).slice(0, 40);
  }
  return ex;
}

/** A compact human-readable summary of an extraction (extraction.md). */
export function extractionMarkdown(ex: Extraction): string {
  const L = (label: string, val?: string | string[]) => {
    const v = Array.isArray(val) ? val.join(', ') : val;
    return `- **${label}:** ${v && v.length ? v : '_(none found — deepen by hand / content-gap)_'}`;
  };
  return [
    `# Extraction — ${ex.businessName ?? ex.sourceUrl}`,
    ``,
    `**Source:** ${ex.sourceUrl}${ex.fetchedAt ? `  ·  fetched ${ex.fetchedAt}` : ''}`,
    ``,
    L('Business name', ex.businessName),
    L('Title', ex.title),
    L('Description', ex.description),
    L('Language', ex.language),
    L('Site builder (replace)', ex.siteBuilder),
    L('Footer credits (remove)', ex.footerCredits),
    L('Phones', ex.nap.phones),
    L('Emails', ex.nap.emails),
    L('Social', ex.social),
    L('Palette (brand DNA)', ex.palette),
    L('Fonts', ex.fonts),
    L('Existing schema', ex.existingSchema),
    L('Images found', [`${ex.images.length} URL(s)`]),
    L('Internal pages', [`${ex.internalPages.length} link(s)`]),
    ``,
    `## Notes`,
    ...(ex.notes.length ? ex.notes.map((n) => `- ${n}`) : ['- _none_']),
    ``,
    `> Deterministic pass only. Deepen brand voice, family/origin story, and which photos are *soul* vs stock by hand. Never fabricate — missing items go to the Content Gap List.`,
    ``,
  ].join('\n');
}
