import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildProgram } from '../src/cli/index.js';
import { ensureFreshToken } from '../src/tier2/auth.js';
import { bundledKnowledgePath, readCatalog } from '../src/knowledge/catalog.js';
import * as config from '../src/cli/config.js';

jest.mock('../src/tier2/auth.js', () => ({ ensureFreshToken: jest.fn(async () => undefined), mintAccessToken: jest.fn() }));

describe('real CLI offline discovery', () => {
  let dir: string;
  let token: string | undefined;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'rlu-offline-'));
    token = process.env.GHL_INTERNAL_TOKEN;
    delete process.env.GHL_INTERNAL_TOKEN;
    jest.mocked(ensureFreshToken).mockClear();
    jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Offline test forbids network'));
  });
  afterEach(() => {
    if (token === undefined) delete process.env.GHL_INTERNAL_TOKEN; else process.env.GHL_INTERNAL_TOKEN = token;
    rmSync(dir, { recursive: true, force: true });
    jest.restoreAllMocks();
    process.exitCode = 0;
  });

  test('shipped catalog validates and every entry has declared public provenance', () => {
    const catalog = readCatalog(bundledKnowledgePath());
    expect(catalog.entries.length).toBeGreaterThan(0);
    const sources = new Set(catalog.sources.map(source => source.url));
    expect(catalog.entries.every(entry => entry.sources.every(source => sources.has(source)))).toBe(true);
  });

  test.each([
    ['commands', '--search', 'knowledge'],
    ['skill', 'export'],
    ['knowledge', 'status'],
    ['knowledge', 'search', 'contacts'],
    ['knowledge', 'endpoints', 'reporting'],
    ['knowledge', 'endpoint', 'official_ad_manager_fb_get_reporting'],
  ])('%s runs through real preAction without refreshing credentials', async (...args) => {
    const program = buildProgram().exitOverride();
    // Explicit store isolates the test from a user's existing local snapshot.
    const argv = args[0] === 'knowledge' ? ['knowledge', '--store', join(dir, 'absent.json'), ...args.slice(1)] : args;
    await program.parseAsync(['--json', ...argv], { from: 'user' });
    expect(ensureFreshToken).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(process.exitCode ?? 0).toBe(0);
  });

  test('blueprint planning bypasses refresh and network with real files', async () => {
    const desired = join(dir, 'desired.json'), snapshot = join(dir, 'snapshot.json');
    writeFileSync(desired, JSON.stringify({ schemaVersion: 1, locationId: 'fixture', customValues: [] }));
    writeFileSync(snapshot, JSON.stringify({ schemaVersion: 1, locationId: 'fixture', capturedAt: '2026-10-29T12:00:00Z', customValues: [] }));
    await buildProgram().parseAsync(['--json', 'blueprint', 'plan', desired, snapshot], { from: 'user' });
    expect(ensureFreshToken).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('public workflow v3 dry-run never mints internal credentials or contacts provider', async () => {
    jest.spyOn(config, 'resolveConfig').mockReturnValue({ accessToken: 'fixture-token', locationId: 'fixture', baseUrl: config.DEFAULT_BASE_URL } as ReturnType<typeof config.resolveConfig>);
    await buildProgram().parseAsync(['--json', '--dry-run', 'workflow-v3', 'step-types'], { from: 'user' });
    expect(ensureFreshToken).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(process.exitCode ?? 0).toBe(0);
  });

  test('non-offline root groups still invoke refresh; same-named nested commands cannot bypass it', async () => {
    const program = buildProgram();
    const fixture = program.command('online-fixture').command('knowledge').command('status').action(() => {});
    expect(fixture.name()).toBe('status');
    await program.parseAsync(['--account', 'fixture-account', 'online-fixture', 'knowledge', 'status'], { from: 'user' });
    expect(ensureFreshToken).toHaveBeenCalledWith('fixture-account', expect.any(Number));
  });
});
