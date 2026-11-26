/**
 * rebuild Stage 0 — discovery source (Google Maps ingest).
 *
 * Pluggable seam. Today: `manual` — a single URL or a --from file (one URL per line). The Apify
 * Google-Maps adapter is stubbed with a clear seam; when the connector lands it returns normalized
 * BusinessTarget records and nothing downstream changes.
 */
import { existsSync, readFileSync } from 'node:fs';

export interface BusinessTarget {
  website: string;
  name?: string;
  phone?: string;
  address?: string;
  city?: string;
  rating?: number;
  reviewsCount?: number;
  cid?: string;
  categories?: string[];
}

/** Manual source: a single URL and/or a file of URLs (one per line, `#` comments ok). */
export function manualTargets(opts: { url?: string; from?: string }): BusinessTarget[] {
  const urls: string[] = [];
  if (opts.url) urls.push(opts.url);
  if (opts.from) {
    if (!existsSync(opts.from)) throw new Error(`--from file not found: ${opts.from}`);
    for (const line of readFileSync(opts.from, 'utf8').split(/\r?\n/)) {
      const u = line.trim();
      if (u && !u.startsWith('#')) urls.push(u);
    }
  }
  return urls.map((website) => ({ website }));
}

/** Apify Google-Maps adapter — not yet wired. Clear, honest seam (HARD RULE 8: don't fabricate). */
export function apifyTargets(_query: string, _opts: { limit?: number; weakOnly?: boolean } = {}): never {
  throw new Error(
    'Apify Google-Maps discovery is not wired yet. Provide targets manually for now: ' +
      '`rlu-ghl rebuild extract <url>` or `--from urls.txt`. The Apify adapter is a ready seam in ' +
      'src/rebuild/discover.ts (apifyTargets) — drop the connector in to enable `discover`/`batch`.',
  );
}
