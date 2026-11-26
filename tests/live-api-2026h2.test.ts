/**
 * 2026-H2 public API changes (docs/GHL-API-CHANGES-2026H2.md): live-docs ingestion, v3 catalogue entries,
 * read/write classification, the workflow Tier-1 -> Tier-2 fall-through and the new CLI groups. Offline.
 */
process.env.GHL_API_KEY = 'pit-test-0000-1111-2222-333344445555';
process.env.GHL_LOCATION_ID = 'test_location_123';
process.env.GHL_BASE_URL = 'https://test.leadconnectorhq.com';
process.env.NODE_ENV = 'test';

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveConfig } from '../src/cli/config.js';
import { Dispatcher, TierUnsupported, isWorkflowApiNotEnabled } from '../src/cli/dispatcher.js';
import { V3_COMMAND_TOOLS } from '../src/cli/v3.js';
import { buildProgram } from '../src/cli/index.js';

const root = join(__dirname, '..');
type Endpoint = { name: string; method: string; path: string; versions: string[]; scopes: string[]; sourceFile: string };
const endpoints = JSON.parse(readFileSync(join(root, 'src', 'tools', 'official-spec-endpoints.json'), 'utf8')) as Endpoint[];
const byName = new Map(endpoints.map((e) => [e.name, e]));

describe('live-docs ingestion (scripts/fetch-live-docs-openapi.mjs)', () => {
  const run = (code: string) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', code], { cwd: root, encoding: 'utf8' });

  it('parses the llms index and extracts the embedded OpenAPI block', () => {
    const out = run(`
      import { parseIndex, extractOpenApi } from './scripts/fetch-live-docs-openapi.mjs';
      const idx = parseIndex('- [Search Workflows](https://marketplace.gohighlevel.com/docs/ghl/workflows/search-workflows.md): POST /workflows/search - Find workflows');
      const spec = extractOpenApi('# x\\n## OpenAPI Specification\\n\\n\`\`\`json\\n{"paths":{"/a":{"get":{}}}}\\n\`\`\`\\n');
      console.log(JSON.stringify({ idx, spec }));
    `);
    const { idx, spec } = JSON.parse(out);
    expect(idx).toEqual([expect.objectContaining({ service: 'workflows', slug: 'search-workflows', method: 'POST', path: '/workflows/search' })]);
    expect(spec.paths['/a']).toBeDefined();
  });
});

describe('generated catalogue carries the new v3 endpoints (search_operations/execute_operation source)', () => {
  const expected: Array<[string, string]> = [
    ['POST', '/workflows/'], ['POST', '/workflows/search'], ['POST', '/workflows/definition/validate'],
    ['GET', '/workflows/step-types'], ['GET', '/workflows/{workflowId}/definition'], ['PUT', '/workflows/{workflowId}/definition'],
    ['PUT', '/workflows/{workflowId}/status'], ['GET', '/workflows/{workflowId}/logs'], ['GET', '/workflows/{workflowId}/logs/aggregate'],
    ['GET', '/locations/{locationId}/features'], ['PATCH', '/locations/{locationId}/features'], ['PUT', '/locations/{locationId}/features'],
    ['GET', '/wallet/balance'], ['POST', '/wallet/transactions'], ['POST', '/contacts/search/count'],
    ['GET', '/countdown-timer/timers'], ['GET', '/courses/offers'], ['GET', '/affiliate-manager/{locationId}/campaigns'],
    ['POST', '/emails/locations/{locationId}/campaigns/recipients/estimate'], ['GET', '/blogs/posts/post/{postId}'],
  ];
  it.each(expected)('%s %s is present and pinned to Version v3', (method, path) => {
    const e = endpoints.find((x) => x.method === method && x.path === path);
    expect(e).toBeDefined();
    expect(e!.versions).toContain('v3');
  });

  it('v3-only endpoints send v3 as their first (per-call) version', () => {
    for (const e of endpoints.filter((x) => x.sourceFile.startsWith('live-docs:v3/'))) expect(e.versions[0]).toBe('v3');
  });
});

describe('dispatcher: read-only POSTs and the workflow Tier-1 fall-through', () => {
  const d = new Dispatcher(resolveConfig());

  it('treats search/count/validate POSTs and .readonly POSTs as reads, real POSTs as writes', () => {
    expect(d.isWrite('official_workflows_searchworkflows')).toBe(false);
    expect(d.isWrite('official_contacts_countcontacts')).toBe(false);
    expect(d.isWrite('official_wallet_listwallettransactions')).toBe(false);
    expect(d.isWrite('official_workflows_createworkflow')).toBe(true);
    expect(d.isWrite('official_locations_partiallyupdatesubaccountfeatures')).toBe(true);
  });

  it('detects the private-beta 403 and falls through to Tier 2', async () => {
    expect(isWorkflowApiNotEnabled(new Error('GHL API Error (403): The workflow API is not enabled for location x'))).toBe(true);
    expect(isWorkflowApiNotEnabled(new Error('GHL API Error (500): boom'))).toBe(false);
    const spy = jest.spyOn(d.registry, 'callTool').mockRejectedValue(new Error('GHL API Error (403): The workflow API is not enabled for location x'));
    await expect(d.dispatch('list_workflows', {}, { tier: 1 })).rejects.toBeInstanceOf(TierUnsupported);
    expect(spy).toHaveBeenCalledWith('official_workflows_searchworkflows', expect.objectContaining({ locationId: 'test_location_123' }));
    spy.mockRestore();
  });

  it('serves list_workflows from Tier 1 when the public API is enabled', async () => {
    const spy = jest.spyOn(d.registry, 'callTool').mockResolvedValue({ workflows: [] });
    const r = await d.dispatch('list_workflows', {});
    expect(r.tier).toBe(1);
    expect(r.servedBy).toBe('public-v3-api');
    spy.mockRestore();
  });

  it('create_workflow sends a minimal valid definition (triggers/actions keys present)', async () => {
    const spy = jest.spyOn(d.registry, 'callTool').mockResolvedValue({ id: 'wf1' });
    await d.dispatch('create_workflow', { name: 'Probe' }, { allowWrite: true });
    expect(spy).toHaveBeenCalledWith('official_workflows_createworkflow', {
      locationId: 'test_location_123',
      body: { name: 'Probe', source: { system: 'rlu-ghl' }, triggers: [], actions: [] },
    });
    spy.mockRestore();
  });
});

describe('CLI groups for the new endpoints', () => {
  const program = buildProgram();
  const sub = (group: string, name: string) => program.commands.find((c) => c.name() === group)?.commands.find((c) => c.name() === name);

  it.each(Object.entries(V3_COMMAND_TOOLS))('`%s` exists, documents its scope and maps to a real tool', (key, { tool, scope }) => {
    const [group, name] = key.split(' ');
    const cmd = sub(group, name);
    expect(cmd).toBeDefined();
    expect(cmd!.description()).toContain(`Required scope: ${scope}`);
    expect(byName.get(tool)?.scopes).toContain(scope);
  });
});
