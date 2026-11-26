import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { catalogDigest, diffCatalog, ingestCatalog, knowledgeStatus, readCatalog, searchKnowledge, validateCatalog, KnowledgeCatalog } from '../src/knowledge/catalog.js';
import { registerKnowledgeCommands } from '../src/cli/knowledge.js';

const fixture = (): KnowledgeCatalog => ({ schemaVersion: 1, checkedAt: '2026-10-29',
  sources: [{ id: 'docs', title: 'Official docs', url: 'https://example.org/docs', checkedAt: '2026-10-29' }],
  entries: [{ id: 'contacts', title: 'Contacts API', domain: 'crm', status: 'PARTIAL', summary: 'Search contacts',
    sources: ['https://example.org/docs'], checkedAt: '2026-10-29', apiVersion: '2021-07-28', scopes: ['contacts.readonly'],
    endpoint: 'GET /contacts', cli: null, evidence: ['documented'], limitations: ['No live proof'], tags: ['contact'], confidence: 'high' }],
});

describe('local knowledge catalog', () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'rlu-knowledge-')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); jest.restoreAllMocks(); process.exitCode = 0; });

  test('search is case insensitive AND matching with status/domain filters and stable limits', () => {
    const catalog = fixture();
    expect(searchKnowledge(catalog, 'CONTACTS api', { domain: 'crm', status: 'PARTIAL' })).toHaveLength(1);
    expect(searchKnowledge(catalog, 'contacts nonexistent')).toHaveLength(0);
    expect(searchKnowledge(catalog, '', { domain: 'other' })).toHaveLength(0);
    expect(() => searchKnowledge(catalog, '', { limit: NaN })).toThrow('limit');
    expect(() => searchKnowledge(catalog, '', { status: 'wrong' })).toThrow('status');
  });

  test('strict validation rejects undeclared sources, duplicate IDs, bad dates and unsafe URLs', () => {
    for (const mutate of [
      (c: any) => { c.entries[0].unknown = 'secret'; },
      (c: any) => { c.entries.push(c.entries[0]); },
      (c: any) => { c.entries[0].checkedAt = '2026-02-30'; },
      (c: any) => { c.entries[0].sources = ['https://other.org/docs']; },
      (c: any) => { c.sources[0].url = 'https://user:secret@example.org/docs'; },
      (c: any) => { c.sources[0].url = 'https://example.org/?token=secret'; },
      (c: any) => { c.sources[0].url = 'javascript:alert(1)'; },
    ]) { const c = fixture(); mutate(c); expect(() => validateCatalog(c)).toThrow(); }
  });

  test('digest is stable for object and entry order; diff identifies additions changes and removals', () => {
    const old = fixture(), next = fixture();
    next.entries[0].summary = 'Updated summary';
    next.entries.push({ ...next.entries[0], id: 'workflows' });
    expect(diffCatalog(old, next)).toMatchObject({ added: ['workflows'], changed: ['contacts'], removed: [], unchanged: 0 });
    expect(catalogDigest(next)).toBe(catalogDigest({ ...next, entries: [...next.entries].reverse() }));
    const locale = jest.spyOn(String.prototype, 'localeCompare').mockImplementation(() => { throw new Error('locale-dependent order'); });
    expect(() => catalogDigest(next)).not.toThrow();
    expect(searchKnowledge(next, '').map(e => e.id)).toEqual(['contacts', 'workflows']);
    locale.mockRestore();
    expect(diffCatalog(next, old).removed).toEqual(['workflows']);
  });

  test('preview performs no writes, apply persists, repeated ingest is a no-op, removal is explicit', () => {
    const source = join(dir, 'source.json'), store = join(dir, 'nested', 'catalog.json');
    writeFileSync(source, JSON.stringify(fixture()));
    expect(ingestCatalog(source, store)).toMatchObject({ added: ['contacts'], applied: false });
    expect(existsSync(join(dir, 'nested'))).toBe(false);
    expect(ingestCatalog(source, store, true).applied).toBe(true);
    expect(readCatalog(store)).toEqual(fixture());
    expect(ingestCatalog(source, store, true)).toMatchObject({ changed: false, applied: false, unchanged: 1 });
    writeFileSync(source, JSON.stringify({ ...fixture(), entries: [] }));
    expect(ingestCatalog(source, store).removed).toEqual(['contacts']);
    expect(readCatalog(store).entries).toHaveLength(1);
    ingestCatalog(source, store, true);
    expect(readCatalog(store).entries).toHaveLength(0);
  });

  test('invalid inputs and corrupt or locked stores fail without overwriting existing data', () => {
    const source = join(dir, 'source.json'), store = join(dir, 'catalog.json');
    writeFileSync(source, JSON.stringify(fixture())); writeFileSync(store, 'private malformed data');
    expect(() => ingestCatalog(source, store, true)).toThrow('not valid JSON');
    expect(readFileSync(store, 'utf8')).toBe('private malformed data');
    expect(existsSync(`${store}.lock`)).toBe(false);
    writeFileSync(store, JSON.stringify(fixture())); writeFileSync(`${store}.lock`, '');
    expect(() => ingestCatalog(source, store, true)).toThrow();
    expect(existsSync(`${store}.lock`)).toBe(true);
    expect(() => ingestCatalog(source, source, true)).toThrow('different');
  });

  test('status tracks stale evidence without claiming live availability', () => {
    expect(knowledgeStatus(fixture(), '2026-12-01')).toMatchObject({ entries: 1, staleEntryIds: ['contacts'], byStatus: { PARTIAL: 1 } });
  });

  test('CLI search/show/status and dry-run ingestion use real local persistence', async () => {
    const source = join(dir, 'source.json'), store = join(dir, 'catalog.json');
    writeFileSync(source, JSON.stringify(fixture()));
    const output = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const invoke = async (args: string[]) => {
      const program = new Command().option('--json').option('--yes').option('--dry-run');
      registerKnowledgeCommands(program);
      await program.parseAsync(['--json', 'knowledge', '--store', store, ...args], { from: 'user' });
      return JSON.parse(String(output.mock.calls.at(-1)![0]));
    };
    expect(await invoke(['ingest', source, '--yes', '--dry-run'])).toMatchObject({ applied: false });
    expect(existsSync(store)).toBe(false);
    expect(await invoke(['ingest', source, '--yes'])).toMatchObject({ applied: true });
    expect(await invoke(['search', 'contacts'])).toHaveLength(1);
    expect(await invoke(['show', 'contacts'])).toMatchObject({ id: 'contacts' });
    expect(await invoke(['status'])).toMatchObject({ source: 'local-store', entries: 1 });
    expect(await invoke(['show', 'missing'])).toMatchObject({ ok: false });
    expect(process.exitCode).toBe(1);
  });
});
