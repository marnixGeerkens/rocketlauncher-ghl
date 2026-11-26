/**
 * Tier-2 token discovery.
 *
 * The internal API is undocumented; we never hardcode its token location. Instead we SCAN the
 * logged-in browser context (localStorage + cookies) for JWT-shaped values and record them, so
 * Tier 2 can replay calls with a real session token. The user's own session is the only source.
 */
import type { BrowserContext, Page } from 'playwright';
import type { HarvestedTokens } from './session.js';

/** A JWT: three base64url segments, header starting with the `{"` -> `eyJ` prefix. */
const JWT_RE = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;

export function looksLikeJwt(value: string): boolean {
  return JWT_RE.test(value);
}

/**
 * Pull all localStorage entries from every open GHL origin in the context and find JWT values.
 * Returns a key->token map plus a best-guess primary.
 */
export async function harvestTokens(
  context: BrowserContext,
  page: Page,
  nowIso: string,
): Promise<HarvestedTokens> {
  const found: Record<string, string> = {};

  // 1) localStorage / sessionStorage on the current page.
  const storage = await page.evaluate(() => {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) out[`local:${k}`] = localStorage.getItem(k) ?? '';
      }
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k) out[`session:${k}`] = sessionStorage.getItem(k) ?? '';
      }
    } catch {
      /* storage may be inaccessible cross-origin */
    }
    return out;
  });

  for (const [key, raw] of Object.entries(storage)) {
    const match = raw.match(JWT_RE);
    if (match) found[key] = match[0];
    // Some apps store JSON blobs; pull JWTs nested inside them too.
    else if (raw.includes('eyJ')) {
      const nested = raw.match(JWT_RE);
      if (nested) found[key] = nested[0];
    }
  }

  // 2) Cookies that are JWT-shaped.
  for (const cookie of await context.cookies()) {
    if (looksLikeJwt(cookie.value)) found[`cookie:${cookie.name}`] = cookie.value;
  }

  // Heuristic primary: prefer a key that mentions auth/token/access, else the longest JWT.
  const entries = Object.entries(found);
  const preferred = entries.find(([k]) => /auth|token|access|bearer|jwt/i.test(k));
  const longest = entries.sort((a, b) => b[1].length - a[1].length)[0];
  const primary = (preferred ?? longest)?.[1];

  return { capturedAt: nowIso, tokens: found, primary };
}
