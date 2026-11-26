import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Command } from 'commander';
import { registerKnowledgeCommands } from '../src/cli/knowledge.js';
import { lookupEndpoint, readEndpoints, searchEndpoints, validateEndpoints } from '../src/knowledge/endpoints.js';

const fixture = () => validateEndpoints([
  { name: 'official_b', method: 'POST', path: '/contacts/', app: 'contacts', summary: 'Create contact', operationId: 'create', versions: ['2021-07-28'], scopes: ['contacts.write'], source: 'fixture', sourceFile: 'fixture.json', stability: 'official', pathParams: [], queryParams: [], requestBodySchema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } } },
  { name: 'official_a', method: 'GET', path: '/contacts/', app: 'contacts', summary: 'List contacts', operationId: 'list', versions: ['2021-07-28'], scopes: ['contacts.readonly'], source: 'fixture', sourceFile: 'fixture.json', stability: 'official', pathParams: [], queryParams: [{ name: 'limit', schema: { type: 'integer', maximum: 100 } }] },
]);

test('deterministic bounded AND search filters metadata and excludes full schema payloads', () => {
  const entries = fixture();
  expect(searchEndpoints(entries, 'CONTACTS', { limit: 1 })).toMatchObject({ total: 2, matched: 2, entries: [{ name: 'official_a' }] });
  expect(searchEndpoints(entries, 'contact create', { method: 'post', app: 'contacts' }).entries.map(e => e.name)).toEqual(['official_b']);
  expect(searchEndpoints(entries, '', { app: 'other' }).matched).toBe(0);
  expect(searchEndpoints(entries).entries[0]).not.toHaveProperty('queryParams');
  expect(() => searchEndpoints(entries, '', { limit: 101 })).toThrow('limit');
  expect(() => searchEndpoints(entries, '', { method: 'INVALID' })).toThrow('method');
});

test('lookup preserves exact full stored schema and fails closed on unknown names or invalid snapshot', () => {
  const entries = fixture();
  expect(lookupEndpoint(entries, 'official_b')).toEqual(entries[0]);
  expect(() => lookupEndpoint(entries, 'OFFICIAL_B')).toThrow('not found');
  expect(() => validateEndpoints([entries[0], entries[0]])).toThrow('duplicate');
  expect(() => validateEndpoints([{ name: 'missing-fields' }])).toThrow();
});

test('shipped schema matches generated data exactly without importing the runtime registry', () => {
  const raw = JSON.parse(readFileSync(resolve(__dirname, '../src/tools/official-spec-endpoints.json'), 'utf8'));
  const entries = readEndpoints();
  expect(entries).toEqual(raw);
  const operation = lookupEndpoint(entries, 'official_ad_manager_fb_get_reporting');
  expect(operation.queryParams.find(p => p.name === 'groupBy')?.schema).toMatchObject({ enum: ['day', 'week', 'month'] });
});

test('CLI endpoint lookup and search emit provenance and unknown names fail without echoing input', async () => {
  const output = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  try {
    const invoke = async (args: string[]) => {
      const program = new Command().option('--json'); registerKnowledgeCommands(program);
      await program.parseAsync(['--json', 'knowledge', ...args], { from: 'user' });
      return JSON.parse(String(output.mock.calls.at(-1)![0]));
    };
    expect(await invoke(['endpoints', 'reporting', '--method', 'GET', '--limit', '1'])).toMatchObject({ total: 574, provenance: { verifiedDate: '2026-11-26' } });
    expect(await invoke(['endpoint', 'official_ad_manager_fb_get_reporting'])).toHaveProperty('operation.queryParams');
    expect(await invoke(['endpoint', 'private-marker'])).toMatchObject({ ok: false });
    expect(String(output.mock.calls.at(-1)![0])).not.toContain('private-marker');
    expect(process.exitCode).toBe(1);
  } finally { output.mockRestore(); process.exitCode = 0; }
});
