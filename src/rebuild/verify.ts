/**
 * rebuild Stage 4 — verify a built/published page.
 *
 * `analyzeHtml(html, url)` is PURE and offline-testable: JSON-LD presence + validity, meta
 * completeness, single-H1, viewport, lang, canonical, image-alt coverage, and whether the GHL
 * Superpower Layer (booking/form/chat hosts) is present. `verifyUrl` adds the fetch.
 * (Full Core Web Vitals need a headless Lighthouse run — flagged, not faked.)
 */

export interface VerifyCheck {
  name: string;
  pass: boolean;
  detail: string;
}
export interface VerifyReport {
  url: string;
  score: number; // 0..100, share of checks passed
  checks: VerifyCheck[];
  superpowerLayer: string[]; // which GHL native hosts were detected
}

const GHL_HOSTS: Array<[RegExp, string]> = [
  [/api\.leadconnectorhq\.com\/widget\/booking/i, 'booking calendar'],
  [/(link\.msgsndr\.com|leadconnectorhq\.com)\/widget\/form/i, 'CRM lead form'],
  [/\/widget\/survey/i, 'quiz/survey'],
  [/widgets\.leadconnectorhq\.com\/loader\.js|<chat-widget/i, 'chat / Conversation-AI'],
  [/payment-link|order-form/i, 'payments'],
];

export function analyzeHtml(html: string, url: string): VerifyReport {
  const checks: VerifyCheck[] = [];
  const add = (name: string, pass: boolean, detail: string) => checks.push({ name, pass, detail });

  // JSON-LD
  const ldBlocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  let ldValid = 0;
  const types: string[] = [];
  for (const raw of ldBlocks) {
    try {
      const obj = JSON.parse(raw.trim());
      ldValid++;
      const node = Array.isArray(obj) ? obj[0] : obj;
      const t = node && (node['@type'] ?? node['@graph']?.[0]?.['@type']);
      if (typeof t === 'string') types.push(t);
    } catch {
      /* invalid */
    }
  }
  add('JSON-LD present', ldBlocks.length > 0, ldBlocks.length ? `${ldBlocks.length} block(s)` : 'none — add structured data');
  add('JSON-LD valid', ldBlocks.length > 0 && ldValid === ldBlocks.length, `${ldValid}/${ldBlocks.length} parse cleanly`);
  add('Specific schema subtype', types.length > 0 && !types.every((t) => /^LocalBusiness$/i.test(t)), types.length ? `types: ${types.join(', ')}` : 'no @type found');

  // Meta
  const title = /<title[^>]*>([^<]+)<\/title>/i.exec(html)?.[1]?.trim() ?? '';
  add('Title present (<60 chars)', !!title && title.length <= 60, title ? `${title.length} chars` : 'missing');
  const desc = /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1] ?? '';
  add('Meta description (~120–160)', desc.length >= 80 && desc.length <= 170, desc ? `${desc.length} chars` : 'missing');

  // Structure
  const h1Count = (html.match(/<h1\b/gi) ?? []).length;
  add('Exactly one H1', h1Count === 1, `${h1Count} H1(s)`);
  add('Viewport meta (mobile)', /<meta[^>]+name=["']viewport["']/i.test(html), 'mobile-first requires it');
  add('html lang set', /<html[^>]+lang=/i.test(html), 'set lang for hreflang/AEO');
  add('Canonical link', /<link[^>]+rel=["']canonical["']/i.test(html), 'avoid duplicate-content dilution');

  // Image alt coverage
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const withAlt = imgs.filter((t) => /\balt=/.test(t)).length;
  add('Image alt coverage ≥90%', imgs.length === 0 || withAlt / imgs.length >= 0.9, imgs.length ? `${withAlt}/${imgs.length} have alt` : 'no images');

  // Unresolved GHL custom-value merge tags (template deploy verification)
  const unresolved = [...new Set([...html.matchAll(/\{\{\s*custom_values\.[\w.-]+\s*\}\}/g)].map((m) => m[0]))];
  add('No unresolved custom values', unresolved.length === 0, unresolved.length ? unresolved.join(', ') : 'clean');

  // GHL Superpower Layer
  const superpowerLayer = GHL_HOSTS.filter(([re]) => re.test(html)).map(([, name]) => name);
  add('GHL Superpower Layer present', superpowerLayer.length > 0, superpowerLayer.length ? superpowerLayer.join(', ') : 'no GHL native widgets — not yet an upsell');

  const passed = checks.filter((c) => c.pass).length;
  return { url, score: Math.round((passed / checks.length) * 100), checks, superpowerLayer };
}

export async function verifyUrl(url: string, timeoutMs = 15000): Promise<VerifyReport> {
  const normalized = /^https?:\/\//.test(url) ? url : `https://${url}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(normalized, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36' },
    });
    const html = res.ok ? await res.text() : '';
    if (!html) {
      return { url: normalized, score: 0, checks: [{ name: 'Fetch', pass: false, detail: `HTTP ${res.status} or blocked (Cloudflare? screenshot headful instead)` }], superpowerLayer: [] };
    }
    return analyzeHtml(html, normalized);
  } catch (e) {
    return { url: normalized, score: 0, checks: [{ name: 'Fetch', pass: false, detail: (e as Error).message }], superpowerLayer: [] };
  } finally {
    clearTimeout(timer);
  }
}

export function verifyMarkdown(r: VerifyReport): string {
  return [
    `🔍 Verify — ${r.url}   (score ${r.score}/100)`,
    ...r.checks.map((c) => `   ${c.pass ? '✓' : '✗'} ${c.name} — ${c.detail}`),
  ].join('\n');
}
