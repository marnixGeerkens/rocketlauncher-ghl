/**
 * `rlu-ghl changelog` — fetch the HighLevel product changelog (Canny RSS) and show
 * entries not yet recorded in docs/changelog-seen.md.
 */
import type { Command } from 'commander';
import { readFileSync, appendFileSync } from 'node:fs';
import { getGlobals, out } from './globals.js';

// ideas.gohighlevel.com/changelog is a Canny JS shell; the real data is the RSS feed
// advertised in its <link rel="alternate" type="application/rss+xml">.
export const CHANGELOG_FEED = 'https://ideas.gohighlevel.com/api/changelog/feed.rss';
export const SEEN_FILE = 'docs/changelog-seen.md';

export interface Entry {
  date: string; // YYYY-MM-DD
  title: string;
  url: string;
  flagged: boolean; // mentions API / Studio / Labs / CLI / developer / webhook
}

const FLAG_RE = /\b(api|studio|labs|cli|developer|webhook)/i;

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, name: string): string {
  const m = block.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>'));
  return m ? decode(m[1]) : '';
}

/** Parse Canny RSS 2.0 (one `<item>` per changelog post). Never throws; returns [] on junk. */
export function parseChangelog(xml: string): Entry[] {
  try {
    const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) ?? [];
    const entries: Entry[] = [];
    for (const it of items) {
      const title = tag(it, 'title');
      const url = tag(it, 'link');
      if (!title || !url) continue;
      const ts = Date.parse(tag(it, 'pubDate'));
      const date = Number.isNaN(ts) ? '' : new Date(ts).toISOString().slice(0, 10);
      const flagged = FLAG_RE.test(title) || FLAG_RE.test(tag(it, 'description'));
      entries.push({ date, title, url, flagged });
    }
    return entries;
  } catch {
    return [];
  }
}

/** Entries whose URL is not already listed in the seen markdown. */
export function diffSeen(entries: Entry[], seenMarkdown: string): Entry[] {
  return entries.filter((e) => !seenMarkdown.includes(e.url));
}

export function formatEntry(e: Entry): string {
  return `${e.flagged ? '⚑' : ' '} ${e.date} | ${e.title} | ${e.url}`;
}

export function registerChangelog(program: Command): void {
  program
    .command('changelog')
    .description(`Show new HighLevel changelog entries (${CHANGELOG_FEED}); ⚑ = mentions API/Studio/Labs/CLI/developer/webhook. No GHL scopes needed.`)
    .option('--limit <n>', 'Max entries to show', '20')
    .option('--mark-seen', `Append the shown entries to ${SEEN_FILE}`)
    .action(async (opts: { limit: string; markSeen?: boolean }, cmd: Command) => {
      const g = getGlobals(cmd);
      const res = await fetch(CHANGELOG_FEED);
      if (!res.ok) throw new Error(`changelog feed HTTP ${res.status}`);
      let seen = '';
      try { seen = readFileSync(SEEN_FILE, 'utf8'); } catch { /* first run */ }
      const fresh = diffSeen(parseChangelog(await res.text()), seen).slice(0, Math.max(0, Number(opts.limit) || 20));
      out(g, fresh.length ? fresh.map(formatEntry).join('\n') : 'No new changelog entries.', fresh);
      if (opts.markSeen && fresh.length) {
        appendFileSync(SEEN_FILE, fresh.map((e) => `- ${e.date} | ${e.title} | ${e.url}\n`).join(''));
      }
    });
}
