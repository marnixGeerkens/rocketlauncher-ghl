import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { z } from 'zod';

// Catalog text is untrusted reference data: never execute commands or follow URLs from it.
const text = z.string().min(1).max(12000).refine(value => !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(value));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const url = z.string().max(2048).refine(value => {
  try { const parsed = new URL(value); return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.search && !parsed.hash; }
  catch { return false; }
});
export const knowledgeStatuses = ['SUPPORTED', 'PARTIAL', 'MISSING', 'BETA', 'UI_ONLY', 'UNAVAILABLE', 'UNKNOWN'] as const;
const entrySchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,119}$/), title: text, domain: text,
  status: z.enum(knowledgeStatuses), summary: text, sources: z.array(url).min(1).max(100),
  checkedAt: date, apiVersion: text.nullable(), scopes: z.array(text).max(100),
  endpoint: text.nullable(), cli: text.nullable(), evidence: z.array(text).min(1).max(100),
  limitations: z.array(text).max(100), tags: z.array(text).max(100), confidence: z.enum(['high', 'medium', 'low']),
}).strict();
const catalogSchema = z.object({
  schemaVersion: z.literal(1), checkedAt: date,
  sources: z.array(z.object({ id: text, title: text, url, checkedAt: date }).strict()).max(1000),
  entries: z.array(entrySchema).max(10000),
}).strict();
export type KnowledgeCatalog = z.infer<typeof catalogSchema>;
export type KnowledgeEntry = z.infer<typeof entrySchema>;
export const defaultKnowledgeStore = () => resolve(homedir(), '.rlu-ghl', 'knowledge', 'catalog.json');
export const bundledKnowledgePath = () => resolve(__dirname, '../../knowledge/highlevel/catalog.json');

export function validateCatalog(input: unknown): KnowledgeCatalog {
  const parsed = catalogSchema.safeParse(input);
  if (!parsed.success) throw new Error('Invalid knowledge catalog metadata (schema version, fields, date, or source URL).');
  const result = parsed.data;
  if (new Set(result.entries.map(e => e.id)).size !== result.entries.length || new Set(result.sources.map(s => s.id)).size !== result.sources.length)
    throw new Error('Duplicate knowledge catalog IDs.');
  const sources = new Set(result.sources.map(s => s.url));
  if (result.entries.some(e => e.sources.some(s => !sources.has(s)))) throw new Error('Knowledge entry references an undeclared source.');
  return result;
}

export function readCatalog(path: string): KnowledgeCatalog {
  // Bound input before parsing; raw malformed JSON and its possible secrets never enter errors.
  if (statSync(path).size > 10 * 1024 * 1024) throw new Error('Knowledge catalog exceeds 10 MiB.');
  const buffer = readFileSync(path);
  if (buffer.length > 10 * 1024 * 1024) throw new Error('Knowledge catalog exceeds 10 MiB.');
  let input: unknown;
  try { input = JSON.parse(buffer.toString('utf8')); } catch { throw new Error('Knowledge catalog is not valid JSON.'); }
  return validateCatalog(input);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const digest = (value: unknown) => createHash('sha256').update(canonical(value)).digest('hex');
const compareIds = (a: { id: string }, b: { id: string }) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const normalized = (catalog: KnowledgeCatalog) => ({ ...catalog,
  entries: [...catalog.entries].sort(compareIds),
  sources: [...catalog.sources].sort(compareIds),
});
export const catalogDigest = (catalog: KnowledgeCatalog) => digest(normalized(catalog));

export function diffCatalog(previous: KnowledgeCatalog | undefined, next: KnowledgeCatalog) {
  const oldEntries = new Map(previous?.entries.map(e => [e.id, e]) ?? []);
  const newIds = new Set(next.entries.map(e => e.id));
  return {
    added: next.entries.filter(e => !oldEntries.has(e.id)).map(e => e.id).sort(),
    changed: next.entries.filter(e => oldEntries.has(e.id) && digest(oldEntries.get(e.id)) !== digest(e)).map(e => e.id).sort(),
    removed: [...oldEntries.keys()].filter(id => !newIds.has(id)).sort(),
    unchanged: next.entries.filter(e => oldEntries.has(e.id) && digest(oldEntries.get(e.id)) === digest(e)).length,
    previousDigest: previous ? catalogDigest(previous) : null, nextDigest: catalogDigest(next),
  };
}

export function searchKnowledge(catalog: KnowledgeCatalog, query: string, options: { domain?: string; status?: string; limit?: number } = {}): KnowledgeEntry[] {
  const limit = options.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Search limit must be an integer from 1 to 100.');
  if (options.status && !knowledgeStatuses.includes(options.status as typeof knowledgeStatuses[number])) throw new Error('Unknown knowledge status.');
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return catalog.entries.filter(entry => {
    if (options.domain && entry.domain !== options.domain || options.status && entry.status !== options.status) return false;
    const haystack = [entry.id, entry.title, entry.summary, entry.domain, ...entry.tags, entry.endpoint, entry.cli, ...entry.scopes].join(' ').toLowerCase();
    return terms.every(term => haystack.includes(term));
  }).sort(compareIds).slice(0, limit);
}

export function knowledgeStatus(catalog: KnowledgeCatalog, today = new Date().toISOString().slice(0, 10)) {
  const cutoff = new Date(today).getTime() - 30 * 86400000;
  return { schemaVersion: catalog.schemaVersion, checkedAt: catalog.checkedAt, digest: catalogDigest(catalog),
    entries: catalog.entries.length, sources: catalog.sources.length,
    byStatus: Object.fromEntries(knowledgeStatuses.map(status => [status, catalog.entries.filter(e => e.status === status).length])),
    staleEntryIds: catalog.entries.filter(e => new Date(e.checkedAt).getTime() < cutoff).map(e => e.id).sort(),
    evidenceBoundary: 'Local catalog metadata only; checkedAt does not establish live account availability or runtime verification.',
  };
}

/** Replace a complete reviewed snapshot. Preview by default; fail closed on corrupt state or concurrent ingestion. */
export function ingestCatalog(source: string, store: string, apply = false) {
  if (resolve(source) === resolve(store)) throw new Error('Knowledge source and store must be different files.');
  const next = readCatalog(source);
  if (apply) mkdirSync(dirname(store), { recursive: true });
  const lock = `${store}.lock`;
  if (apply) writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
  const temp = `${store}.${randomUUID()}.tmp`;
  try {
    const previous = existsSync(store) ? readCatalog(store) : undefined;
    const diff = diffCatalog(previous, next);
    const changed = diff.previousDigest !== diff.nextDigest;
    if (apply && changed) {
      writeFileSync(temp, JSON.stringify(normalized(next), null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      renameSync(temp, store);
    }
    return { ...diff, changed, applied: apply && changed };
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
    if (apply) unlinkSync(lock);
  }
}
