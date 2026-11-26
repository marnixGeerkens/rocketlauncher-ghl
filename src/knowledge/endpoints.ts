import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const methodSchema = z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const endpointSchema = z.object({
  name: z.string().min(1), method: methodSchema, path: z.string(), app: z.string(), summary: z.string(),
  operationId: z.string(), versions: z.array(z.string()), scopes: z.array(z.string()),
  sourceFile: z.string(), source: z.string(), stability: z.string(), deprecated: z.boolean().optional(),
  pathParams: z.array(z.string()), queryParams: z.array(z.object({ name: z.string(), required: z.boolean().optional(),
    schema: z.record(z.string(), z.unknown()).optional(), description: z.string().optional() }).passthrough()),
  requestBodySchema: z.record(z.string(), z.unknown()).optional(),
}).passthrough();
export type KnowledgeEndpoint = z.infer<typeof endpointSchema>;
export const endpointBoundary = 'Pinned supplemental operation snapshot only; not the complete tool registry, current upstream API, or evidence of an account grant. Schema fields are exactly those stored in the generated snapshot; absent response or request schemas are not inferred.';

export function validateEndpoints(input: unknown): KnowledgeEndpoint[] {
  const result = z.array(endpointSchema).max(10000).safeParse(input);
  if (!result.success || new Set(result.data.map(entry => entry.name)).size !== result.data.length) throw new Error('Invalid or duplicate supplemental operation metadata.');
  return result.data;
}

export function readEndpoints(): KnowledgeEndpoint[] {
  try { return validateEndpoints(JSON.parse(readFileSync(resolve(__dirname, '../tools/official-spec-endpoints.json'), 'utf8'))); }
  catch { throw new Error('Cannot read the bundled supplemental operation snapshot.'); }
}

export function endpointProvenance() {
  try {
    const lock = z.object({ verifiedDate: z.string(), officialDocs: z.object({ repo: z.string(), commit: z.string() }) })
      .parse(JSON.parse(readFileSync(resolve(__dirname, '../../docs/api-sources.lock.json'), 'utf8')));
    return { dataFile: 'src/tools/official-spec-endpoints.json', sourceLock: 'docs/api-sources.lock.json',
      verifiedDate: lock.verifiedDate, repository: lock.officialDocs.repo, commit: lock.officialDocs.commit };
  } catch { throw new Error('Cannot read the bundled API source lock.'); }
}

export function searchEndpoints(entries: KnowledgeEndpoint[], query = '', options: { app?: string; method?: string; limit?: number } = {}) {
  const limit = options.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('Endpoint limit must be an integer from 1 to 100.');
  const method = options.method?.toUpperCase();
  if (method && !methodSchema.safeParse(method).success) throw new Error('Invalid endpoint HTTP method.');
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = entries.filter(entry => {
    if (options.app && options.app !== entry.app || method && method !== entry.method) return false;
    const haystack = [entry.name, entry.summary, entry.path, entry.operationId, entry.app, ...entry.scopes].join(' ').toLowerCase();
    return terms.every(term => haystack.includes(term));
  }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  return { matched: matches.length, total: entries.length, entries: matches.slice(0, limit).map(entry => ({
    name: entry.name, method: entry.method, path: entry.path, app: entry.app, summary: entry.summary,
    versions: entry.versions, scopes: entry.scopes, deprecated: entry.deprecated ?? false,
  })) };
}

export function lookupEndpoint(entries: KnowledgeEndpoint[], name: string): KnowledgeEndpoint {
  const entry = entries.find(item => item.name === name);
  if (!entry) throw new Error('Supplemental operation not found; use knowledge endpoints to find an exact name.');
  return entry;
}
